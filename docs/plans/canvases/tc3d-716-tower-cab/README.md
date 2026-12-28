# Tower cab choices: the record

The question: how the tower cab at Oakland (KOAK), built from DN's model, looks and behaves. TC3D-716 (Show the tower cab choices as pictures and settle them), part of TC3D-709 (Merge the OAK tower cab mod into the official KOAK scenery), which holds the answers. They count for every airport that gets a cab.

| Question | Shown | Answer |
|---|---|---|
| Whose window posts and header show from inside | DN's posts and ceiling; our measured posts with his furniture | Our measured posts; the furniture and ceiling are DN's, his sill refitted |
| The eye's height at KOAK | 68.5 m; 69.73 m with his windows raised | 68.5 m |
| How much detail stays | 145,000 triangles and 7.9 MB; 59,000 and 3.5 MB; 291,000 and 14.1 MB | About 145,000 triangles, 8 MB |
| Light at night | Dark with glowing screens; the dimmed cab light of tower mods; the light of the buildings outside | The dimmed cab light, by the night darkening setting |
| Drawn when seen from outside | Only while the camera is in it; always | A setting, by default only while the camera is in it |
| With 3D buildings off | Still drawn; not drawn | The switch becomes a choice of three: all 3D buildings, tower cab only, off |
| Insets and an iPad's browser | With; without, each | The iPad draws it, insets do not |
| The scenery card | The size only; a line that names the cab | "Includes the tower cab, by DN" |
| The choice of three in the settings drawer (TC3D-730) | One row with an insets switch; two rows; one row of four choices | Two rows: "3D Buildings" with All / Tower cab only / Off, and "Buildings in Insets", greyed unless All is chosen |
| Our window glass while the cab is drawn from outside (TC3D-731) | No glass; tinted glass; today's dark glass | Tinted: a neutral dark grey that lets about 60 percent through, hidden while the camera is in the cab |

What the pictures showed besides:

- Our tower model's own window bars show from inside as it is, so the tower stays drawn and the cab brings only what stands within it. DN's sill leaves gaps to our posts until it is refitted.
- Half of the plain faces in DN's model are stored twice, once for each side. Without the doubles 1.09 million triangles become about 590,000 with the same look. A machine cut to 60,000 breaks chairs and loses a screen.
- The full model has opaque dark window panes, which have to go. Some small console screens carry a wrong green picture.
- By day the inside is too dark in the app's light. The pictures lit it 2.2 times brighter; the build needs a daylight of its own.
- To see the cab from outside, our dark glass has to become see-through.
- From 68.5 m the sill hides much of the near apron.
- The wrong green picture, the drawing on the console fronts and the missing faces come from DN's file being wound the wrong way round, not from the cut. The daylight factor of 2.2 was set on that model and is set again on the finished cab.
- The later pictures of the settings rows and the tinted glass, with their scripts, are kept beside the first ones, in the folder `tc3d-718` next to `tc3d-716`.

# How the pictures were made

The page asks how the tower cab at Oakland (KOAK) looks and behaves: TC3D-716 (Show the tower cab choices as pictures and settle them), part of TC3D-709 (Merge the OAK tower cab mod into the official KOAK scenery). Its pictures are over 1 MB and stay out of git.

## Sources

- `scenery/KOAK/tower.glb`, `scenery/KOAK/manifest.json` and `scenery/KOAK/card.webp` of this repo.
- `oak-atct-full.glb`, the textured copy of DN's cab. It is kept outside the repo, never enters it, and TC3D-709 says where it is. It is an untrusted file: run Python that reads it with `-I`, from another folder.

## Where the cab stands

- Height 53.0 m above the ground, so his floor is at 66.74 m, his sill at 67.75 m, his window head at 69.64 m.
- Turn 19.2 degrees. His window posts stand every 30 degrees and ours at 19.2 plus 30 each, so twelve turns fit the posts.
- 19.2 is the pick because two seats then face the North Field runways and two or three face the terminal and runway 30, with the stairs toward the marsh in the west-north-west. DN's own package turn (92.2 in Microsoft Flight Simulator, read as 2.2 here) and the old mod's 0 are nearest to it on that side. DN has not confirmed it; 349.2 is the other near candidate.
- In the pictures the model's origin is moved to the cab's axis, model x 4.33 and z 2.345, and stands on our tower's 37.719474, -122.221899. For the model with its own origin that is 37.719444, -122.221940.
- The ground under the tower is at -30.016 m above the ellipsoid; every height above is measured from it.

## Painted over

The screw head with 123RF's watermark, the Colourbox mesh, the radar equipment drawing of the cab, the duty board with a name on it, and a typed paper on a console (blurred). The pictures' numbers are in `paint` in `build.py`.

## Steps

1. Save the five scripts below: `glb.py` and `build.py` in a scratch folder `<run>`, `mockCab.ts` as `src/renderer/mockCab.ts`, `plan.mjs` as `.tmp/routed/plan.mjs`, `media.py` in `<run>`.
2. Cut the cab. It writes `mock-*.glb` into `scenery/KOAK/`, where the dev server serves them:
   `uv run --no-project --python 3.12 --with numpy --with pillow --with scipy --with fast-simplification python -I <run>/build.py <run> <oak-atct-full.glb> <repo>/scenery/KOAK/tower.glb <repo>/scenery/KOAK`, from `<run>` and through the gate.
3. Write the plan, from the repo root: `node .tmp/routed/plan.mjs`.
4. Take the stills: `pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log .tmp/cab.log --timeout 1200 --slot heavy -- pnpm exec node scripts/dev/stills/shoot.ts .tmp/routed/cab.json --out .tmp/routed/stills/cab`.
5. Copy this folder's `index.html` to `.tmp/mocks/tc3d-716-tower-cab-src/` and make its media:
   `uv run --no-project --with pillow python <run>/media.py .tmp/routed/stills/cab .tmp/mocks/tc3d-716-tower-cab-src/media scenery/KOAK/card.webp`.
6. Make the review copy: `uv run --no-project python ~/.claude/tools/mock-embed/embed_media.py .tmp/mocks/tc3d-716-tower-cab-src/index.html .tmp/mocks/tc3d-716-tower-cab`.
7. Remove `src/renderer/mockCab.ts` and `scenery/KOAK/mock-*.glb`. Neither may be committed.

The first set was taken in several runs. In those, our cut tower also cast shadows in the inside views of questions 1 to 4, 6 and 7, so small shadow differences are expected.

## glb.py

```python
import json, struct, numpy as np
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
class Glb:
    def __init__(s,p):
        b=open(p,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; s.j=json.loads(b[20:20+n]); s.bin=b[20+n+8:]
    def acc(s,i):
        a=s.j['accessors'][i]; v=s.j['bufferViews'][a['bufferView']]; d=np.dtype(CT[a['componentType']]); c=NC[a['type']]
        o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride',0) or d.itemsize*c
        if st==d.itemsize*c: x=np.frombuffer(s.bin,d,a['count']*c,o).reshape(-1,c)
        else:
            raw=np.frombuffer(s.bin,np.uint8,st*(a['count']-1)+d.itemsize*c,o)
            x=np.lib.stride_tricks.as_strided(raw,(a['count'],d.itemsize*c),(st,1)).copy().view(d).reshape(-1,c)
        if a.get('normalized'): x=x.astype(np.float32)/np.iinfo(d).max
        return x[:,0] if c==1 else x
    def img(s,i):
        m=s.j['images'][i]; v=s.j['bufferViews'][m['bufferView']]; o=v.get('byteOffset',0); return s.bin[o:o+v['byteLength']]
    def world(s):
        ns=s.j['nodes']; out=[]
        def mat(n):
            if 'matrix' in n: return np.array(n['matrix'],float).reshape(4,4).T
            t=np.eye(4); 
            q=n.get('rotation',[0,0,0,1]); x,y,z,w=q
            r=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
            t[:3,:3]=r*np.array(n.get('scale',[1,1,1])); t[:3,3]=n.get('translation',[0,0,0]); return t
        def go(i,m):
            m=m@mat(ns[i]); 
            if 'mesh' in ns[i]: out.append((i,ns[i]['mesh'],m))
            for c in ns[i].get('children',[]): go(c,m)
        for r in s.j['scenes'][s.j.get('scene',0)]['nodes']: go(r,np.eye(4))
        return out
```

## build.py

```python
"""Cuts DN's KOAK cab to the mock's lanes. usage: build.py <run dir> <oak-atct-full.glb> <tower.glb> <out dir>"""
import sys, io, json, struct
sys.path.insert(0, sys.argv[1])
from glb import *
from PIL import Image, ImageFilter
import fast_simplification as fs
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
SRC, TOWER, OUT = sys.argv[2:5]
AX, AZ = 4.33, 2.345                      # the cab's axis in the model
SILL, HEAD = 14.75, 16.64                 # his window band
SCREENS = {124, 278, 279, 383, 386, 405, 411, 418, 419, 420, 793, 794, 99}  # pictures that glow
g = Glb(SRC); j = g.j
images = {}
def paint(i, im):
    """The pictures that must not be published, painted over."""
    a = np.asarray(im).copy()
    if i == 97: a[:] = (150, 150, 148)                    # screw head with 123RF's watermark
    if i == 98: a[:] = (26, 26, 28)                       # Colourbox mesh
    if i == 401: a[:] = (176, 176, 170)                   # radar equipment drawing of the cab
    if i == 403: a[:] = (24, 38, 58)                      # duty board with a name on it
    if i == 408:                                          # typed paper on a console
        im = im.filter(ImageFilter.GaussianBlur(im.width / 40)); return im
    return Image.fromarray(a)
def image(i):
    if i not in images: images[i] = paint(i, Image.open(io.BytesIO(g.img(i))).convert('RGB'))
    return images[i]

# ---- read every triangle: positions (N,3,3), uv, colour, image, alpha
P, UV, C, IM, A = [], [], [], [], []
for ni, mi, m in g.world():
    for p in j['meshes'][mi]['primitives']:
        v = g.acc(p['attributes']['POSITION']) @ m[:3, :3].T + m[:3, 3]; I = g.acc(p['indices']).reshape(-1, 3).astype(int)
        mt = j['materials'][p['material']]; b = mt.get('pbrMetallicRoughness', {}); f = b.get('baseColorFactor', [1] * 4); t = b.get('baseColorTexture')
        n = len(I); al = f[3] if mt.get('alphaMode') == 'BLEND' else 1.0
        if mt['name'] == '_0104_MediumBlue': al = -1      # the window panes
        P.append(v[I]); UV.append(g.acc(p['attributes']['TEXCOORD_0'])[I] if t else np.zeros((n, 3, 2)))
        C.append(np.tile(f[:3], (n, 1))); IM.append(np.full(n, j['textures'][t['index']]['source'] if t else -1)); A.append(np.full(n, al))
P, UV, C, IM, A = map(np.concatenate, (P, UV, C, IM, A)); P = P.astype(float); P[..., 0] -= AX; P[..., 2] -= AZ
# ---- the same triangle twice: one copy where both sides look alike, both single-sided where they do not
q = np.round(P * 2000).astype(np.int64); o = np.lexsort((q[..., 2], q[..., 1], q[..., 0]), axis=1); qs = np.take_along_axis(q, o[..., None], 1).reshape(len(P), 9)
_, inv, cnt = np.unique(qs, axis=0, return_inverse=True, return_counts=True); inv = inv.ravel()
look = np.round(np.c_[inv, IM, C * 255, A * 100]).astype(np.int64); _, first = np.unique(look, axis=0, return_index=True); keep = np.zeros(len(P), bool); keep[first] = True
area = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) / 2; keep &= area > 1e-9
P, UV, C, IM, A, inv = (x[keep] for x in (P, UV, C, IM, A, inv)); pair = np.bincount(inv, minlength=inv.max() + 1)[inv] > 1
print('triangles', len(q), 'after removing doubles', len(P), 'textured', (IM >= 0).sum(), 'two faced', pair.sum())
cen = P.mean(1); rad = np.hypot(cen[:, 0], cen[:, 2])
# ---- which part is shell (posts, sill, header, walls outside the glass)
size = P.max(1) - P.min(1)
shell = ((rad > 4.28) & (cen[:, 1] > 14.62) & (cen[:, 1] < 17.0)) | ((rad > 3.95) & (cen[:, 1] > 16.6)) | (rad > 5.05)
glass = (A == -1) | (IM == 0)                 # the panes: a blue one and a pictured one, whose see-through was lost
def weld(T, tag):
    k = np.round(T.reshape(-1, 3) * 5000).astype(np.int64); k = np.c_[k, np.repeat(tag, 3)]
    _, f, i = np.unique(k, axis=0, return_index=True, return_inverse=True); return T.reshape(-1, 3)[f], i.reshape(-1, 3), f
def comps(T, tag):
    v, f, _ = weld(T, tag); e = np.r_[f[:, [0, 1]], f[:, [1, 2]]]
    _, l = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v), len(v))), directed=False); return np.unique(l[f[:, 0]], return_inverse=True)[1].ravel()
def one_side():
    """Of a plain face stored once per side in two colours, the side one sees: outward on closed things, toward the eye on walls."""
    w = np.flatnonzero(pair & (IM < 0)); T = P[w]; ck = np.unique(np.round(C[w] * 255).astype(int), axis=0, return_inverse=True)[1].ravel(); l = comps(T, ck)
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); c = T.mean(1); k = l.max() + 1; m = np.stack([np.bincount(l, c[:, a], k) for a in range(3)], 1) / np.bincount(l, minlength=k)[:, None]
    lo = np.full((k, 3), 1e9); hi = -lo
    for a in range(3): np.minimum.at(lo, l, T[:, a]); np.maximum.at(hi, l, T[:, a])
    d = np.linalg.norm(hi - lo, axis=1); ar = np.bincount(l, np.linalg.norm(n, axis=1), k); vol = np.bincount(l, np.einsum('ij,ij->i', c - m[l], n), k); eye = np.bincount(l, np.einsum('ij,ij->i', np.array([0, 15.5, 0]) - c, n), k)
    s = np.where((d < 3) & (np.abs(vol) > .02 * ar * d), vol, eye)[l]; o = np.lexsort((-s, inv[w])); fst = np.r_[True, np.diff(inv[w][o]) != 0]; drop = np.zeros(len(P), bool); drop[w[o[~fst]]] = True; return ~drop

def simplify(T, col, n):
    """Quadric cut of plain triangles to about n, piece by piece: each piece gets triangles by its size, and crumbs go."""
    ck, ci = np.unique(np.round(col * 255).astype(int), axis=0, return_inverse=True); ci = ci.ravel(); l = comps(T, ci); o = np.argsort(l, kind='stable'); st = np.r_[0, np.flatnonzero(np.diff(l[o])) + 1, len(l)]; cnt = np.diff(st)
    d = np.array([np.linalg.norm(np.ptp(T[o[a:b]].reshape(-1, 3), axis=0)) for a, b in zip(st[:-1], st[1:])]); lo, hi = 0, 1e6
    def share(k): x = np.minimum(cnt, np.maximum(k * d, 12)); return np.where((k * d < 5) & (cnt > 4), 0, x)
    for _ in range(50):
        k = (lo + hi) / 2; lo, hi = (k, hi) if share(k).sum() < n else (lo, k)
    out, oc = [], []; want = share(lo)
    for a, b, w, c in zip(st[:-1], st[1:], want, cnt):
        if w < 1: continue
        t = T[o[a:b]]; cc = ck[ci[o[a]]] / 255
        if w < c * .95:
            v, f, _ = weld(t, np.zeros(len(t), int)); v, f = fs.simplify(v.astype(np.float32), f.astype(np.int32), target_reduction=float(1 - w / c), agg=4); t = v[f].astype(float) if len(f) else t[:0]
        out.append(t); oc.append(np.tile(cc, (len(t), 1)))
    print('pieces', len(cnt), 'dropped', int((want < 1).sum())); return np.concatenate(out), np.concatenate(oc)
def comp_size(T):
    v, f, _ = weld(T, np.zeros(len(T), int)); e = np.r_[f[:, [0, 1]], f[:, [1, 2]]]
    _, l = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v), len(v))), directed=False)
    lo = np.full((l.max() + 1, 3), 1e9); hi = -lo; np.minimum.at(lo, l, v); np.maximum.at(hi, l, v); return np.linalg.norm(hi - lo, axis=1)[l[f[:, 0]]]
def normals(T, crease=38):
    fn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); L = np.linalg.norm(fn, axis=1, keepdims=True); u = fn / np.maximum(L, 1e-12)
    v, f, _ = weld(T, np.zeros(len(T), int)); n = len(T); c = np.cos(np.radians(crease)); out = np.zeros((n, 3, 3))
    order = np.argsort(f.ravel(), kind='stable'); vv = f.ravel()[order]; tri = order // 3; st = np.r_[0, np.flatnonzero(np.diff(vv)) + 1, len(vv)]; ln = np.diff(st)
    for k in np.unique(ln):
        if k > 64: k_idx = st[:-1][ln == k]; 
        s = st[:-1][ln == k]; ix = s[:, None] + np.arange(k); t = tri[ix]; U = u[t]; W = fn[t]
        for a in range(0, len(s), 20000):
            d = np.einsum('nai,nbi->nab', U[a:a+20000], U[a:a+20000]); sg = np.where(np.abs(d) > c, np.sign(d), 0); N = np.einsum('nab,nbi->nai', sg, W[a:a+20000])
            out.reshape(-1, 3)[order[ix[a:a+20000]].ravel()] = N.reshape(-1, 3)
    return out / np.maximum(np.linalg.norm(out, axis=2, keepdims=True), 1e-12)

class Out:
    def __init__(s): s.b = bytearray(); s.v = []; s.a = []; s.j = dict(asset=dict(version='2.0', generator='tc3d-716 mock'), scene=0, scenes=[dict(nodes=[0])], nodes=[dict(mesh=0, name='koak cab')], meshes=[dict(primitives=[])], materials=[], textures=[], images=[], samplers=[dict(magFilter=9729, minFilter=9987)]); s.n = 0
    def view(s, d, tgt=None):
        while len(s.b) % 4: s.b.append(0)
        s.v.append(dict(buffer=0, byteOffset=len(s.b), byteLength=len(d), **({'target': tgt} if tgt else {}))); s.b += d; return len(s.v) - 1
    def arr(s, x, ct, ty, norm=False, tgt=34962):
        a = dict(bufferView=s.view(x.tobytes(), tgt), componentType=ct, count=len(x), type=ty)
        if norm: a['normalized'] = True
        if ty == 'VEC3' and ct == 5126 and not norm: a.update(min=x.min(0).tolist(), max=x.max(0).tolist())
        s.a.append(a); return len(s.a) - 1
    def tex(s, im, q=86):
        b = io.BytesIO(); im.save(b, 'JPEG', quality=q); s.j['images'].append(dict(bufferView=s.view(b.getvalue()), mimeType='image/jpeg')); s.j['textures'].append(dict(source=len(s.j['images']) - 1, sampler=0)); return len(s.j['textures']) - 1
    def prim(s, T, uv, col, mat):
        if not len(T): return
        N = normals(T); V = np.zeros(len(T) * 3, dtype=[('p', '<f4', 3), ('n', '<f4', 3), ('t', '<f4', 2), ('c', 'u1', 4)])
        V['p'] = T.reshape(-1, 3); V['n'] = np.round(N.reshape(-1, 3), 3); V['t'] = 0 if uv is None else uv.reshape(-1, 2)
        if col is not None: V['c'] = np.repeat(np.c_[np.round(col * 255), np.full(len(col), 255)], 3, 0)
        raw = V.view(np.uint8).reshape(len(V), -1); u, i = np.unique(raw, axis=0, return_inverse=True); W = u.copy().view(V.dtype).ravel()
        at = dict(POSITION=s.arr(W['p'].copy(), 5126, 'VEC3'), NORMAL=s.arr(W['n'].copy(), 5126, 'VEC3'))
        if uv is not None: at['TEXCOORD_0'] = s.arr(W['t'].copy(), 5126, 'VEC2')
        if col is not None: at['COLOR_0'] = s.arr(W['c'].copy(), 5121, 'VEC4', True)
        ix = i.ravel().astype(np.uint32); s.j['materials'].append(mat); s.n += len(T)
        ia = s.arr(ix if len(u) > 65535 else ix.astype(np.uint16), 5125 if len(u) > 65535 else 5123, 'SCALAR', tgt=34963)
        s.j['meshes'][0]['primitives'].append(dict(attributes=at, indices=ia, material=len(s.j['materials']) - 1))
    def save(s, p):
        s.j.update(bufferViews=s.v, accessors=s.a, buffers=[dict(byteLength=len(s.b))]); 
        for k in ('textures', 'images'):
            if not s.j[k]: del s.j[k]
        h = json.dumps(s.j, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); b = bytes(s.b) + b'\0' * (-len(s.b) % 4)
        open(p, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(h) + len(b)) + struct.pack('<I4s', len(h), b'JSON') + h + struct.pack('<I4s', len(b), b'BIN\0') + b)
        print(p.split('/')[-1], s.n, 'triangles', len(s.j['meshes'][0]['primitives']), 'draws', round((28 + len(h) + len(b)) / 1e6, 2), 'MB', flush=True); return s.n
def pack(ids, side, cap):
    """Shelf-packs pictures into one sheet; returns the sheet and each picture's box in it."""
    ims = {}
    for i in ids:
        im = image(i); k = min(1, cap.get(i, 256) / max(im.size)); ims[i] = im.resize((max(4, round(im.width * k)), max(4, round(im.height * k))), 3) if k < 1 or min(im.size) < 4 else im
    while True:
        sh = Image.new('RGB', (side, side)); x = y = h = 0; box = {}; ok = True
        for i in sorted(ims, key=lambda i: -ims[i].height):
            w0, h0 = ims[i].size; w, hh = w0 + 4, h0 + 4
            if x + w > side: x = 0; y += h; h = 0
            if y + hh > side: ok = False; break
            sh.paste(ims[i].resize((w, hh)), (x, y)); sh.paste(ims[i], (x + 2, y + 2)); box[i] = ((x + 2.5) / side, (y + 2.5) / side, (w0 - 1) / side, (h0 - 1) / side); x += w; h = max(h, hh)
        if ok: return sh, box
        ims = {i: im.resize((max(4, int(im.width * .85)), max(4, int(im.height * .85))), 3) for i, im in ims.items()}
pbr = lambda **k: dict(metallicFactor=0, roughnessFactor=.9, **k)
fit = {}
side_ok = one_side(); print("one side", side_ok.sum())
def cab(name, total, side, small, drop_shell=False, lift=0, panes=False):
    T = P.copy(); sel = side_ok & ~glass & ~((A >= 0) & (A < .1))
    if drop_shell: sel &= ~shell
    if lift:                                                          # the windows' heads, the header and the ceiling go up, the sill and the desks stay
        y = T[..., 1]; r = np.hypot(T[..., 0], T[..., 2]); far = (r > 4.1) | (y > 16.4); T[..., 1] = y + np.where(far, lift * np.clip((y - SILL) / (HEAD - SILL), 0, 1), 0)
    o = Out(); tx = sel & (IM >= 0); lo = np.array([UV[IM == i].reshape(-1, 2).min(0) if (IM == i).any() else (0, 0) for i in range(IM.max() + 1)]); hi = np.array([UV[IM == i].reshape(-1, 2).max(0) if (IM == i).any() else (0, 0) for i in range(IM.max() + 1)])
    tile = (lo.min(1) < -.05) | (hi.max(1) > 1.05); idx = np.flatnonzero(tx)
    if small:                                                         # tiny pictured pieces go first in the smallest cut
        idx = idx[comp_size(T[idx]) > small]
    ut = sel & (IM < 0) & (A == 1); bl = sel & (IM < 0) & (A < 1) & (A > 0)
    if small: 
        w = np.flatnonzero(ut); w = w[comp_size(T[w]) > small]; ut = np.zeros(len(T), bool); ut[w] = True
    big = np.bincount(IM[idx], minlength=len(tile)); 
    heavy = [i for i in np.flatnonzero(tile) if big[i] > 190 and i != 96]         # the striped metal meshes: too many triangles for a picture; one colour each
    hv = np.isin(IM[idx], heavy); H = idx[hv]; idx = idx[~hv]; hc = np.array([np.asarray(image(i)).reshape(-1, 3).mean(0) / 255 if i in heavy else (0, 0, 0) for i in range(len(tile))])
    US = np.r_[T[ut], T[H]]; UC = np.r_[C[ut], hc[IM[H]] ** 2.2]
    nb = min(bl.sum(), int(total * .03)); BT, BC = simplify(T[bl], C[bl], nb); room = total - len(idx) - len(BT); print(name, 'pictured', len(idx), 'plain', len(US), '->', room)
    ask = room
    for _ in range(6):                                                # flat and tiny pieces stop shrinking early, so ask again for less until the total fits
        ST, SC = simplify(US, UC, max(ask, 1000)); print('asked', int(ask), 'got', len(ST))
        if abs(len(ST) - room) < .04 * total: break
        ask *= room / len(ST)
    sm = np.linalg.norm(np.cross(ST[:, 1] - ST[:, 0], ST[:, 2] - ST[:, 0]), axis=1) > 1e-9; o.prim(ST[sm], None, SC[sm], dict(name='plain', doubleSided=True, pbrMetallicRoughness=pbr()))
    ids = [i for i in np.unique(IM[idx]) if not tile[i]]; cap = {i: 512 for i in (383, 393, 405, 418, 793, 278, 279, 221, 406, 386, 419, 420, 794, 388, 408, 89, 385, 501, 600)}; sheet, box = pack(ids, side, cap)
    b = np.array([box.get(i, (0, 0, 0, 0)) for i in range(len(tile))]); t0 = o.tex(sheet)
    def put(which, **mat):
        for two in (False, True):
            w = which[pair[which] != two]
            if len(w): u = np.clip(UV[w], 0, 1); k = b[IM[w]][:, None]; o.prim(T[w], k[..., :2] + u * k[..., 2:], None, dict(name=mat['name'] + ('' if two else ' one side'), **({'doubleSided': True} if two else {}), **{a: c for a, c in mat.items() if a != 'name'}))
    nt = idx[~tile[IM[idx]]]; sc = np.isin(IM[nt], list(SCREENS)); put(nt[~sc], name='pictures', pbrMetallicRoughness=pbr(baseColorTexture=dict(index=t0)))
    put(nt[sc], name='screens', emissiveFactor=[.85] * 3, emissiveTexture=dict(index=t0), pbrMetallicRoughness=pbr(baseColorTexture=dict(index=t0), baseColorFactor=[.15, .15, .15, 1]))
    for i in np.unique(IM[idx][tile[IM[idx]]]):
        w = idx[IM[idx] == i]; im = image(i).copy(); im.thumbnail((512 if i in (96, 404, 420) else 256,) * 2); k = o.tex(im); s = i in SCREENS
        o.prim(T[w], UV[w], None, dict(name=f'tile {i}', doubleSided=True, **(dict(emissiveFactor=[.85] * 3, emissiveTexture=dict(index=k)) if s else {}), pbrMetallicRoughness=pbr(baseColorTexture=dict(index=k), **(dict(baseColorFactor=[.15, .15, .15, 1]) if s else {}))))
    if len(BT): o.prim(BT, None, BC, dict(name='clear plastic', doubleSided=True, alphaMode='BLEND', pbrMetallicRoughness=pbr(baseColorFactor=[1, 1, 1, .35])))
    if panes: o.prim(T[glass], None, None, dict(name='panes', doubleSided=True, alphaMode='BLEND', pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=.1, baseColorFactor=[.02, .035, .04, .5])))
    fit[name] = o.save(f'{OUT}/{name}.glb')
def tower(name, bars, glass_on):
    """Our tower without its window bars and ceiling, or without its dark glass."""
    t = Glb(TOWER); tj = t.j; tb = bytearray(t.bin); pr = tj['meshes'][0]['primitives']
    for p in list(pr):
        nm = tj['materials'][p['material']]['name']; ac = tj['accessors'][p['indices']]; I = t.acc(p['indices']).reshape(-1, 3); v = t.acc(p['attributes']['POSITION']); c = v[I].mean(1); r = np.hypot(c[:, 0], c[:, 2])
        k = np.ones(len(I), bool)
        if nm == 'dark_gap' and not bars: k = ~((c[:, 1] > 67) & (c[:, 1] < 71.4) & (r < 7))
        if nm == 'cab_glass' and not glass_on: pr.remove(p); continue
        if not k.all():
            ac['count'] = int(k.sum() * 3); ac.pop('min', None); ac.pop('max', None); bv = tj['bufferViews'][ac['bufferView']]; off = bv.get('byteOffset', 0) + ac.get('byteOffset', 0); d = I[k].tobytes(); tb[off:off + len(d)] = d
    h = json.dumps(tj, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    open(f'{OUT}/{name}.glb', 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(h) + len(tb)) + struct.pack('<I4s', len(h), b'JSON') + h + struct.pack('<I4s', len(tb), b'BIN\0') + tb)
tower('mock-tower-nobars', False, True); tower('mock-tower-clear', True, False)
cab('mock-cab-150', 150000, 2048, 0); cab('mock-cab-60', 60000, 2048, .03); cab('mock-cab-300', 300000, 4096, 0)
cab('mock-cab-150-furniture', 150000, 2048, 0, drop_shell=True); cab('mock-cab-150-raised', 150000, 2048, 0, lift=1.23); cab('mock-cab-150-panes', 150000, 2048, 0, drop_shell=True, panes=True)
```

## mockCab.ts

```ts
// Throwaway for the TC3D-716 mock.
import * as Cesium from 'cesium'
import { computeSunElevationDeg } from '@/hooks/useSunElevation'
import { modService } from '@/services/ModService'
import { useSettingsStore } from '@/stores/settingsStore'
import { useWeatherStageStore } from '@/stores/weatherStageStore'
import { addGroundedModel } from '@/utils/groundedModel'
import { towerModelMatrix } from '@/utils/modelOrientation'
import { cabNightFactor } from '@/utils/nightBrightness'
import { applySceneryLight, SceneryShaders, sceneryNightGlow } from '@/utils/sceneryLight'
import { convertToAssetUrlSync } from '@/utils/tauriApi'

const AT = { lat: 37.719474, lon: -122.221899 }
let mine: { dispose: () => void }[] = []
let off: (() => void)[] = []
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function setup(o: any): Promise<void> {
  const viewer = (window as any).__tc3d.viewer as Cesium.Viewer
  for (const f of off) f()
  for (const m of mine) m.dispose()
  mine = []
  off = []
  const s = useSettingsStore.getState() as any
  const night = {
    lightingEnabled: s.cesium.enableLighting ?? s.graphics?.enableLighting ?? true,
    nightDarkeningEnabled: s.cesium.enableNightDarkening ?? s.graphics?.enableNightDarkening ?? true,
    nightDarkeningIntensity: s.cesium.nightDarkeningIntensity ?? s.graphics?.nightDarkeningIntensity ?? 0.9,
  }
  await wait(1500)
  const sun = computeSunElevationDeg(viewer.scene.camera.positionWC, viewer.clock.currentTime)
  const scenery = modService.getScenery('KOAK')
  const base = convertToAssetUrlSync(scenery!.models[0].modelUrl).replace(/[^/]+$/, '')
  const shaders = new SceneryShaders(sceneryNightGlow(sun))
  let ground = -30.016
  const add = (file: string, height: number, rotation: number, light: string) =>
    new Promise<void>((done, fail) => {
      let ready = false
      const g = addGroundedModel({
        viewer,
        url: base + file,
        label: { source: 'mockCab', subject: file },
        position: () => AT,
        fieldElevationFt: 9,
        matrixAt: (h) => {
          ground = h
          return towerModelMatrix(AT.lon, AT.lat, h + height, rotation, 1)
        },
        shadows: file.startsWith('mock-cab') ? Cesium.ShadowMode.ENABLED : Cesium.ShadowMode.DISABLED,
        customShader: light === 'scenery' && !file.startsWith('mock-cab') ? shaders.shaderFor(null) : undefined,
        onGltf: undefined,
        onLoaded: (model) => {
          let seen: unknown = 0
          const lightIt = () => {
            const h = (model as any).environmentMapManager?.sphericalHarmonicCoefficients?.[0]
            if (h === seen) return
            seen = h
            if (light === 'scenery') {
              applySceneryLight(model as any, viewer.scene, sun, night)
              const ibl = model.imageBasedLighting
              const gain = file.startsWith('mock-cab') && (sun ?? 0) > 0 ? 2.2 : 1
              for (const c of (ibl as any).sphericalHarmonicCoefficients ?? []) Cesium.Cartesian3.multiplyByScalar(c, gain, c)
              return
            }
            const f = light === 'dark' ? 0.02 : cabNightFactor(sun, night.nightDarkeningIntensity, night.nightDarkeningEnabled && night.lightingEnabled)
            if (f < 1) {
              const { color, intensity } = viewer.scene.light
              model.lightColor = new Cesium.Cartesian3(color.red * intensity * f, color.green * intensity * f, color.blue * intensity * f)
            }
            model.imageBasedLighting.imageBasedLightingFactor = new Cesium.Cartesian2(f, f)
            console.warn('mock light', file, light, sun, f)
          }
          lightIt()
          off.push(viewer.scene.postRender.addEventListener(lightIt) as any)
          model.readyEvent.addEventListener(() => {
            ready = true
            done()
          })
        },
        onFailed: fail,
      })
      mine.push(g)
      setTimeout(() => (ready ? 0 : fail(new Error('model not ready: ' + file))), 90000)
    })
  // The official tower, hidden where a lane draws its own cut of it.
  const target = Cesium.Cartesian3.fromDegrees(AT.lon, AT.lat, 0)
  const own = () => {
    const list = viewer.scene.primitives as any
    const spare = new Set(mineModels)
    for (let i = 0; i < list.length; i++) {
      const m = list.get(i)
      if (m?.constructor?.name !== 'Model' || spare.has(m)) continue
      const p = Cesium.Matrix4.getTranslation(m.modelMatrix, new Cesium.Cartesian3())
      if (Cesium.Cartesian3.distance(p, target) < 60 && String(m._resource?.url ?? '').indexOf('mock-') < 0) m.show = o.tower === 'own'
    }
  }
  const mineModels: unknown[] = []
  own()
  off.push(viewer.scene.preUpdate.addEventListener(own) as any)
  if (o.tower !== 'own' && o.tower !== 'none') await add(o.tower + '.glb', 0, 39.9, 'scenery')
  if (o.cab) await add(o.cab + '.glb', 53.0, o.rotation ?? 19.2, o.light ?? 'night')
  if (o.fov) (window as any).__tc3d.camera.set({ fov: o.fov })
  if (o.eye !== undefined) {
    const st = useWeatherStageStore.getState() as any
    useWeatherStageStore.setState({ cameraOverride: { ...st.cameraOverride, heightM: ground + o.eye } } as any)
  }
  console.warn('mock ground', ground, 'sun', sun, 'fov', ((viewer.camera.frustum as any).fov * 180) / Math.PI, JSON.stringify(night))
}
```

## plan.mjs

```js
import { writeFileSync } from 'node:fs'
// name, local hour, camera, what mockCab.ts sets up, settings
const rows = [
  ["q1a-runway",13,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-4},{"tower":"mock-tower-nobars","cab":"mock-cab-150","eye":68.5,"light":"scenery"},{}],
  ["q1a-desk",13,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-27},{"tower":"mock-tower-nobars","cab":"mock-cab-150","eye":68.5,"light":"scenery"},{}],
  ["q1b-runway",13,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-4},{"tower":"own","cab":"mock-cab-150-furniture","eye":68.5,"light":"scenery"},{}],
  ["q1b-desk",13,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-27},{"tower":"own","cab":"mock-cab-150-furniture","eye":68.5,"light":"scenery"},{}],
  ["q2b-runway",13,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-4},{"tower":"mock-tower-nobars","cab":"mock-cab-150-raised","eye":69.73,"light":"scenery"},{}],
  ["q2b-desk",13,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-27},{"tower":"mock-tower-nobars","cab":"mock-cab-150-raised","eye":69.73,"light":"scenery"},{}],
  ["q3-60-runway",13,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-4},{"tower":"mock-tower-nobars","cab":"mock-cab-60","eye":68.5,"light":"scenery"},{}],
  ["q3-60-desk",13,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-27},{"tower":"mock-tower-nobars","cab":"mock-cab-60","eye":68.5,"light":"scenery"},{}],
  ["q3-300-runway",13,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-4},{"tower":"mock-tower-nobars","cab":"mock-cab-300","eye":68.5,"light":"scenery"},{}],
  ["q3-300-desk",13,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-27},{"tower":"mock-tower-nobars","cab":"mock-cab-300","eye":68.5,"light":"scenery"},{}],
  ["q4a",22,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-10},{"tower":"mock-tower-nobars","cab":"mock-cab-150","eye":68.5,"light":"dark"},{"darkening":true}],
  ["q4b",22,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-10},{"tower":"mock-tower-nobars","cab":"mock-cab-150","eye":68.5,"light":"night"},{"darkening":true}],
  ["q4c",22,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-10},{"tower":"mock-tower-nobars","cab":"mock-cab-150","eye":68.5,"light":"scenery"},{"darkening":true}],
  ["q4b-off",22,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-10},{"tower":"mock-tower-nobars","cab":"mock-cab-150","eye":68.5,"light":"night"},{}],
  ["q5a-40-day",13,{"lat":37.719135,"lon":-122.222054,"heading":20,"pitch":0},{"tower":"own","eye":70},{}],
  ["q5b-40-day",13,{"lat":37.719135,"lon":-122.222054,"heading":20,"pitch":0},{"tower":"mock-tower-clear","cab":"mock-cab-150-panes","eye":70,"light":"scenery"},{}],
  ["q5a-300-day",13,{"lat":37.716934,"lon":-122.223064,"heading":20,"pitch":2},{"tower":"own","eye":50},{}],
  ["q5b-300-day",13,{"lat":37.716934,"lon":-122.223064,"heading":20,"pitch":2},{"tower":"mock-tower-clear","cab":"mock-cab-150-panes","eye":50,"light":"scenery"},{}],
  ["q5a-40-night",22,{"lat":37.719135,"lon":-122.222054,"heading":20,"pitch":0},{"tower":"own","eye":70},{"darkening":true}],
  ["q5b-40-night",22,{"lat":37.719135,"lon":-122.222054,"heading":20,"pitch":0},{"tower":"mock-tower-clear","cab":"mock-cab-150-panes","eye":70,"light":"dark"},{"darkening":true}],
  ["q5a-300-night",22,{"lat":37.716934,"lon":-122.223064,"heading":20,"pitch":2},{"tower":"own","eye":50},{"darkening":true}],
  ["q5b-300-night",22,{"lat":37.716934,"lon":-122.223064,"heading":20,"pitch":2},{"tower":"mock-tower-clear","cab":"mock-cab-150-panes","eye":50,"light":"dark"},{"darkening":true}],
  ["q6a",13,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-4},{"tower":"none","cab":"mock-cab-150","eye":68.5,"light":"scenery"},{"buildings":false}],
  ["q6b",13,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-4},{"tower":"none","eye":68.5},{"buildings":false}],
  ["q7a-inset",13,{"lat":37.719474,"lon":-122.221899,"heading":150,"pitch":-4},{"tower":"mock-tower-nobars","cab":"mock-cab-150","eye":68.5,"light":"scenery","fov":28},{}],
  ["q4a-off",22,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-10},{"tower":"mock-tower-nobars","cab":"mock-cab-150","eye":68.5,"light":"dark"},{}],
  ["q4c-off",22,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-10},{"tower":"mock-tower-nobars","cab":"mock-cab-150","eye":68.5,"light":"scenery"},{}],
  ["q7b-runway",13,{"lat":37.719474,"lon":-122.221899,"heading":160.7,"pitch":-4},{"tower":"own","eye":68.5},{}],
  ["q7b-inset",13,{"lat":37.719474,"lon":-122.221899,"heading":150,"pitch":-4},{"tower":"own","eye":68.5,"fov":28},{}],
]
const weather = {
  precipitation: null, clouds: [{ type: 'FEW', altitudeFt: 20000, convective: null }],
  wind: { direction: 0, speed: 0, gustSpeed: null }, visibilitySM: 10,
}
const views = rows.map(([name, hour, camera, setup, s]) => ({
  name, airport: 'KOAK', hour, camera: { ...camera, heightM: 40 }, weather, waitMs: 1500,
  settings: {
    cesium: { show3DBuildings: s.buildings !== false },
    ...(s.darkening ? { graphics: { enableNightDarkening: true } } : {}),
  },
  prepare: `const m = await import('/mockCab.ts'); await m.setup(${JSON.stringify(setup)})`,
}))
writeFileSync('.tmp/routed/cab.json', JSON.stringify({ size: [1600, 900], views }))
```

## media.py

```python
import sys
from pathlib import Path
from PIL import Image
stills, out, card = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
out.mkdir(parents=True, exist_ok=True)
for p in stills.glob('q*.png'):
    im = Image.open(p).convert('RGB')
    if p.stem.startswith('q5') and '-300-' in p.stem:
        im = im.crop((400, 340, 1200, 790))
    im.save(out / f'{p.stem}.jpg', quality=90)
Image.open(card).save(out / 'card.webp', quality=90)
```
