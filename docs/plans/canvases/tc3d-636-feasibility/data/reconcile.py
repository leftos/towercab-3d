import csv,gzip,json
from pathlib import Path
R=Path("X:/dev/towercab-3d"); surf=json.loads(gzip.open(R/"src-tauri/resources/airport-surfaces.json.gz").read())["airports"]
rows=list(csv.DictReader(open(R/"src-tauri/resources/runways.csv",encoding="utf-8")))
pf=lambda s: float(s) if s.strip() and s.replace(".","",1).replace("-","",1).isdigit() else 0.0
sel={"empty":lambda r:r["le_elevation_ft"]=="" or r["he_elevation_ft"]=="","empty, any coord":None,"zero as the app reads it (empty or 0)":lambda r:pf(r["le_elevation_ft"])==0 or pf(r["he_elevation_ft"])==0}
C=lambda r:all(r[k] for k in("le_latitude_deg","le_longitude_deg","he_latitude_deg","he_longitude_deg")); L=lambda r:r["le_latitude_deg"] and r["he_latitude_deg"]
for n,f in sel.items():
    if not f: continue
    for cn,cf in(("4 coords",C),("lat only",L),("either end coords",lambda r:(r["le_latitude_deg"] and r["le_longitude_deg"]) or (r["he_latitude_deg"] and r["he_longitude_deg"]))):
        for on,of in(("all",lambda r:1),("open",lambda r:r["closed"]!="1")):
            q=[r for r in rows if r["airport_ident"] in surf and f(r) and cf(r) and of(r)]; A={r["airport_ident"] for r in q}
            print(n,"|",cn,"|",on,"runways",len(q),"airports",len(A),"apt.dat field >=10 m",sum(surf[a]["e"]*.3048>=10 for a in A),">1 km",sum(surf[a]["e"]*.3048>1000 for a in A))
