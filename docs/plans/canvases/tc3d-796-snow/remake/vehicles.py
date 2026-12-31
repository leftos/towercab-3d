"""Five box vehicles in one glb, metres, Y up: a stand-in for small scenery, since the bundled scenery has none."""
import json, math, struct, sys
from pathlib import Path

COL = {"white": (.86,.87,.88), "yellow": (.93,.70,.08), "dark": (.05,.05,.06), "blue": (.07,.20,.50), "steel": (.62,.65,.68),
       "red": (.65,.08,.06), "glass": (.06,.09,.12), "orange": (.90,.35,.05)}
geo = {k: ([], [], []) for k in COL}

def add(col, pts, normal):
    p, n, i = geo[col]
    base = len(p)
    p += pts; n += [normal]*len(pts)
    for k in range(1, len(pts)-1): i += [base, base+k, base+k+1]

def box(col, x, y, z, w, h, d):
    a, b = x-w/2, x+w/2; c, e = y, y+h; f, g = z-d/2, z+d/2
    add(col, [(a,c,g),(b,c,g),(b,e,g),(a,e,g)], (0,0,1)); add(col, [(b,c,f),(a,c,f),(a,e,f),(b,e,f)], (0,0,-1))
    add(col, [(b,c,g),(b,c,f),(b,e,f),(b,e,g)], (1,0,0)); add(col, [(a,c,f),(a,c,g),(a,e,g),(a,e,f)], (-1,0,0))
    add(col, [(a,e,g),(b,e,g),(b,e,f),(a,e,f)], (0,1,0)); add(col, [(a,c,f),(b,c,f),(b,c,g),(a,c,g)], (0,-1,0))

def tank(col, x, y, z, length, r, n=16):
    ring = [(math.cos(2*math.pi*k/n), math.sin(2*math.pi*k/n)) for k in range(n+1)]
    a, b = x-length/2, x+length/2
    for (c0,s0),(c1,s1) in zip(ring, ring[1:]):
        m = ((c0+c1)/2, (s0+s1)/2); q = math.hypot(*m)
        add(col, [(a,y+r*s0,z+r*c0),(b,y+r*s0,z+r*c0),(b,y+r*s1,z+r*c1),(a,y+r*s1,z+r*c1)], (0,m[1]/q,m[0]/q))
    add(col, [(b,y+r*s,z+r*c) for c,s in reversed(ring[:-1])], (1,0,0)); add(col, [(a,y+r*s,z+r*c) for c,s in ring[:-1]], (-1,0,0))

def wheels(xs, z, half, r=.5):
    for x in xs:
        for s in (-1,1): box("dark", x, 0, z+s*half, 2*r, 2*r, .35)

# fuel truck
wheels((-3.6,-2.4,3.4), 0, 1.05); box("dark",0,.8,0,10,.3,2.2); tank("steel",-1.4,2.3,0,7,1.15); box("yellow",3.9,.9,0,2.1,2.1,2.4); box("glass",4.5,1.9,0,1.0,.8,2.42)
# high-lift truck
wheels((-2.6,2.8), 9, 1.05); box("dark",0,.8,9,8.4,.3,2.2); box("white",-1.1,1.4,9,6,2.5,2.4); box("blue",3.1,.9,9,1.9,1.9,2.4); box("glass",3.7,1.8,9,.8,.7,2.42)
# van
wheels((-1.5,1.6), 17, .85, .36); box("white",0,.45,17,5.2,1.7,1.95); box("glass",1.7,1.3,17,1.3,.6,1.97); box("orange",.3,2.15,17,1.2,.15,.4)
# tug and three carts
wheels((13.2,14.8), 3, .7, .35); box("yellow",14,.5,3,3,.8,1.6); box("dark",13.6,1.3,3,.9,.5,1.2)
for k in range(3):
    x = 10-3.8*k+20; wheels((x-.9,x+.9), 3, .65, .22); box("dark",x,.45,3,3,.15,1.6); box(("red","blue","steel")[k],x,.6,3,2.4,1.0,1.4)
# stairs truck
wheels((12,16), 12, .95, .42); box("white",14,.7,12,6.4,.5,2.0); box("white",16.4,1.2,12,1.5,1.5,2.0)
for k in range(10): box("steel",15.4-.55*k,1.25+.28*k,12,.6,.22,1.7)

buf, views, acc, prims, mats = b"", [], [], [], []
def put(data, target):
    global buf
    views.append({"buffer":0,"byteOffset":len(buf),"byteLength":len(data),"target":target}); buf += data + b"\0"*(-len(data)%4)
    return len(views)-1
lin = lambda c: c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4
for name,(p,n,i) in geo.items():
    if not p: continue
    lo, hi = [min(v[k] for v in p) for k in range(3)], [max(v[k] for v in p) for k in range(3)]
    a = len(acc)
    acc.append({"bufferView":put(b"".join(struct.pack("<3f",*v) for v in p),34962),"componentType":5126,"count":len(p),"type":"VEC3","min":lo,"max":hi})
    acc.append({"bufferView":put(b"".join(struct.pack("<3f",*v) for v in n),34962),"componentType":5126,"count":len(n),"type":"VEC3"})
    acc.append({"bufferView":put(struct.pack(f"<{len(i)}H",*i),34963),"componentType":5123,"count":len(i),"type":"SCALAR"})
    prims.append({"attributes":{"POSITION":a,"NORMAL":a+1},"indices":a+2,"material":len(mats)})
    mats.append({"name":name,"doubleSided":True,"pbrMetallicRoughness":{"baseColorFactor":[*map(lin,COL[name]),1],"metallicFactor":0,"roughnessFactor":.7}})
doc = {"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],"nodes":[{"mesh":0}],"meshes":[{"primitives":prims}],"materials":mats,
       "accessors":acc,"bufferViews":views,"buffers":[{"byteLength":len(buf)}]}
j = json.dumps(doc).encode(); j += b" "*(-len(j)%4)
out = Path(sys.argv[1]); out.write_bytes(struct.pack("<4sII",b"glTF",2,28+len(j)+len(buf))+struct.pack("<I4s",len(j),b"JSON")+j+struct.pack("<I4s",len(buf),b"BIN\0")+buf)
print(out, out.stat().st_size)
