"""Find ground, solid roof and an eye height for each downloaded cloud."""
import json, math, sys
from pathlib import Path
import numpy as np
from scipy import ndimage

HERE = Path(__file__).resolve().parent
FT = 0.3048
ROOF_TO_EYE = 3.0   # floor to cab ceiling about 3.4, roof build-up about 1.1, minus eye 1.52 above the floor
CELL = 0.75

def load_dof():
    out = []
    for line in open(HERE / "dof/DOF.DAT", encoding="latin-1"):
        t = line[62:80]
        if not ("TWR" in t and "CTRL" in t):
            continue
        try:
            lat = int(line[35:37]) + int(line[38:40]) / 60 + float(line[41:46]) / 3600
            lon = -(int(line[48:51]) + int(line[52:54]) / 60 + float(line[55:60]) / 3600)
            if line[60] == "E": lon = -lon
            out.append((lat, lon, int(line[83:88]) * FT, int(line[89:94]) * FT, line[97:98] + line[99:100], line[122:].strip().split()[-1]))
        except ValueError:
            continue
    return out

def near_dof(dof, lat, lon):
    k = 111320
    best = min(dof, key=lambda d: math.hypot((d[0] - lat) * k, (d[1] - lon) * k * math.cos(math.radians(lat))))
    return math.hypot((best[0] - lat) * k, (best[1] - lon) * k * math.cos(math.radians(lat))), best

def slab(x, y, z, h, half=0.5):
    """Cells with a point in the slab around h: footprint area of the largest connected patch, its centre."""
    m = np.abs(z - h) <= half
    if m.sum() < 4:
        return 0, 0, 0, m
    g = np.zeros((int(100 / CELL),) * 2, bool)
    ix = ((x[m] + 50) / CELL).astype(int).clip(0, g.shape[0] - 1); iy = ((y[m] + 50) / CELL).astype(int).clip(0, g.shape[0] - 1)
    g[ix, iy] = True
    closed = ndimage.binary_closing(np.pad(g, 2), iterations=1)[2:-2, 2:-2] | g
    lab, n = ndimage.label(closed, structure=np.ones((3, 3)))
    if not n:
        return 0, 0, 0, m
    sizes = ndimage.sum(closed, lab, range(1, n + 1))
    b = int(np.argmax(sizes)) + 1
    cx, cy = [(v + 0.5) * CELL - 50 for v in ndimage.center_of_mass(lab == b)]
    sel = np.zeros(len(z), bool); idx = np.flatnonzero(m); sel[idx[lab[ix, iy] == b]] = True
    return sizes[b - 1] * CELL ** 2, cx, cy, sel

def analyse(f, dof):
    d = np.load(HERE / "clouds" / (f["icao"] + ".npz"))
    x, y, z, c = (d[k].astype(float) for k in "xyzc")
    keep = (c != 7) & (c != 18) & (d["w"] == 0)
    t = d["t"]
    x, y, z, c, t = x[keep], y[keep], z[keep], c[keep], t[keep]
    r = np.hypot(x, y)
    o = dict(icao=f["icao"], name=f["name"], type=f["type"], sched=f["sched"], survey=f["survey"], survey_year=f["year"], points=len(z))
    o["density40"] = round(float((r < 40).sum() / (math.pi * 1600)), 2)
    if len(t) and np.median(t) > 1e7:
        o["flown"] = round(1980 + 5 / 365.25 + (np.median(t) + 1e9) / 86400 / 365.25, 1)
    elev = (f["elev_ft"] or 0) * FT
    o["field_elev"] = round(elev, 1)
    dist, db = near_dof(dof, f["lat"], f["lon"])
    o.update(shipped=f["agl"], dof_dist=round(dist), dof_agl=round(db[2], 1), dof_amsl=round(db[3], 1), dof_acc=db[4], dof_date=db[5])
    if (r < 40).sum() < 500:
        o["status"] = "empty"; return o, None
    g = z[(c == 2) & (r < 45)]
    ground = np.median(g) if len(g) > 30 else np.percentile(z[r < 45], 5)
    if elev > 30 and 2.8 < ground / elev < 3.7:
        x, y, z = x, y, z * FT; ground *= FT; o["z_feet"] = 1
    elif elev <= 30 and abs(ground * FT - elev) + 3 < abs(ground - elev) and abs(ground - elev) > 8:
        z = z * FT; ground *= FT; o["z_feet"] = 1
    o["ground"] = round(float(ground), 2)
    h = z - ground
    o["max15"] = round(float(np.percentile(h[r < 15], 99.9)), 1) if (r < 15).any() else 0
    # highest slab that is a real surface: tower search radius 30 m
    m = (r < 30) & (h > 5)
    X, Y, H = x[m], y[m], h[m]
    o["top"] = round(float(H.max()), 2) if len(H) else 0
    best = None
    if len(H) > 20:
        for lev in np.arange(H.max(), 5, -0.25):
            a, cx, cy, sel = slab(X, Y, H, lev)
            if a >= 14:
                # settle on the densest level within 1.5 m below the first hit
                cand = [(slab(X, Y, H, l), l) for l in np.arange(lev, max(lev - 1.75, 5), -0.25)]
                near = [k for k in cand if math.hypot(k[0][1] - cx, k[0][2] - cy) < 8]
                (a, cx, cy, sel), lev = max(near, key=lambda k: k[0][3].sum())
                best = (a, cx, cy, float(np.median(H[sel]))); break
    if not best:
        o["status"] = "no structure"; return o, None
    a, cx, cy, roof = best
    o.update(roof=round(roof, 2), roof_area=round(a), off=round(math.hypot(cx, cy), 1))
    o["roof_lat"] = round(f["lat"] + math.degrees(cy / 6378137), 6)
    o["roof_lon"] = round(f["lon"] + math.degrees(cx / 6378137 / math.cos(math.radians(f["lat"]))), 6)
    rr = np.hypot(X - cx, Y - cy)
    o["antenna_top"] = round(float(H[rr < 12].max()), 2)
    # neck: footprint area 6 m under the roof counts points in the slab wider than the cab => part of a building
    wide = slab(X, Y, H, roof - 6, 1.0)[0] if roof > 12 else 0
    o["area_below"] = round(wide)
    o["eye_ground"] = round(roof - ROOF_TO_EYE, 1)
    o["eye_msl"] = round(ground + roof - ROOF_TO_EYE, 1)
    o["eye_app"] = round(ground + roof - ROOF_TO_EYE - elev, 1)
    o["ship_minus_roof"] = round(f["agl"] - roof, 1)
    o["ship_minus_roof_app"] = round(f["agl"] + elev - ground - roof, 1)
    o["ship_minus_eye_app"] = round(f["agl"] - o["eye_app"], 1)
    # solid layers under the roof: the glass band of a cab holds no horizontal surface as big as the roof
    under = [(slab(X, Y, H, roof - q, 0.3)[0], q) for q in np.arange(1.75, 3.01, 0.25)]
    ua, uq = max(under)
    o["layer_under_area"], o["layer_under_at"] = round(ua), uq
    gap = o["dof_agl"] - roof
    why = []
    if o["density40"] < 2: why.append("sparse")
    if o["off"] > 15: why.append("far")
    if a > 250: why.append("too wide")
    if a < (80 if roof > 50 else 25): why.append("too small")
    if gap < -1.5: why.append("above FAA top")
    if gap > 12: why.append("far below FAA top")
    if ua > 0.5 * a: why.append("second layer")
    if roof < 9: why.append("low")
    o["dof_ground_diff"] = round(o["dof_amsl"] - o["dof_agl"] - ground, 1)
    if abs(o["dof_ground_diff"]) > 3: why.append("ground disagrees with FAA")
    walk = [(slab(X, Y, H, roof - q, 0.2)[0], q) for q in np.arange(3.2, 6.6, 0.2)]
    o["walk_area"], o["walk_below_roof"] = round(max(walk)[0]), round(float(max(walk)[1]), 1)
    o["why"] = ";".join(why); o["clear"] = int(not why)
    o["status"] = "ok"
    return o, (x, y, h, cx, cy, roof)

def plot(items, dof, path, cols=4):
    import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
    rows = math.ceil(len(items) / cols)
    fig, ax = plt.subplots(rows, cols, figsize=(4.6 * cols, 4.6 * rows))
    for q in np.ravel(ax)[len(items):]: q.axis("off")
    for q, f in zip(np.ravel(ax), items):
        o, g = analyse(f, dof)
        q.set_title(f"{f['icao']} {o.get('survey','')[:24]} {o['status']}", fontsize=8)
        if not g:
            continue
        x, y, h, cx, cy, roof = g
        s = (np.abs(x - cx) < 28) & (np.abs(y - cy) < 14)
        q.scatter(x[s] - cx, h[s], s=1.2, c=y[s], cmap="viridis", linewidths=0)
        for v, col, n in ((roof, "red", "roof"), (roof - ROOF_TO_EYE, "orange", "eye"), (o["shipped"], "black", "shipped"), (o["dof_agl"], "blue", "DOF")):
            q.axhline(v, color=col, lw=0.8, ls="--" if n == "DOF" else "-"); q.text(-28, v, f"{n} {v:.1f}", fontsize=7, color=col)
        q.set_ylim(-3, max(o["shipped"], o["top"]) + 4)
    fig.tight_layout(); fig.savefig(path, dpi=80); print(path)

_D = None
def one(f):
    global _D
    _D = _D or load_dof()
    try:
        return analyse(f, _D)[0]
    except Exception as e:
        return dict(icao=f["icao"], status="error " + repr(e)[:120])

def summary(rows):
    import collections
    q = lambda v: [round(float(np.percentile(v, p)), 1) for p in (5, 10, 25, 50, 75, 90, 95)] if len(v) else []
    print("status", collections.Counter(r["status"][:12] for r in rows))
    d = [r["density40"] for r in rows if "density40" in r]
    print("density median", np.median(d), "<0.5:", sum(v < .5 for v in d), "<1:", sum(v < 1 for v in d), "<2:", sum(v < 2 for v in d))
    print("no flown date", sum("flown" not in r for r in rows), "flown<2016", sum(r.get("flown", 9999) < 2016 for r in rows), "name year<2016", sum(0 < r.get("survey_year", 0) < 2016 for r in rows), "no name year", sum(r.get("survey_year") == 0 for r in rows))
    print("z in feet", [r["icao"] for r in rows if r.get("z_feet")])
    print("structure >=8 m within 15 m", sum(r.get("max15", 0) >= 8 for r in rows))
    ok = [r for r in rows if r["status"] == "ok"]
    near = [r for r in ok if r["max15"] >= 8 and r["density40"] >= .5]
    for n, s in (("ok", ok), ("near", near), ("clear", [r for r in ok if r["clear"]])):
        v = np.array([r["ship_minus_roof"] for r in s]); w = np.array([r["ship_minus_roof_app"] for r in s]); e = np.array([r["ship_minus_eye_app"] for r in s])
        b = np.array([r["field_elev"] - r["ground"] for r in s])
        print(n, len(s), "| above roof (over own ground)", int((v > 0).sum()), "median", np.median(v), q(v), "| above roof as the app draws", int((w > 0).sum()), q(w), "| shipped minus eye, app", q(e), "| field elev minus tower ground", q(b), "abs>2:", int((abs(b) > 2).sum()), "abs>5:", int((abs(b) > 5).sum()))
        print("   |ship-roof|>10:", [(r["icao"], r["ship_minus_roof"]) for r in s if abs(r["ship_minus_roof"]) > 10][:45])
        print("   |ship-eye app|: >1", int((abs(e) > 1).sum()), ">3", int((abs(e) > 3).sum()), ">5", int((abs(e) > 5).sum()), ">10", int((abs(e) > 10).sum()))
    cl = [r for r in ok if r["clear"]]
    print("walkway below roof, clear fields where its area > 25:", q([r["walk_below_roof"] for r in cl if r["walk_area"] > 25]), "offset of roof centre from listed point", q([r["off"] for r in cl]), "roof area", q([r["roof_area"] for r in cl]))
    print("clear flown before 2016", sum(r.get("flown", 9999) < 2016 for r in cl), "clear by type", collections.Counter(r["type"] for r in cl), "clear with sched", collections.Counter(r["sched"] for r in cl))
    print("ground disagrees >3 with FAA", [(r["icao"], r["dof_ground_diff"], r["field_elev"], r["ground"], r["survey"], r.get("z_feet")) for r in ok if abs(r["dof_ground_diff"]) > 3])
    print("why of", [(r["icao"], r["why"], r["roof"], r["roof_area"]) for r in ok if r["icao"] in "KSFO KSJC KOAK KSMF KDEN KLAX KECG KDLF KSLI KGVT KPIT KFLL KACT KCID KFFZ KHOP KHSV KLGB KLNK KMFE KPHF TJSJ KRIC".split()])
    print("why ", collections.Counter(w for r in ok for w in r["why"].split(";") if w))
    print("DOF agl vs shipped differ >0.1:", [(r["icao"], r["shipped"], r["dof_agl"]) for r in rows if "dof_agl" in r and abs(r["shipped"] - r["dof_agl"]) > .1][:30], "dof_dist>5", sum(r.get("dof_dist", 0) > 5 for r in rows))

if __name__ == "__main__":
    fields = {f["icao"]: f for f in json.load(open(HERE / "downloaded.json"))}
    dof = load_dof()
    if sys.argv[1] == "ten":
        import random
        six = ["KSFO", "KSJC", "KOAK", "KSMF", "KDEN", "KLAX"]
        pool = sorted(k for k, f in fields.items() if k not in six and f["type"] != "large_airport" and f["sched"] == "no")
        four = random.Random(636).sample(pool, 4)
        print("DOF control towers", len(dof), "pool", len(pool), "four", four)
        items = [fields[k] for k in six + four]
        for f in items:
            print(json.dumps(analyse(f, dof)[0]))
        plot(items, dof, HERE / "pics/ten.png", 5)
    if sys.argv[1] == "all":
        import csv, random, collections
        from concurrent.futures import ProcessPoolExecutor
        with ProcessPoolExecutor(12) as ex:
            rows = list(ex.map(one, fields.values(), chunksize=4))
        cols = []
        for r in rows:
            cols += [k for k in r if k not in cols]
        with open(HERE / "fields.csv", "w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, cols, lineterminator="\n"); w.writeheader(); w.writerows(rows)
        summary(rows)
        ok = [r["icao"] for r in rows if r["status"] == "ok"]
        clear = [r["icao"] for r in rows if r.get("clear")]
        a = sorted(random.Random(12).sample(ok, 12)); b = sorted(random.Random(13).sample([c for c in clear if c not in a], 12))
        print("random from all", a); print("random from clear", b)
        plot([fields[k] for k in a], dof, HERE / "pics/random12-all.png"); plot([fields[k] for k in b], dof, HERE / "pics/random12-clear-b.png")
        plot([fields[k] for k in "KAPG KBUF KDHN KENW KFUL KGRR KHGR KHLR KILG KLEX KLHW KTIX".split()], dof, HERE / "pics/random12-clear-a.png")
        seen = [r for r in rows if r.get("max15", 0) >= 8 and r["density40"] >= .5]
        v = np.array([r["shipped"] - r["max15"] for r in seen]); print("shipped minus highest return within 15 m:", len(seen), "above", int((v > 0).sum()), "median", np.median(v), "of those above", np.median(v[v > 0]), "abs>10", int((abs(v) > 10).sum()))
        c = [r for r in rows if r.get("clear")]; e = np.array([r["ship_minus_roof"] for r in c])
        print("clear: camera within the cab height band today", int(((np.array([r["ship_minus_roof_app"] for r in c]) < -1.5) & (np.array([r["ship_minus_roof_app"] for r in c]) > -4.5)).sum()))
        print("aglHeight set to eye over own ground would leave error", np.percentile([abs(r["field_elev"] - r["ground"]) for r in c], [50, 75, 90, 100]))

