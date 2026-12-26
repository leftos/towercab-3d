"""Download a 140 m true square of USGS EPT points around each shipped US tower position."""
import csv, io, json, math, re, sys, time, urllib.request, urllib.error
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
OUT = HERE / "clouds"
HALF = 70.0
R = 6378137.0

def merc(lat, lon):
    return R * math.radians(lon), R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))

def get(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 404):
                return None
            err = e
        except Exception as e:
            err = e
        time.sleep(1 + i)
    raise RuntimeError(f"{url}: {err}")

def year_of(name):
    ys = [int(y) for y in re.findall(r"(?<!\d)(20[012]\d)(?!\d)", name)]
    if ys:
        return max(ys)
    m = re.search(r"_[ABCD](\d\d)(?:_|$)", name)
    return 2000 + int(m.group(1)) if m else 0

def fetch(url, lat, lon):
    import laspy
    base = url.rsplit("/", 1)[0]
    ept = json.loads(get(url))
    b = ept["bounds"]
    size = b[3] - b[0]
    k = 1 / math.cos(math.radians(lat))
    cx, cy = merc(lat, lon)
    x0, x1, y0, y1 = cx - HALF * k, cx + HALF * k, cy - HALF * k, cy + HALF * k
    def hits(key):
        d, x, y, z = map(int, key.split("-"))
        s = size / 2 ** d
        nx, ny = b[0] + x * s, b[1] + y * s
        return nx <= x1 and nx + s >= x0 and ny <= y1 and ny + s >= y0
    todo, keys, seen = ["0-0-0-0"], [], set()
    with ThreadPoolExecutor(8) as ex:
        while todo:
            pages = list(ex.map(lambda q: get(f"{base}/ept-hierarchy/{q}.json"), todo))
            nxt = []
            for p in pages:
                for key, n in json.loads(p).items():
                    if not hits(key):
                        continue
                    if n == -1:
                        if key not in seen:
                            seen.add(key); nxt.append(key)
                    elif n > 0:
                        keys.append(key)
            todo = nxt
        keys = sorted(set(keys))
        def node(key):
            raw = get(f"{base}/ept-data/{key}.laz")
            if raw is None:
                return None, 0
            las = laspy.read(io.BytesIO(raw))
            x, y = np.asarray(las.x), np.asarray(las.y)
            m = (x >= x0) & (x <= x1) & (y >= y0) & (y <= y1)
            dims = set(las.point_format.dimension_names)
            t = np.asarray(las.gps_time)[m] if "gps_time" in dims else np.zeros(m.sum())
            ov = np.asarray(las.withheld)[m] if "withheld" in dims else np.zeros(m.sum())
            return (( x[m] - cx) / k, (y[m] - cy) / k, np.asarray(las.z)[m], np.asarray(las.classification)[m],
                    np.asarray(las.return_number)[m], np.asarray(las.number_of_returns)[m], np.asarray(las.intensity)[m], t, ov), len(raw)
        res = list(ex.map(node, keys))
    nbytes = sum(r[1] for r in res)
    parts = [r[0] for r in res if r[0] is not None and len(r[0][0])]
    if not parts:
        return None, nbytes, len(keys)
    return [np.concatenate([p[i] for p in parts]) for i in range(9)], nbytes, len(keys)

def job(f):
    best, tried, nb = None, [], 0
    for s in f["surveys"]:
        try:
            pts, n, nodes = fetch(s["url"], f["lat"], f["lon"])
        except Exception as e:
            tried.append([s["name"], "ERR " + str(e)[:150]]); continue
        nb += n
        if pts is None:
            tried.append([s["name"], 0]); continue
        d = np.hypot(pts[0], pts[1])
        near = int((d < 40).sum())
        tried.append([s["name"], near])
        if best is None or near > best[0]:
            best = (near, s, pts)
        if near / (math.pi * 1600) >= 0.5:
            break
    f = dict(f, tried=tried, bytes=nb)
    if best:
        near, s, p = best
        np.savez_compressed(OUT / (f["icao"] + ".npz"), x=p[0].astype("f4"), y=p[1].astype("f4"), z=p[2].astype("f4"), c=p[3].astype("u1"),
                            r=p[4].astype("u1"), n=p[5].astype("u1"), i=p[6].astype("u2"), t=p[7], w=p[8].astype("u1"))
        f.update(survey=s["name"], year=s["year"], points=int(len(p[0])), near40=near)
    return f

def main():
    from shapely.geometry import shape, Point
    from shapely.strtree import STRtree
    feats = json.load(open(HERE / "resources.geojson"))["features"]
    geoms = [shape(x["geometry"]) for x in feats]
    tree = STRtree(geoms)
    airports = json.load(open(REPO / "src-tauri/resources/airports.json", encoding="utf-8"))
    oa = {}
    for row in csv.DictReader(open(HERE / "airports.csv", encoding="utf-8")):
        for k in ("ident", "icao_code", "gps_code"):
            if row[k]:
                oa.setdefault(row[k], row)
    fields = []
    for p in sorted((REPO / "src-tauri/resources/tower-positions").glob("*.json")):
        v = json.load(open(p, encoding="utf-8")).get("view3d")
        if not v:
            print("no view3d", p.stem); continue
        pt = Point(v["lon"], v["lat"])
        a = airports.get(p.stem) or {}
        row = oa.get(p.stem, {})
        cov = [feats[i]["properties"] for i in tree.query(pt) if geoms[i].contains(pt)]
        s = sorted(({"name": c["name"], "url": c["url"], "year": year_of(c["name"])} for c in cov), key=lambda c: -c["year"])
        fields.append(dict(icao=p.stem, lat=v["lat"], lon=v["lon"], agl=v.get("aglHeight", v.get("height")), elev_ft=a.get("elevation"),
                           oa_elev_ft=row.get("elevation_ft"), country=row.get("iso_country"), type=row.get("type"), sched=row.get("scheduled_service"),
                           name=row.get("name"), surveys=s))
    json.dump(fields, open(HERE / "fields.json", "w"), indent=1)
    us = [f for f in fields if not f["icao"].startswith("CY")]
    cov = [f for f in us if f["surveys"]]
    print(len(fields), "positions;", len(us), "US;", len(cov), "covered")
    done, t0 = [], time.time()
    with ProcessPoolExecutor(14) as ex:
        futs = [ex.submit(job, f) for f in cov]
        for i, fu in enumerate(as_completed(futs)):
            done.append(fu.result())
            if i % 50 == 0:
                print(i, round(time.time() - t0), "s", flush=True)
    done.sort(key=lambda f: f["icao"])
    json.dump(done, open(HERE / "downloaded.json", "w"), indent=1)
    print("done", len(done), "with points", sum("survey" in f for f in done), "MB", sum(f["bytes"] for f in done) / 1e6, "s", time.time() - t0)
    print("errors", [(f["icao"], f["tried"]) for f in done if any(isinstance(t[1], str) for t in f["tried"])][:20])

if __name__ == "__main__":
    main()
