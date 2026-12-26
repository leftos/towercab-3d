"""Corrected copy of parse_apt_dat, with counters. A pavement ends at ANY row that is not one of its nodes."""
NODES={111,112,113,114,115,116}
def parse_fixed(text, cat):
    """Yield (icao, name, elev, pavements[{s,v,h}], stats) per airport."""
    out=[]; ap=None; pav=None; rings=None; cur=None; kind=None
    def flush():
        nonlocal pav,cur
        if pav is not None:
            if cur: rings.append(cur)
            r=[x for x in rings if len(x)>=3]
            if rings and len(rings[0])>=3: ap["p"].append({"s":pav[0],"v":rings[0],"h":[x for x in rings[1:] if len(x)>=3]})
        pav=None; cur=None
    for line in text.splitlines():
        t=line.split()
        if not t: continue
        try: c=int(t[0])
        except ValueError: continue
        if c in NODES:
            if pav is not None and len(t)>=3:
                cur.append([float(t[2]),float(t[1])])
                if c in(113,114): rings.append(cur); cur=[]
            continue
        if ap is not None: flush()
        if c in(1,16,17):
            ap={"icao":t[4],"name":" ".join(t[5:]),"e":int(t[1]) if t[1].lstrip("-").isdigit() else 0,"p":[],"order":[],"rw":[],"kind":c} if len(t)>=5 else None
            if ap: out.append(ap)
        elif ap is None: continue
        elif c==110:
            s=cat(int(t[1]) if len(t)>1 and t[1].isdigit() else 0); ap["order"].append((110,s))
            if s!="transparent": pav=s; rings=[]; cur=[]
        elif c in(120,130): ap["order"].append((c,None))
        elif c==100: ap["rw"].append((float(t[1]),float(t[9]),float(t[10]),float(t[18]),float(t[19]),int(t[2])))
        elif c==99: ap=None
    return out
