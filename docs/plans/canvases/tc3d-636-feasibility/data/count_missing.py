"""Count runways with no end height in a runways.csv (bundled and live)."""
import csv, gzip, json, sys, io
from collections import defaultdict
from pathlib import Path
ROOT = Path("X:/dev/towercab-3d")
RES = ROOT / "src-tauri/resources"
D = ROOT / ".tmp/tc3d-636/runway-data"
surf = json.loads(gzip.open(RES / "airport-surfaces.json.gz").read())["airports"]
towers = {p.stem.upper() for p in (RES / "tower-positions").glob("*.json")}
oa = {r["ident"]: r for r in csv.DictReader(open(D / "dl/oa/airports.csv", encoding="utf-8"))}
gps = {r[k]: r for r in oa.values() for k in ("gps_code", "icao_code") if r.get(k)}
bundled_apt = json.load(open(RES / "airports.json", encoding="utf-8"))

def num(s):
    try: return float(s)
    except ValueError: return None

def field_ft(ident):
    r = oa.get(ident) or gps.get(ident)
    if r and num(r["elevation_ft"]) is not None: return num(r["elevation_ft"])
    if ident in surf: return float(surf[ident]["e"])
    if ident in bundled_apt: return float(bundled_apt[ident]["elevation"])
    return None

def run(name, path):
    rows = list(csv.DictReader(open(path, encoding="utf-8")))
    print(f"== {name}: {len(rows)} runways")
    def rep(label, sel):
        ap = defaultdict(list)
        for r in sel: ap[r["airport_ident"]].append(r)
        el = {a: field_ft(a) for a in ap}
        m = {a: abs(e) * .3048 for a, e in el.items() if e is not None}
        tw = sorted(set(ap) & towers)
        print(f"{label}: runways {len(sel)}, airports {len(ap)}, closed runways {sum(r['closed']=='1' for r in sel)}, "
              f"field >=10m {sum(v>=10 for v in m.values())}, >1km {sum(v>1000 for v in m.values())}, no field elev {sum(e is None for e in el.values())}, "
              f"in surfaces: rwy {sum(r['airport_ident'] in surf for r in sel)}/apt {len(set(ap)&set(surf))}, built-in tower apts {len(tw)}")
        return ap, tw
    le = lambda r: r["le_elevation_ft"] == ""
    he = lambda r: r["he_elevation_ft"] == ""
    c1 = lambda r: bool((r["le_latitude_deg"] and r["le_longitude_deg"]) or (r["he_latitude_deg"] and r["he_longitude_deg"]))
    c2 = lambda r: bool(r["le_latitude_deg"] and r["le_longitude_deg"] and r["he_latitude_deg"] and r["he_longitude_deg"])
    op = lambda r: r["closed"] != "1"
    insurf = lambda r: r["airport_ident"] in surf
    S = [("any row, either end empty", lambda r: le(r) or he(r)),
         ("any row, both empty", lambda r: le(r) and he(r)),
         ("coords both, either empty", lambda r: c2(r) and (le(r) or he(r))),
         ("coords both, both empty", lambda r: c2(r) and le(r) and he(r)),
         ("coords both, both empty, pavement", lambda r: c2(r) and le(r) and he(r) and insurf(r)),
         ("coords both, either empty, pavement", lambda r: c2(r) and (le(r) or he(r)) and insurf(r)),
         ("coords both, either empty, pavement, OPEN", lambda r: c2(r) and (le(r) or he(r)) and insurf(r) and op(r)),
         ("DRAWN: open, coords both, either empty", lambda r: c2(r) and op(r) and (le(r) or he(r))),
         ("DRAWN: open, coords both, one empty", lambda r: c2(r) and op(r) and (le(r) != he(r))),
         ("DRAWN: open, coords both, both empty", lambda r: c2(r) and op(r) and le(r) and he(r)),
         ("LOADED: open, coords any, either empty", lambda r: c1(r) and op(r) and (le(r) or he(r)))]
    out = {}
    for label, f in S: out[label] = rep(label, [r for r in rows if f(r)])
    ap, tw = out["DRAWN: open, coords both, either empty"]
    print("tower airports, open drawn:", "; ".join(f"{a} " + ",".join(f"{r['le_ident']}/{r['he_ident']}(le={r['le_elevation_ft'] or '-'} he={r['he_elevation_ft'] or '-'} field={field_ft(a)}ft)" for r in ap[a]) for a in tw))
    ap2, tw2 = out["coords both, either empty"]
    print("tower airports, incl. closed:", len(tw2), " ".join(tw2))
    z = [r for r in rows if op(r) and c2(r) and (num(r["le_elevation_ft"])==0 or num(r["he_elevation_ft"])==0) and (field_ft(r["airport_ident"]) or 0)>=33]
    print("open drawn rows with a WRITTEN 0 ft at a field >=33 ft:", len(z), " ".join(f"{r['airport_ident']}:{r['le_ident']}" for r in z[:12]))
    # written heights that disagree with field by > 100 m
    w=[]
    for r in rows:
        if not(op(r) and c2(r)): continue
        f=field_ft(r["airport_ident"])
        if f is None: continue
        for k in("le","he"):
            v=num(r[k+"_elevation_ft"])
            if v is not None and abs(v-f)*.3048>50: w.append((abs(v-f)*.3048,r["airport_ident"],r[k+"_ident"],v,f))
    w.sort(reverse=True); print("open drawn ENDS written >50 m from field:",len(w),w[:10]); print("  at tower airports:",[x for x in w if x[1] in towers][:10])
run("BUNDLED", RES / "runways.csv")
run("LIVE 2026-12-26", D / "dl/oa/runways.csv")
c=[len(a["p"]) for a in surf.values()]
print("surfaces airports",len(surf),"pavements",sum(c),"exactly one",sum(x==1 for x in c))
print("runway idents (bundled) not in surfaces etc: n/a")
