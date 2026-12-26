"""Where can a hidden runway-end height come from? Errors in metres."""
import csv, gzip, json, random, statistics as st, time, urllib.request, math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np, rasterio
from rasterio.windows import Window
R=Path("X:/dev/towercab-3d"); D=R/".tmp/tc3d-636/runway-data"; FT=.3048
surf=json.loads(gzip.open(R/"src-tauri/resources/airport-surfaces.json.gz").read())["airports"]
tw={p.stem.upper() for p in (R/"src-tauri/resources/tower-positions").glob("*.json")}
rd=lambda p,e="utf-8": list(csv.DictReader(open(p,encoding=e)))
oa={r["ident"]:r for r in rd(D/"dl/oa/airports.csv")}
live=rd(D/"dl/oa/runways.csv"); bund=rd(R/"src-tauri/resources/runways.csv")
def num(s):
    try: return float(s)
    except (TypeError,ValueError): return None
nasr={}; base={}
for r in rd(D/"dl/nasr/APT_BASE.csv","latin-1"):
    base[r["ARPT_ID"]]=num(r["ELEV"])
    if r.get("ICAO_ID"): base[r["ICAO_ID"]]=num(r["ELEV"])
b2={r["ARPT_ID"]:r.get("ICAO_ID") for r in rd(D/"dl/nasr/APT_BASE.csv","latin-1")}
norm=lambda s:s.lstrip("0")
for r in rd(D/"dl/nasr/APT_RWY_END.csv","latin-1"):
    v=(num(r["RWY_END_ELEV"]),r["RWY_END_ELEV_SOURCE"],num(r["LAT_DECIMAL"]),num(r["LONG_DECIMAL"]))
    for k in {r["ARPT_ID"],b2.get(r["ARPT_ID"])}-{None,""}: nasr[(k,norm(r["RWY_END_ID"]))]=v
def nend(ident,end):
    a=oa.get(ident,{})
    for k in (ident,a.get("local_code"),a.get("gps_code"),a.get("icao_code")):
        if k and (k,norm(end)) in nasr: return nasr[(k,norm(end))]
    return None
def field(i):
    a=oa.get(i); v=num(a["elevation_ft"]) if a else None
    return v if v is not None else (float(surf[i]["e"]) if i in surf else None)
us=lambda i: oa.get(i,{}).get("iso_country")=="US"
drawn=lambda r: r["closed"]!="1" and all(r[k] for k in("le_latitude_deg","le_longitude_deg","he_latitude_deg","he_longitude_deg"))
def dist(a,b,c,d):
    return math.hypot((a-c)*111320,(b-d)*111320*math.cos(math.radians(a)))
def s(name,e):
    e=[abs(x) for x in e if x is not None and math.isfinite(x)]
    if not e: print(f"{name:58s} n=0"); return
    print(f"{name:58s} n={len(e):6d} median={np.median(e):7.2f} p90={np.percentile(e,90):7.2f} worst={max(e):8.2f}")
print("== whole population, errors in m, ends of open drawn runways in the LIVE file with a written height")
src={}; e1=[];e2=[];e3=[];e4=[];e5=[]
for r in live:
    if not drawn(r): continue
    i=r["airport_ident"]; f=field(i); h={k:num(r[k+"_elevation_ft"]) for k in("le","he")}
    for k,o in(("le","he"),("he","le")):
        v=h[k]
        if v is None: continue
        if us(i):
            n=nend(i,r[k+"_ident"])
            if n and n[0] is not None:
                src[n[1]]=src.get(n[1],0)+1
                e1.append((v-n[0])*FT); e2.append((f-n[0])*FT if f is not None else None)
        elif f is not None: e3.append((f-v)*FT); 
        if h[o] is not None: (e4 if us(i) else e5).append((h[o]-v)*FT)
s("US: OurAirports live v NASR",e1); s("US: field elevation v NASR",e2); s("World: field elevation v written OurAirports",e3); s("US: other end",e4); s("World: other end",e5)
print("NASR height sources",dict(sorted(src.items(),key=lambda x:-x[1])[:8]))
print("== can the missing ends be filled? (open, drawn, either end empty)")
for name,rows in(("bundled",bund),("live",live)):
    m=[r for r in rows if drawn(r) and (r["le_elevation_ft"]=="" or r["he_elevation_ft"]=="")]
    lv={(r["airport_ident"],r["le_ident"],r["he_ident"]):r for r in live}
    U=[r for r in m if us(r["airport_ident"])]
    def nn(r): return all(r[k+"_elevation_ft"]!="" or ((n:=nend(r["airport_ident"],r[k+"_ident"])) and n[0] is not None) for k in("le","he"))
    lf=sum(1 for r in m if (q:=lv.get((r["airport_ident"],r["le_ident"],r["he_ident"]))) and q["le_elevation_ft"] and q["he_elevation_ft"])
    print(name,"missing",len(m),"| US",len(U),"fully filled by NASR",sum(map(nn,U)),"| filled by live OurAirports",lf,"| field elevation known",sum(field(r["airport_ident"]) is not None for r in m),
      "| in surfaces:",sum(r["airport_ident"] in surf for r in m),"US",sum(r["airport_ident"] in surf for r in U),"NASR",sum(nn(r) for r in U if r["airport_ident"] in surf))
    if name=="live": miss=m
print("== sample of 40 (80 ends)")
random.seed(636)
SURV={"3RD PARTY SURVEY","NGS","NOS","FAA"}
cu=[];cw=[]
for r in live:
    i=r["airport_ident"]
    if not drawn(r) or i not in surf: continue
    if us(i):
        n=[nend(i,r[k+"_ident"]) for k in("le","he")]
        if all(x and x[0] is not None and x[1] in SURV and x[2] for x in n): cu.append((r,n))
    elif num(r["le_elevation_ft"]) and num(r["he_elevation_ft"]): cw.append((r,None))
print("candidates US",len(cu),"world",len(cw))
S=random.sample(cu,20)+random.sample(cw,20)
def tile(lat,lon):
    a,b=math.floor(lat),math.floor(lon)
    n=f"Copernicus_DSM_COG_10_{'N' if a>=0 else 'S'}{abs(a):02d}_00_{'E' if b>=0 else 'W'}{abs(b):03d}_00_DEM"
    return n
env=dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif",GDAL_HTTP_TIMEOUT="60",GDAL_HTTP_MAX_RETRY="3")
def glo(pts):
    """Bilinear GLO-30 heights."""
    out=[None]*len(pts); by={}
    for j,(la,lo) in enumerate(pts): by.setdefault(tile(la,lo),[]).append(j)
    with rasterio.Env(**env):
        for t,js in by.items():
            try:
                with rasterio.open(f"/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/{t}/{t}.tif") as d:
                    fr=[(~d.transform)*(pts[j][1],pts[j][0]) for j in js]
                    c0=max(0,int(min(x[0] for x in fr))-3); r0=max(0,int(min(x[1] for x in fr))-3)
                    c1=min(d.width,int(max(x[0] for x in fr))+4); r1=min(d.height,int(max(x[1] for x in fr))+4)
                    a=d.read(1,window=Window(c0,r0,c1-c0,r1-r0))
                    for j,(x,y) in zip(js,fr):
                        x=min(max(x-.5-c0,0),a.shape[1]-1.001); y=min(max(y-.5-r0,0),a.shape[0]-1.001); xi,yi=int(x),int(y); fx,fy=x-xi,y-yi
                        out[j]=float((a[yi,xi]*(1-fx)+a[yi,xi+1]*fx)*(1-fy)+(a[yi+1,xi]*(1-fx)+a[yi+1,xi+1]*fx)*fy)
            except Exception as e: print("glo fail",t,type(e).__name__,str(e)[:80])
    return out
def epqs(p):
    for t in range(4):
        try:
            j=json.loads(urllib.request.urlopen(f"https://epqs.nationalmap.gov/v1/json?x={p[1]}&y={p[0]}&units=Meters&wkid=4326",timeout=60).read())
            return float(j["value"]),j.get("resolution"),j.get("rasterId")
        except Exception as e: time.sleep(2+2*t)
    return None
def line(r,n,N=41):
    a=(n[0][2],n[0][3]) if n else (float(r["le_latitude_deg"]),float(r["le_longitude_deg"]))
    b=(n[1][2],n[1][3]) if n else (float(r["he_latitude_deg"]),float(r["he_longitude_deg"]))
    return [(a[0]+(b[0]-a[0])*t/(N-1),a[1]+(b[1]-a[1])*t/(N-1)) for t in range(N)]
def fits(z,L):
    z=np.array(z,float); x=np.linspace(0,L,len(z)); o={}
    o["point"]=(z[0],z[-1]); p=np.polyfit(x,z,1); o["line, whole runway"]=(np.polyval(p,0),np.polyval(p,L))
    k=max(5,int(np.ceil(600/L*len(z)))); k=min(k,len(z)); pa=np.polyfit(x[:k],z[:k],1); pb=np.polyfit(x[-k:],z[-k:],1)
    o["line, last 600 m"]=(np.polyval(pa,0),np.polyval(pb,L)); return o
def work(q):
    r,n=q; P=line(r,n); L=dist(*P[0],*P[-1]); z=glo(P); g=fits(z,L) if None not in z else {}
    return g,(epqs(P[0]),epqs(P[-1])) if n else None,L
with ThreadPoolExecutor(6) as ex: W=list(ex.map(work,S))
E={}
rows=[]
for (r,n),(g,u,L) in zip(S,W):
    i=r["airport_ident"]; G="US" if n else "World"
    T=[n[0][0]*FT,n[1][0]*FT] if n else [num(r["le_elevation_ft"])*FT,num(r["he_elevation_ft"])*FT]
    f=field(i)*FT if field(i) is not None else None
    add=lambda k,v: E.setdefault((G,k),[]).append(v)
    for j,k in enumerate(("le","he")):
        if n:
            v=num(r[k+"_elevation_ft"]); add("OurAirports live",v*FT-T[j] if v is not None else None)
            if u[j]: add("USGS 3DEP point (EPQS)",u[j][0]-T[j])
        if f is not None: add("field elevation",f-T[j])
        add("other end",T[1-j]-T[j])
        for q,v in g.items(): add("GLO-30 "+q,v[j]-T[j])
    rows.append(f"{G:5s} {i:8s}{r['le_ident']}/{r['he_ident']} L={L:.0f} truth={T[0]:.1f}/{T[1]:.1f} field={f} glo={[round(x,1) for x in g.get('line, last 600 m',())]} usgs={[ (round(x[0],1),x[1]) if x else None for x in u] if u else '-'}")
for k in sorted(E): s(" ".join(k),E[k])
for k in sorted({k for _,k in E}): s("ALL "+k,E.get(("US",k),[])+E.get(("World",k),[]))
print("\n".join(rows))
print("== GLO-30 tile coverage of the live missing runways")
tl=set(urllib.request.urlopen("https://copernicus-dem-30m.s3.amazonaws.com/tileList.txt",timeout=60).read().decode().split())
no=[r["airport_ident"] for r in miss if tile(float(r["le_latitude_deg"]),float(r["le_longitude_deg"])) not in tl]
print("tiles listed",len(tl),"missing runways",len(miss),"without a tile",len(no),no[:20])
print("== tower airports with a missing height (live), m MSL")
Q=[r for r in miss if r["airport_ident"] in tw]
def w2(r):
    P=line(r,None); z=glo(P); return fits(z,dist(*P[0],*P[-1])),epqs(P[0]),epqs(P[-1])
with ThreadPoolExecutor(6) as ex: V=list(ex.map(w2,Q))
for r,(g,a,b) in zip(Q,V):
    i=r["airport_ident"]; n=[nend(i,r[k+"_ident"]) for k in("le","he")]
    print(i,r["le_ident"]+"/"+r["he_ident"],"field",round(field(i)*FT,1),"NASR",[round(x[0]*FT,1) if x and x[0] is not None else None for x in n],"GLO",[round(x,1) for x in g["line, last 600 m"]],"USGS",[(round(x[0],1),x[1]) if x else None for x in(a,b)])
