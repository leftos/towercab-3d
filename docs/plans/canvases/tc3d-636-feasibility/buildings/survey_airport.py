"""Survey-to-scenery trial: airport code, tower position and survey name in, GLBs plus manifest.json out.

uv run --no-project --python 3.12 --with numpy --with scipy --with "shapely>=2.1" --with "laspy[lazrs]" python survey_airport.py KSJC 37.35966 -121.93163 CA_SantaClaraCounty_2020 --data <cache> --out <folder>
"""
import argparse, hashlib, io, json, math, tempfile, time, urllib.parse, urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path
import laspy, numpy as np, shapely
from scipy import ndimage, sparse
from scipy.sparse.csgraph import connected_components
from scipy.spatial import ConvexHull, cKDTree
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import polygonize, unary_union

EPT = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/'
RE = 6378137.0
CELL = 0.5
SEED = 636


def get(url, data=None, tries=4):
    for t in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={'User-Agent': 'survey-trial/1.0'})
            return urllib.request.urlopen(req, timeout=120).read()
        except Exception as e:
            if t == tries - 1:
                raise
            print('retry', url[-60:], e, flush=True)
            time.sleep(3 * (t + 1))


class Frame:
    """Local metres (east, north) about a WGS84 point."""
    def __init__(self, lat, lon):
        self.lat, self.lon = lat, lon
        s = math.sin(math.radians(lat)); e2 = 0.00669437999014
        w = math.sqrt(1 - e2 * s * s)
        self.n = RE / w * math.cos(math.radians(lat)); self.m = RE * (1 - e2) / w ** 3
        self.mx, self.my = RE * math.radians(lon), RE * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
    def ll(self, lat, lon):
        return np.stack([np.radians(np.asarray(lon) - self.lon) * self.n, np.radians(np.asarray(lat) - self.lat) * self.m], -1)
    def merc(self, x, y):
        lat = np.degrees(2 * np.arctan(np.exp(y / RE)) - math.pi / 2)
        return self.ll(lat, np.degrees(x / RE))
    def inv(self, e, n):
        return self.lat + math.degrees(n / self.m), self.lon + math.degrees(e / self.n)


def fetch_osm(fr, radius, cache):
    f = cache / 'osm.json'
    if not f.exists():
        q = f'[out:json][timeout:90];(way["building"](around:{radius},{fr.lat},{fr.lon});relation["building"](around:{radius},{fr.lat},{fr.lon});way["aeroway"~"terminal|hangar|tower"](around:{radius},{fr.lat},{fr.lon});way["man_made"="tower"](around:{radius},{fr.lat},{fr.lon}););out geom;'
        for host in ('https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'):
            try:
                f.write_bytes(get(host, urllib.parse.urlencode({'data': q}).encode())); break
            except Exception as e:
                print('overpass', host, e, flush=True)
    out = {}
    for el in json.loads(f.read_text(encoding='utf8'))['elements']:
        def ring(g):
            p = fr.ll([c['lat'] for c in g], [c['lon'] for c in g]); return p
        if el['type'] == 'way':
            g = el.get('geometry') or []
            if len(g) < 4: continue
            poly = Polygon(ring(g))
        else:
            segs = [LineString(ring(m['geometry'])) for m in el['members'] if m.get('role') == 'outer' and len(m.get('geometry') or []) > 1]
            polys = list(polygonize(unary_union(segs))) if segs else []
            if not polys: continue
            poly = unary_union(polys)
        poly = poly.buffer(0)
        if poly.area > 1: out[f"{el['type']}/{el['id']}"] = (poly, el.get('tags', {}))
    return out


def fetch_points(survey, fr, radius, footprints, cache):
    """Points (e, n, z, class, returns, intensity) of the square; full density only near footprints and the tower."""
    f = cache / 'points.npz'
    if f.exists():
        z = np.load(f); return z['p'], json.loads(str(z['info']))
    ept = json.loads(get(EPT + survey + '/ept.json')); b = ept['bounds']; W = b[3] - b[0]
    k = 1 / math.cos(math.radians(fr.lat)); r = radius * k
    want = box(fr.mx - r, fr.my - r, fr.mx + r, fr.my + r)
    tower = box(fr.mx - 70 * k, fr.my - 70 * k, fr.mx + 70 * k, fr.my + 70 * k)
    fps = []
    for p, _ in footprints.values():
        x0, y0, x1, y1 = p.buffer(4).bounds
        fps.append(box(fr.mx + x0 * k, fr.my + y0 * k, fr.mx + x1 * k, fr.my + y1 * k))
    near = unary_union(fps + [tower]); shapely.prepare(near)
    def cube(key):
        d, x, y, _ = key; s = W / 2 ** d
        return box(b[0] + x * s, b[1] + y * s, b[0] + (x + 1) * s, b[1] + (y + 1) * s), s
    keys, queue = [], ['0-0-0-0']
    while queue:
        with ThreadPoolExecutor(16) as ex:
            hs = list(ex.map(lambda q: json.loads(get(EPT + survey + '/ept-hierarchy/' + q + '.json')), queue))
        roots, queue = queue, []
        for root, h in zip(roots, hs):
            for ks, n in h.items():
                key = tuple(map(int, ks.split('-'))); c, s = cube(key)
                if not c.intersects(want): continue
                if s / 128 / k < 0.4 and not near.intersects(c): continue   # finer than 0.4 m only where buildings stand
                if s / 128 / k < 0.12 and not tower.intersects(c): continue
                if n == -1: queue.append(ks)
                elif n > 0: keys.append((ks, n))
    print('tiles', len(keys), 'points in tiles', sum(n for _, n in keys), flush=True)
    def tile(kn):
        raw = get(EPT + survey + '/ept-data/' + kn[0] + '.laz'); las = laspy.read(io.BytesIO(raw))
        x, y = np.asarray(las.x), np.asarray(las.y); m = (abs(x - fr.mx) < r) & (abs(y - fr.my) < r)
        cl = np.asarray(las.classification)[m]; en = fr.merc(x[m], y[m])
        a = np.column_stack([en, np.asarray(las.z)[m], cl, np.asarray(las.number_of_returns)[m], np.asarray(las.intensity)[m]]).astype('f4')
        return a[~np.isin(cl, (7, 18))], len(raw)
    with ThreadPoolExecutor(24) as ex: parts = list(ex.map(tile, keys))
    p = np.concatenate([a for a, _ in parts]); info = {'tiles': len(keys), 'bytes': sum(n for _, n in parts), 'points': len(p)}
    np.savez(f, p=p, info=json.dumps(info)); return p, info


class Slab:
    """Points sorted by easting, for quick box queries."""
    def __init__(self, p): self.p = p[np.argsort(p[:, 0], kind='stable')]
    def box(self, x0, y0, x1, y1):
        a, b = np.searchsorted(self.p[:, 0], [x0, x1]); s = self.p[a:b]; return s[(s[:, 1] >= y0) & (s[:, 1] <= y1)]


class Mesh:
    def __init__(self): self.v, self.c = [], []
    def tri(self, a, b, c, col): self.v.append((a, b, c)); self.c.append(col)
    def quad(self, a, b, c, d, col): self.tri(a, b, c, col); self.tri(a, c, d, col)
    def arrays(self): return np.array(self.v, float).reshape(-1, 3, 3), np.array(self.c, float).reshape(-1, 3)


def srgb(h): return tuple(((int(h[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (0, 2, 4))
WALLS = [srgb(h) for h in ('c9c5bb', 'bdb8ad', 'd3cfc6', 'b7b6b3', 'c4bba9')]
GLASS = srgb('26343d')


def write_glb(path, tris, cols, glass):
    """Local (east, north, up) triangles to a GLB whose +X is north, +Y up, +Z east; two single-sided materials."""
    nrm = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0]); ln = np.linalg.norm(nrm, axis=1); ok = ln > 1e-6
    tris, cols, glass, nrm = tris[ok], cols[ok], glass[ok], nrm[ok] / ln[ok][:, None]
    blob, views, acc, prims = b'', [], [], []
    def add(a, target, **kw):
        nonlocal blob
        blob += b'\0' * (-len(blob) % 4); views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, 'target': target})
        acc.append({'bufferView': len(views) - 1, 'count': len(a), **kw}); blob += a.tobytes(); return len(acc) - 1
    for mat in (0, 1):
        s = glass == bool(mat)
        if not s.any(): continue
        P = tris[s].reshape(-1, 3)[:, [1, 2, 0]]; N = np.repeat(nrm[s], 3, 0)[:, [1, 2, 0]]; C = np.repeat(cols[s], 3, 0)
        rows = np.column_stack([P.round(3), N.round(3), C.round(3)]).astype('<f4')
        u, inv = np.unique(rows, axis=0, return_inverse=True); inv = inv.reshape(-1).astype('<u4')
        at = {'POSITION': add(u[:, :3].copy(), 34962, componentType=5126, type='VEC3', min=u[:, :3].min(0).tolist(), max=u[:, :3].max(0).tolist()),
              'NORMAL': add(u[:, 3:6].copy(), 34962, componentType=5126, type='VEC3')}
        c4 = np.column_stack([(u[:, 6:9] * 255).round(), np.full(len(u), 255)]).astype('u1')
        if mat == 0: at['COLOR_0'] = add(c4, 34962, componentType=5121, type='VEC4', normalized=True)
        prims.append({'attributes': at, 'indices': add(inv, 34963, componentType=5125, type='SCALAR'), 'material': mat})
    mats = [{'name': 'Survey', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': 0.9}},
            {'name': 'Glass', 'pbrMetallicRoughness': {'baseColorFactor': [*GLASS, 1], 'metallicFactor': 0.2, 'roughnessFactor': 0.15}}]
    blob += b'\0' * (-len(blob) % 4)
    j = json.dumps({'asset': {'version': '2.0', 'generator': 'survey_airport'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0}],
                    'meshes': [{'primitives': prims}], 'materials': mats, 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}).encode()
    j += b' ' * (-len(j) % 4)
    path.write_bytes(b'glTF' + np.array([2, 28 + len(j) + len(blob), len(j)], '<u4').tobytes() + b'JSON' + j + np.array([len(blob)], '<u4').tobytes() + b'BIN\0' + blob)
    return len(tris)


def fit_planes(lab, z, X, Y, n):
    """Least squares z = a x + b y + c per label; steep or tiny regions become flat."""
    P = np.zeros((n, 3)); f = lab.ravel() >= 0; l = lab.ravel()[f]; x, y, h = X.ravel()[f], Y.ravel()[f], z.ravel()[f]
    cnt = np.bincount(l, minlength=n).clip(1)
    s = lambda w: np.bincount(l, w, minlength=n) / cnt
    mx, my, mh = s(x), s(y), s(h); dx, dy, dh = x - mx[l], y - my[l], h - mh[l]
    a, b, c, d, e = s(dx * dx), s(dx * dy), s(dy * dy), s(dx * dh), s(dy * dh); det = a * c - b * b
    good = (cnt >= 12) & (det > 0.05); g = np.where(good, det, 1)
    P[:, 0] = np.where(good, (d * c - e * b) / g, 0); P[:, 1] = np.where(good, (e * a - d * b) / g, 0)
    steep = np.hypot(P[:, 0], P[:, 1]) > 1.2; P[steep, :2] = 0
    P[:, 2] = mh - P[:, 0] * mx - P[:, 1] * my
    return P


def relabel(lab):
    """Splits every label into its 4-connected parts, numbered from 0."""
    idx = np.arange(lab.size).reshape(lab.shape); r, c = [], []
    for a, b in ((np.s_[:, :-1], np.s_[:, 1:]), (np.s_[:-1], np.s_[1:])):
        ok = (lab[a] == lab[b]) & (lab[a] >= 0); r.append(idx[a][ok]); c.append(idx[b][ok])
    r, c = np.concatenate(r), np.concatenate(c)
    _, comp = connected_components(sparse.coo_matrix((np.ones(len(r)), (r, c)), (lab.size, lab.size)), False)
    out = np.full(lab.size, -1); f = lab.ravel() >= 0; out[f] = np.unique(comp[f], return_inverse=True)[1].reshape(-1)
    return out.reshape(lab.shape)


def segment(z, mask, X, Y):
    """Labels the cells of a height raster by roof plane."""
    zs = ndimage.median_filter(np.where(mask, z, 0), 3); zs = np.where(mask, zs, 0)
    w = ndimage.uniform_filter(mask.astype(float), 3)
    gy, gx = np.gradient(np.where(mask, zs, np.nan), CELL); gx = np.nan_to_num(gx).clip(-3, 3); gy = np.nan_to_num(gy).clip(-3, 3)
    gxs, gys = ndimage.median_filter(gx, 5), ndimage.median_filter(gy, 5)
    idx = np.arange(z.size).reshape(z.shape); rows, cols = [], []
    for ax, g in ((1, gxs), (0, gys)):
        a = [slice(None), slice(None)]; b = a.copy(); a[ax] = slice(None, -1); b[ax] = slice(1, None); a, b = tuple(a), tuple(b)
        ok = mask[a] & mask[b] & (abs(zs[b] - zs[a] - CELL * (g[a] + g[b]) / 2) < 0.12) & (np.hypot(gxs[a] - gxs[b], gys[a] - gys[b]) < 0.12)
        rows.append(idx[a][ok]); cols.append(idx[b][ok])
    r, c = np.concatenate(rows), np.concatenate(cols)
    _, comp = connected_components(sparse.coo_matrix((np.ones(len(r)), (r, c)), (z.size, z.size)), False)
    comp = np.where(mask.ravel(), comp, -1)
    for _ in range(3):   # split curved regions by slope step
        u, lab = np.unique(comp, return_inverse=True); lab = lab.reshape(-1) - (u[0] == -1); n = lab.max() + 1
        P = fit_planes(lab.reshape(z.shape), z, X, Y, n); f = lab >= 0; l = lab[f]
        res = abs(z.ravel()[f] - (P[l, 0] * X.ravel()[f] + P[l, 1] * Y.ravel()[f] + P[l, 2]))
        cnt = np.bincount(l, minlength=n); bad = (np.bincount(l, res, minlength=n) / cnt.clip(1) > 0.12) & (cnt > 60)
        if not bad.any(): break
        key = (np.round(gxs.ravel() / 0.12) * 1000 + np.round(gys.ravel() / 0.12)).astype(int)
        mix = np.where(bad[lab.clip(0)], (lab + 1) * 1000003 + key, (lab + 1) * 1000003)
        dense = np.full(z.size, -1); dense[f] = np.unique(mix[f], return_inverse=True)[1].reshape(-1); comp = relabel(dense.reshape(z.shape)).ravel()
    u, lab = np.unique(comp, return_inverse=True); lab = (lab.reshape(-1) - (u[0] == -1)).reshape(z.shape)
    for it, least in enumerate((8, 12, 16, 16, 16)):
        n = lab.max() + 1; cnt = np.bincount(lab[lab >= 0], minlength=n); small = cnt < least
        if small.all(): small[cnt.argmax()] = False
        seed = mask & (lab >= 0) & ~small[lab.clip(0)]
        near = ndimage.distance_transform_edt(~seed, return_distances=False, return_indices=True); lab = np.where(mask, lab[tuple(near)], -1)
        P = fit_planes(lab, z, X, Y, n); best = np.full(z.shape, np.inf); new = lab.copy()
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                q = np.roll(lab, (dy, dx), (0, 1)); ok = mask & (q >= 0); p = P[q.clip(0)]
                cost = np.where(ok, abs(z - (p[..., 0] * X + p[..., 1] * Y + p[..., 2])).clip(0, 1.5) + 0.03 * math.hypot(dx, dy), np.inf)
                b = cost < best; best[b] = cost[b]; new[b] = q[b]
        votes, win = np.zeros(z.shape), new.copy()   # majority vote over 3 x 3
        for dy in range(-1, 2):
            for dx in range(-1, 2):
                q = np.roll(new, (dy, dx), (0, 1)); t = sum((np.roll(new, (a, b), (0, 1)) == q) for a in range(-1, 2) for b in range(-1, 2))
                b = mask & (q >= 0) & (t > votes); votes[b] = t[b]; win[b] = q[b]
        lab = np.where(mask, win, -1)
    out = relabel(lab); return out, fit_planes(out, z, X, Y, out.max() + 1)


def faces_of(lab, tol):
    """Simplified polygons of a label raster that share their edges: arcs between junctions are simplified once."""
    H, Wd = lab.shape; L = np.pad(lab, 1, constant_values=-1); adj = {}
    def link(a, b): adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
    for i, j in zip(*np.nonzero(L[1:-1, 1:] != L[1:-1, :-1])): link((j, i), (j, i + 1))
    for i, j in zip(*np.nonzero(L[1:, 1:-1] != L[:-1, 1:-1])): link((j, i), (j + 1, i))
    nodes = {k for k, v in adj.items() if len(v) != 2}; seen, lines = set(), []
    def walk(a, b):
        path = [a, b]; seen.add(frozenset((a, b)))
        while path[-1] not in nodes and path[-1] != path[0]:
            p, q = path[-2], path[-1]; n = adj[q][0] if adj[q][0] != p else adj[q][1]
            seen.add(frozenset((q, n))); path.append(n)
        return path
    for a in list(nodes) + list(adj):
        for b in adj[a]:
            if frozenset((a, b)) in seen: continue
            p = np.array(walk(a, b), float)
            if (p[0] == p[-1]).all():
                k = int(((p - p[0]) ** 2).sum(1).argmax()); parts = [p[:k + 1], p[k:]]
            else: parts = [p]
            for q in parts: lines.append(LineString(q).simplify(tol / CELL))
    out = []
    for f in polygonize(unary_union(lines)):
        if f.area < 2: continue
        c = f.representative_point(); i, j = int(c.y), int(c.x)
        if 0 <= i < H and 0 <= j < Wd and lab[i, j] >= 0: out.append((f, lab[i, j]))
    return out


def extrude(faces, P, org, rot, ground_z, tint, wall, skirt, mesh):
    """Roof faces on their planes plus walls down to the neighbour or the skirt."""
    own = {}; q = lambda c: (round(c[0], 4), round(c[1], 4))
    def world(c, zz): e = org + rot @ (np.asarray(c) * CELL); return (e[0], e[1], zz)
    def height(l, c): return float(np.clip(P[l] @ (c[0] * CELL, c[1] * CELL, 1), ground_z + 0.3, None))
    for f, l in faces:
        f = shapely.geometry.polygon.orient(f)
        for ring in (f.exterior, *f.interiors):
            cs = [q(c) for c in ring.coords]
            for a, b in zip(cs, cs[1:]): own[(a, b)] = l
        for t in shapely.constrained_delaunay_triangles(f).geoms:
            t = shapely.geometry.polygon.orient(t); a, b, c = list(t.exterior.coords)[:3]
            mesh.tri(world(a, height(l, a)), world(b, height(l, b)), world(c, height(l, c)), tint[l])
    for (a, b), l in own.items():
        o = own.get((b, a)); ha, hb = height(l, a), height(l, b)
        la, lb = (height(o, a), height(o, b)) if o is not None else (ground_z - skirt,) * 2
        if ha <= la + 1e-3 and hb <= lb + 1e-3: continue
        la, lb = min(la, ha), min(lb, hb)
        mesh.quad(world(a, la), world(b, lb), world(b, hb), world(a, ha), wall)


def building(poly, pts, ground_z, tower_cut, wall, skirt=3.0):
    """One footprint and the points around it to a mesh, or a reason why not."""
    rect = shapely.minimum_rotated_rectangle(poly); rc = np.array(rect.exterior.coords); e = np.diff(rc, axis=0)[:2]
    ang = math.atan2(*e[np.hypot(*e.T).argmax()][::-1]); rot = np.array([[math.cos(ang), -math.sin(ang)], [math.sin(ang), math.cos(ang)]])
    region = poly.buffer(2.0, join_style='mitre'); loc = shapely.transform(region, lambda c: c @ rot); x0, y0, x1, y1 = loc.bounds
    org = rot @ np.array([x0 - 1, y0 - 1]); W, H = int((x1 - x0 + 2) / CELL) + 1, int((y1 - y0 + 2) / CELL) + 1
    q = (pts[:, :2] - org) @ rot; i, j = (q[:, 1] / CELL).astype(int), (q[:, 0] / CELL).astype(int)
    s = (i >= 0) & (j >= 0) & (i < H) & (j < W) & ~np.isin(pts[:, 3], (3, 4, 5)); i, j, p = i[s], j[s], pts[s]
    X, Y = np.meshgrid((np.arange(W) + .5) * CELL, (np.arange(H) + .5) * CELL)
    cells = shapely.transform(region, lambda c: ((c - org) @ rot)); inside = shapely.contains_xy(cells, X, Y)
    core = shapely.contains_xy(shapely.transform(poly, lambda c: ((c - org) @ rot)), X, Y)
    k = i * W + j; order = np.lexsort((p[:, 2], k)); k, zz, it = k[order], p[order, 2], p[order, 5]
    u, st, cnt = np.unique(k, return_index=True, return_counts=True)
    top = zz[st + (cnt * 0.85).astype(int).clip(0, cnt - 1)]; z = np.full(H * W, np.nan); z[u] = top; z = z.reshape(H, W)
    inten = np.full(H * W, np.nan); inten[u] = it[st + cnt - 1]; inten = inten.reshape(H, W)
    seen = ~np.isnan(z)
    if tower_cut is not None:
        c = (tower_cut[:2] - org) @ rot; seen &= np.hypot(X - c[0], Y - c[1]) > tower_cut[2]
    if (seen & core).sum() < 0.3 * core.sum(): return None, 'too few points'
    far, near = ndimage.distance_transform_edt(~seen, return_indices=True); z = z[tuple(near)]; inten = inten[tuple(near)]
    high = (z > ground_z + 2.2) & ((far <= 2) | core)
    if (high & core).sum() < 0.4 * core.sum(): return None, 'nothing standing in the survey'
    mask = ndimage.binary_opening(high & inside, iterations=2) | (high & core & ndimage.binary_erosion(core, iterations=2))
    mask = ndimage.binary_closing(np.pad(mask, 3), iterations=2)[3:-3, 3:-3] & inside
    q, n = ndimage.label(mask); size = np.bincount(q.ravel(), minlength=n + 1); size[0] = 0; mask = (size > 40)[q]
    if not mask.any(): return None, 'too small'
    lab, P = segment(z, mask, X, Y); faces = faces_of(lab, 0.6)
    g = np.array([np.nanmedian(inten[lab == l]) if (lab == l).any() else 0 for l in range(len(P))])
    mesh = Mesh(); extrude(faces, P, org, rot, ground_z, [(v, v, v) for v in g], (-1, -1, -1), skirt, mesh)
    return (mesh, mask.sum() * CELL ** 2, len(P)), None


def building_job(a):
    try: return building(*a)
    except Exception as e: return None, f'{type(e).__name__}: {e}'


def ngon(n, r, a, c): t = a + np.arange(n) * 2 * math.pi / n; return np.column_stack([c[0] + r * np.cos(t), c[1] + r * np.sin(t)])


def fit_ngon(xy):
    """Regular 4-, 6- or 8-gon whose overlap with the hull is best."""
    hull = Polygon(xy[ConvexHull(xy).vertices]); c = np.array(hull.centroid.coords[0]); best = None
    for n, handicap in ((4, 0), (6, 0.01), (8, 0.01)):
        for a in np.linspace(0, 2 * math.pi / n, 24, endpoint=False):
            r = math.sqrt(hull.area / (n / 2 * math.sin(2 * math.pi / n))); g = Polygon(ngon(n, r, a, c))
            iou = g.intersection(hull).area / g.union(hull).area - handicap
            if best is None or iou > best[0]: best = (iou, n, r, a, c)
    return best


def tower_model(pts, ground):
    """Finds the tower near the listed position, returning its mesh, axis and measured heights."""
    near = pts[np.hypot(pts[:, 0], pts[:, 1]) < 30]; hz = near[:, 2] - ground
    def patch(lo, hi, about, r):
        """Square metres covered by returns of one height layer around a point."""
        s = near[(hz >= lo) & (hz < hi) & (np.hypot(*(near[:, :2] - about).T) < r)]
        return len(np.unique(np.floor(s[:, :2]), axis=0)), s
    top = None
    for lo in np.arange(120, 5, -0.25):
        s = near[(hz >= lo) & (hz < lo + 0.6)]
        if len(s) < 12: continue
        size = np.array([len(v) for v in cKDTree(s[:, :2]).query_ball_point(s[:, :2], 3.5)]); c = s[size.argmax(), :2]
        area, core = patch(lo, lo + 0.6, c, 6.0)
        if area >= 12: top = (lo, core); break
    if top is None: return None, 'no flat layer found'
    axis = np.median(top[1][:, :2], 0); ztop = float(np.median(top[1][:, 2]) - ground); area_at = {round(z, 2): patch(z, z + 0.5, axis, 8)[0] for z in np.arange(2, ztop + 1, 0.25)}
    low = [z for z, a in area_at.items() if ztop - 3 < z <= ztop and a >= 25]; r0 = min(low) if low else ztop - 0.3
    layer = patch(r0, r0 + 0.6, axis, 8)[1]; zr = float(np.median(layer[:, 2]) - ground)
    column = pts[np.hypot(*(pts[:, :2] - axis).T) < 9]; h = column[:, 2] - ground; rad = np.hypot(*(column[:, :2] - axis).T)
    prof = [(float(lo), int(((h >= lo) & (h < lo + .5)).sum()), area_at.get(round(lo, 2), 0)) for lo in np.arange(2, ztop + 1, 0.5)]
    iou, n, rr, a, c = fit_ngon(column[(h > zr - 0.6) & (rad < 8)][:, :2]); rr = min(rr, 9.0)
    decks = [z for z, k in area_at.items() if zr - 7.5 < z < zr - 3.2 and k >= 8]; deck = None
    if decks:
        z = max(decks, key=lambda v: area_at[v]); d = patch(z, z + 0.5, axis, 9)[1]; deck = float(np.median(d[:, 2]) - ground); rd = float(np.percentile(np.hypot(*(d[:, :2] - axis).T), 95))
    zd = deck if deck is not None else zr - 4.8; rd = min(max(rd, rr * 0.95), rr * 1.35) if deck is not None else rr * 1.0
    base = max([z for z, k in area_at.items() if z < zd - 4 and k >= 40], default=2.0) + 1.0
    side = column[(h > base) & (h < zd - 1.5) & (rad < rr * 1.2)]; measured = len(side) >= 40
    iou_s, ns, rs, as_, cs = fit_ngon(side[:, :2]) if measured else (0, n, 0.62 * rr, a, c)
    if rs > rr * 1.15: ns, rs, as_, cs, measured = n, 0.62 * rr, a, c, False
    m = Mesh(); flags = []; wall, dark = WALLS[2], srgb('8d8f90')
    def ring(z0, r0, z1, r1, col, k=n, ang=a, cc=c, g=False):
        A, B = ngon(k, r0, ang, cc), ngon(k, r1, ang, cc)
        for i in range(k):
            j = (i + 1) % k; m.quad((*A[i], z0), (*A[j], z0), (*B[j], z1), (*B[i], z1), col); flags.extend([g, g])
    def cap(z0, r0, col, up):
        A = ngon(n, r0, a, c)
        for i in range(1, n - 1):
            t = [(*A[0], z0), (*A[i], z0), (*A[i + 1], z0)]; m.tri(*(t if up else t[::-1]), col); flags.append(False)
    eave, sill = zr - 0.5, min(zd + 1.0, zr - 2.6); rb, rg = rr * 0.84, rr * 0.93     # glass leans out to the eave
    ring(-3, rs, zd - 0.9, rs, wall, ns, as_, cs); cap(zd - 0.9, rd, wall, False); ring(zd - 0.9, rd, zd, rd, wall); cap(zd, rd, dark, True)
    ring(zd, rb, sill, rb, wall); ring(sill, rb, eave, rg, GLASS, g=True); cap(eave, rr, wall, False)
    roofp = column[(h > zr - 0.7) & (h < ztop + 1.0)]; res = None
    if len(roofp) > 60: res, _ = building(Polygon(ngon(n, rr, a, c)), roofp, ground + zr - 3.2, None, None, -2.7)
    if res:
        tr, co = res[0].arrays()
        for t, k in zip(tr, co): m.tri(*(t - [0, 0, ground]), wall if k[0] < 0 else dark); flags.append(False)
    else: ring(eave, rr, zr, rr, wall); cap(zr, rr, dark, True)
    info = {'roof_m': round(zr, 2), 'roof_top_m': round(ztop, 2), 'deck_m': deck and round(deck, 2), 'sides': n, 'roof_radius_m': round(rr, 2), 'fit_iou': round(iou, 3), 'shaft_sides': ns, 'shaft_radius_m': round(rs, 2), 'shaft_measured': measured,
            'highest_return_m': round(float(h[rad < rr].max()), 2), 'eye_m': round(zr - 2.7, 2), 'glass_m': [round(sill, 2), round(eave, 2)], 'axis': axis.tolist(), 'profile': prof}
    return (m, flags, np.array([*axis, max(rr, rs, rd) + 1.0]), info), None


def point_mesh_distance(p, tris):
    """Exact point to triangle distance over the triangles of the 12 nearest surface samples."""
    area = np.linalg.norm(np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0]), axis=1) / 2
    n = np.ceil(area / 0.06).astype(int).clip(3, 400000); ti = np.repeat(np.arange(len(tris)), n); rng = np.random.default_rng(1)
    r1, r2 = np.sqrt(rng.random(len(ti))), rng.random(len(ti)); t = tris[ti]
    s = (1 - r1)[:, None] * t[:, 0] + (r1 * (1 - r2))[:, None] * t[:, 1] + (r1 * r2)[:, None] * t[:, 2]
    d0, near = cKDTree(s).query(p, k=12, workers=2); best = d0[:, 0].copy()
    for k in range(near.shape[1]):
        T = tris[ti[near[:, k]]]; a, b, c = T[:, 0], T[:, 1], T[:, 2]; nn = np.cross(b - a, c - a); nn /= np.linalg.norm(nn, axis=1)[:, None].clip(1e-9)
        h = ((p - a) * nn).sum(1); q = p - h[:, None] * nn; inside = np.ones(len(p), bool)
        for u, v in ((a, b), (b, c), (c, a)): inside &= (np.cross(v - u, q - u) * nn).sum(1) >= 0
        best = np.where(inside, np.minimum(best, abs(h)), best)
    return best


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('code'); ap.add_argument('lat', type=float); ap.add_argument('lon', type=float); ap.add_argument('survey')
    ap.add_argument('--data', required=True); ap.add_argument('--out', required=True); ap.add_argument('--workers', type=int, default=12); ap.add_argument('--field-m', type=float, required=True, help='field elevation, metres'); ap.add_argument('--radius', type=float, default=1000)
    o = ap.parse_args(); t0 = time.time(); cache = Path(o.data.replace('TEMP', tempfile.gettempdir())) / o.code; cache.mkdir(parents=True, exist_ok=True)
    out = Path(o.out) / o.code; out.mkdir(parents=True, exist_ok=True)
    for f in out.iterdir(): f.unlink()
    fr = Frame(o.lat, o.lon); osm = fetch_osm(fr, o.radius, cache); t1 = time.time()
    big = {k: v for k, v in osm.items() if v[0].area >= 60 and v[1].get('building') not in ('roof', 'no')}
    p, info = fetch_points(o.survey, fr, o.radius + 60, big, cache); t2 = time.time()
    print(o.code, 'osm', len(osm), 'modelled candidates', len(big), info, f'fetch {t2 - t0:.0f}s', flush=True)
    rng = np.random.default_rng(SEED); held = rng.random(len(p)) < 0.2; train, test = p[~held], p[held]
    gr = train[train[:, 3] == 2]; gr = gr[::max(1, len(gr) // 3000000)]; gs, gt = Slab(gr), cKDTree(gr[:, :2])
    def g_at(c, r): s = gs.box(c[0] - r, c[1] - r, c[0] + r, c[1] + r); return float(np.median(s[:, 2])) if len(s) else float(gr[gt.query(c)[1], 2])
    models, meshes, skipped, report = [], [], {}, []
    near_ids = [k for k, (q, _) in osm.items() if q.distance(Point(0, 0)) < 25]
    tw, why = tower_model(train, g_at((0, 0), 40)); g0 = g_at((0, 0), 40)
    ii = gr[:, 5]; cut = None
    if tw:
        m, flags, cut, tinfo = tw; tr, co = m.arrays(); axis = np.array(tinfo['axis']); loc = tr - [*axis, 0]
        n = write_glb(out / 'tower.glb', loc, co, np.array(flags)); la, lo = fr.inv(*axis)
        small = [k for k in near_ids if osm[k][0].contains(Point(axis)) and osm[k][0].area < 400]
        models.append({'id': 'tower', 'role': 'tower', 'modelFile': 'tower.glb', 'position': {'lat': round(la, 7), 'lon': round(lo, 7), 'height': 0, 'rotation': 0}, 'replaces': small})
        meshes.append(('tower', tr + [0, 0, g0], n)); tinfo['ground'] = g0; report.append({'tower': {**tinfo, 'triangles': n}})
        for k in small: big.pop(k, None)
    else: report.append({'tower': None, 'why': why})
    roof_i = p[(p[:, 2] > g0 + 4)][:, 5]; i5, i95 = np.percentile(roof_i, [5, 95])
    tree = Slab(train); jobs = []
    for key, (poly, tags) in big.items():
        c = np.array(poly.centroid.coords[0]); x0, y0, x1, y1 = poly.bounds; rad = math.hypot(x1 - x0, y1 - y0) / 2 + 4
        sel = tree.box(x0 - 5, y0 - 5, x1 + 5, y1 + 5)
        ringp = sel[(sel[:, 3] == 2)]; g = g_at(c, max(8, rad)) if len(ringp) < 20 else float(np.median(ringp[:, 2]))
        tc = cut if cut is not None and poly.distance(Point(cut[:2])) < cut[2] else None
        jobs.append((key, c, g, (poly, sel, g, tc, None)))
    print(f'jobs {len(jobs)} after {time.time() - t2:.0f}s', flush=True)
    with ProcessPoolExecutor(o.workers) as ex: results = list(ex.map(building_job, [j[3] for j in jobs]))
    for (key, c, g, _), (res, why) in zip(jobs, results):
        if res is None: skipped[key] = why; continue
        m, area, planes = res; tr, co = m.arrays(); w = WALLS[int(hashlib.md5(key.encode()).hexdigest(), 16) % len(WALLS)]
        v = 0.16 + 0.42 * ((co[:, 0] - i5) / max(i95 - i5, 1)).clip(0, 1); col = np.where(co[:, :1] < 0, np.array(w), v[:, None] * np.array([1.0, 0.985, 0.95]))
        name = key.replace('/', '-'); n = write_glb(out / f'{name}.glb', tr - [*c, g], col, np.zeros(len(tr), bool)); la, lo = fr.inv(*c)
        models.append({'id': name, 'modelFile': f'{name}.glb', 'position': {'lat': round(la, 7), 'lon': round(lo, 7), 'height': 0, 'rotation': 0}, 'replaces': [key]})
        meshes.append((key, tr, n))
    man = {'type': 'scenery', 'name': f'{o.code} survey trial', 'author': 'survey_airport', 'version': '0.0.1', 'airport': o.code, 'models': models}
    if tw: 
        la, lo = fr.inv(*tinfo['axis']); man['cameraPosition'] = {'lat': round(la, 7), 'lon': round(lo, 7), 'height': round(tinfo['eye_m'] + g0 - o.field_m, 2), 'heading': 0}
    (out / 'manifest.json').write_text(json.dumps(man, indent=1), encoding='utf8', newline='\n'); t3 = time.time()
    # withheld points: everything standing 1 m or more up inside a modelled footprint (1 m margin), vegetation classes left out
    allp = []; per = {}; T = Slab(test); alltri = np.concatenate([t for _, t, _ in meshes])
    for key, tr, n in meshes:
        if key == 'tower': continue
        poly = shapely.prepare(b := osm[key][0].buffer(1)) or b; x0, y0, x1, y1 = b.bounds
        q = T.box(x0, y0, x1, y1)
        gz = tr[:, :, 2].min() + 3; q = q[shapely.contains_xy(b, q[:, 0], q[:, 1]) & (q[:, 2] > gz + 1) & ~np.isin(q[:, 3], (3, 4, 5))]
        if cut is not None: q = q[np.hypot(*(q[:, :2] - cut[:2]).T) > cut[2]]
        if len(q) < 5: continue
        q = q[rng.permutation(len(q))[:20000]]
        lo, hi = tr.min((0, 1)) - 3, tr.max((0, 1)) + 3; d = point_mesh_distance(q[:, :3].astype(float), alltri[((alltri.max(1) > lo) & (alltri.min(1) < hi)).all(1)]); allp.append(d)
        per[key] = {'n': len(d), 'median': round(float(np.median(d)), 3), 'p95': round(float(np.percentile(d, 95)), 3), 'tris': n, 'area': round(osm[key][0].area), 'tags': {k: v for k, v in osm[key][1].items() if k in ('building', 'aeroway', 'name', 'height')}}
    s = {}
    if tw:
        q = test[np.hypot(*(test[:, :2] - cut[:2]).T) < cut[2]]; q = q[(q[:, 2] > g0 + 4) & (q[:, 2] < g0 + tinfo['roof_top_m'] + 0.8) & ~np.isin(q[:, 3], (3, 4, 5))]
        d = point_mesh_distance(q[:, :3].astype(float), alltri[(abs(alltri[:, :, :2].mean(1) - cut[:2]) < 60).all(1)]); s['tower'] = {'n': len(d), 'median': round(float(np.median(d)), 3), 'p95': round(float(np.percentile(d, 95)), 3)}
    if allp:
        a = np.concatenate(allp); s['buildings'] = {'n': len(a), 'median': round(float(np.median(a)), 3), 'p95': round(float(np.percentile(a, 95)), 3), 'within_1m': round(float((a < 1).mean()), 4)}
        s['buildings_passing_both'] = sum(v['median'] < .3 and v['p95'] < 1 for v in per.values()); s['buildings_scored'] = len(per)
    size = sum(f.stat().st_size for f in out.iterdir())
    s.update(models=len(models), triangles=sum(n for *_, n in meshes), bytes=size, skipped=skipped, fetch_s=round(t2 - t0), build_s=round(t3 - t2), score_s=round(time.time() - t3), download=info)
    (out.parent / f'{o.code}.report.json').write_text(json.dumps({'summary': s, 'tower': report, 'per': per}, indent=1), encoding='utf8')
    print(json.dumps({**s, 'skipped': len(skipped)}, indent=1)); print({k: v for k, v in (report[0].get('tower') or {}).items() if k != 'profile'}); 
    from collections import Counter; print(Counter(skipped.values()))


if __name__ == '__main__':
    main()
