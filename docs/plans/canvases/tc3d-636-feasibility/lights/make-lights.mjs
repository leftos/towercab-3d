// Builds KSFO's lights from FAA NASR runway ends and OpenStreetMap taxiways. node make-lights.mjs
import { readFileSync, writeFileSync } from 'node:fs'
const here = import.meta.dirname
const FT = 0.3048
const LAT0 = 37.61578055555556, LON0 = -122.38382777777778
const MLAT = 110990.0, MLON = 111320 * Math.cos((LAT0 * Math.PI) / 180) * 1.00112
const toM = (lat, lon) => [(lon - LON0) * MLON, (lat - LAT0) * MLAT]
const toLL = (e, n) => [LAT0 + n / MLAT, LON0 + e / MLON]
function csv(text) {
  return text.split(/\r?\n/).filter(Boolean).map((l) => [...l.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map((m) => m[2] ?? m[1]))
}
const table = (f) => { const [h, ...r] = csv(readFileSync(here + '/../data/apt/' + f, 'utf8')); return r.filter((x) => x[4] === 'SFO').map((x) => Object.fromEntries(h.map((k, i) => [k, x[i]]))) }
const ends = table('APT_RWY_END.csv'), rwys = table('APT_RWY.csv')
const C = { white: [1, .93, .8], yellow: [1, .72, .2], red: [1, .12, .06], green: [.1, 1, .45], blue: [.18, .35, 1], flash: [.85, .92, 1] }
const lights = []
// dir: unit vector from which the front is seen; [0,0] all round. cd in candela, h metres above ground.
function put(kind, e, n, h, dir, front, fcd, back, bcd, elev = null) { lights.push({ kind, e, n, h, dir, front, fcd, back, bcd, elev }) }
const rects = []
for (const r of rwys) {
  const [a, b] = ends.filter((x) => x.RWY_ID === r.RWY_ID)
  const w = r.RWY_WIDTH * FT
  const P = (x) => ({ id: x.RWY_END_ID, end: toM(+x.LAT_DECIMAL, +x.LONG_DECIMAL), thr: x.LAT_DISPLACED_THR_DECIMAL ? toM(+x.LAT_DISPLACED_THR_DECIMAL, +x.LONG_DISPLACED_THR_DECIMAL) : toM(+x.LAT_DECIMAL, +x.LONG_DECIMAL), elev: +(x.DISPLACED_THR_ELEV || x.RWY_END_ELEV) * FT, als: x.APCH_LGT_SYSTEM_CODE, reil: x.RWY_END_LGTS_FLAG === 'Y', cl: x.CNTRLN_LGTS_AVBL_FLAG === 'Y', tdz: x.TDZ_LGT_AVBL_FLAG === 'Y', vgsi: x.VGSI_CODE, disp: +(x.DISPLACED_THR_LEN || 0) * FT })
  const A = P(a), B = P(b)
  const dx = B.end[0] - A.end[0], dy = B.end[1] - A.end[1], L = Math.hypot(dx, dy)
  const u = [dx / L, dy / L], v = [-u[1], u[0]] // v left of travel A->B
  rects.push({ o: A.end, u, v, L, half: w / 2 })
  const at = (s, t) => [A.end[0] + u[0] * s + v[0] * t, A.end[1] + u[1] * s + v[1] * t]
  // seen by traffic from A looks toward B: the light faces A, dir = -u
  const faceA = [-u[0], -u[1]], faceB = u
  const steps = Math.ceil(L / (200 * FT)), ds = L / steps
  const caution = Math.min(2000 * FT, L / 2)
  for (let i = 0; i <= steps; i++) for (const side of [-1, 1]) {
    const s = i * ds, p = at(s, side * (w / 2 + 1.5))
    put('rwy-edge', p[0], p[1], .35, faceA, L - s < caution ? C.yellow : C.white, 10000, s < caution ? C.yellow : C.white, 10000)
  }
  for (let s = 75 * FT; s < L - 20; s += 50 * FT) {
    const col = (left) => left <= 1000 * FT ? C.red : left <= 3000 * FT ? (Math.round(s / (50 * FT)) % 2 ? C.red : C.white) : C.white
    const p = at(s, .6)
    put('rwy-centre', p[0], p[1], .02, faceA, col(L - s), 5000, col(s), 5000)
  }
  for (const [X, inward, left, face, sThr] of [[A, u, v, faceA, A.disp], [B, faceA, [-v[0], -v[1]], faceB, B.disp]]) {
    const q = (o, s, t) => [o[0] + inward[0] * s + left[0] * t, o[1] + inward[1] * s + left[1] * t]
    // runway end: red toward the runway; green toward the approach where the threshold is not displaced
    for (let k = 0; k < 4; k++) for (const sd of [-1, 1]) {
      const p = q(X.end, -.9, sd * (w / 2 - k * 10 * FT))
      put('rwy-end', p[0], p[1], .35, face, C.green, X.disp ? 0 : 5000, C.red, 2500)
    }
    if (X.disp) for (let k = 0; k < 5; k++) for (const sd of [-1, 1]) {
      const p = q(X.thr, 0, sd * (w / 2 + 3 + k * 10 * FT))
      put('threshold', p[0], p[1], .35, face, C.green, 5000, C.green, 0)
    }
    if (X.reil) for (const sd of [-1, 1]) { const p = q(X.thr, 0, sd * (w / 2 + 40 * FT)); put('reil', p[0], p[1], .9, face, C.flash, 15000, C.flash, 0) }
    if (X.tdz) for (let s = 100 * FT; s <= 3000 * FT; s += 100 * FT) for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) {
      const p = q(X.thr, s, sd * (36 * FT + k * 5 * FT)); put('tdz', p[0], p[1], .02, face, C.white, 5000, C.white, 0)
    }
    if (X.vgsi) for (let k = 0; k < 4; k++) { const p = q(X.thr, 1000 * FT, (w / 2 + 50 * FT + k * 30 * FT)); put('papi', p[0], p[1], .9, face, k < 2 ? C.white : C.red, 15000, C.white, 0) }
    const bar = (st, off, count, gap, col, cd, kind) => { for (let k = 0; k < count; k++) { const p = q(X.thr, -st * FT, (off + (k - (count - 1) / 2) * gap) * FT); put(kind, p[0], p[1], st * FT > X.disp ? 1.5 : .05, face, col, cd, col, 0, X.elev) } }
    if (X.als.startsWith('ALSF2')) {
      for (let st = 100; st <= 2400; st += 100) {
        bar(st, 0, 5, 3.4, C.white, 20000, 'approach')
        if (st < 1000) { bar(st, -36, 3, 5, C.red, 5000, 'approach'); bar(st, 36, 3, 5, C.red, 5000, 'approach') }
        if (st >= 1000) bar(st, 0, 1, 0, C.flash, 30000, 'flasher')
      }
      for (const o of [-1, 1]) { bar(500, o * 20, 4, 5, C.white, 20000, 'approach'); bar(1000, o * 30, 8, 5, C.white, 20000, 'approach') }
      const n = Math.round((w + 90 * FT) / (5 * FT)); for (let k = 0; k <= n; k++) { const p = q(X.thr, -3, -w / 2 - 45 * FT + k * 5 * FT); put('threshold', p[0], p[1], .1, face, C.green, 10000, C.green, 0) }
    } else if (X.als) {
      for (let st = 200; st <= 1400; st += 200) bar(st, 0, 5, 2.5, C.white, 10000, 'approach')
      for (const o of [-1, 1]) bar(1000, o * 27.5, 5, 2.5, C.white, 10000, 'approach')
      const fl = X.als === 'MALSR' ? [1600, 1800, 2000, 2200, 2400] : [1000, 1200, 1400]
      for (const st of fl) bar(st, 0, 1, 0, C.flash, 20000, 'flasher')
      for (let k = 0; k <= 20; k++) { const p = q(X.thr, -1, -w / 2 + (k * w) / 20); put('threshold', p[0], p[1], .1, face, C.green, 5000, C.green, 0) }
    }
  }
}
const onRunway = (e, n, m) => rects.some((r) => { const x = e - r.o[0], y = n - r.o[1], s = x * r.u[0] + y * r.u[1], t = x * r.v[0] + y * r.v[1]; return s > -m && s < r.L + m && Math.abs(t) < r.half + m })
const osm = JSON.parse(readFileSync(here + '/../data/ksfo-osm.json', 'utf8')).elements
const taxi = osm.filter((x) => x.type === 'way' && (x.tags.aeroway === 'taxiway' || x.tags.aeroway === 'taxilane')).map((x) => x.geometry.map((g) => toM(g.lat, g.lon)))
const segs = taxi.flatMap((w) => w.slice(1).map((p, i) => [w[i], p]))
const segDist = (e, n, [a, b]) => { const x = b[0] - a[0], y = b[1] - a[1], l = x * x + y * y; const t = l ? Math.max(0, Math.min(1, ((e - a[0]) * x + (n - a[1]) * y) / l)) : 0; return Math.hypot(e - a[0] - x * t, n - a[1] - y * t) }
const nearest = (e, n) => Math.min(...segs.map((s) => segDist(e, n, s)))
function walk(line, step, fn) {
  let carry = 0
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!l) continue
    const d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]
    let s = carry; for (; s < l; s += step) fn(a[0] + d[0] * s, a[1] + d[1] * s, d)
    carry = s - l
  }
}
const seen = new Map()
const free = (kind, e, n, gap) => { const cx = Math.floor(e / gap), cy = Math.floor(n / gap); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const p of seen.get(kind + (cx + i) + ',' + (cy + j)) ?? []) if (Math.hypot(p[0] - e, p[1] - n) < gap) return false; const k = kind + cx + ',' + cy; seen.set(k, [...(seen.get(k) ?? []), [e, n]]); return true }
const EDGE = 11.4 + 3
for (const w of taxi) {
  walk(w, 15.2, (e, n, d) => { if (!onRunway(e, n, -5) && free('c', e, n, 6)) put('twy-centre', e, n, .02, [-d[0], -d[1]], C.green, 200, C.green, 200) })
  let turn = 0
  walk(w, 30, (e, n, d) => { for (const sd of [-1, 1]) { const x = e - d[1] * EDGE * sd, y = n + d[0] * EDGE * sd; if (!onRunway(x, y, 4) && nearest(x, y) > EDGE - 1.2 && free('e', x, y, 18)) put('twy-edge', x, y, .35, [0, 0], C.blue, 5, C.blue, 5) } })
}
const holds = osm.filter((x) => x.tags.aeroway === 'holding_position' && x.tags['holding_position:type'] !== 'ILS')
const mids = []
for (const h of holds.filter((x) => x.type === 'way')) { const g = h.geometry.map((p) => toM(p.lat, p.lon)); mids.push(g[Math.floor(g.length / 2)]); walk(g, 3, (e, n) => put('stop-bar', e, n, .05, [0, 0], C.red, 100, C.red, 100)) }
let alone = 0
for (const h of holds.filter((x) => x.type === 'node')) { const [e, n] = toM(h.lat, h.lon); if (mids.some((m) => Math.hypot(m[0] - e, m[1] - n) < 30)) continue; alone++
  const s = segs.reduce((a, b) => segDist(e, n, a) < segDist(e, n, b) ? a : b); const l = Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) || 1; const t = [-(s[1][1] - s[0][1]) / l, (s[1][0] - s[0][0]) / l]
  for (let k = -4; k <= 4; k++) put('stop-bar', e + t[0] * k * 3, n + t[1] * k * 3, .05, [0, 0], C.red, 100, C.red, 100) }
const count = {}; for (const l of lights) count[l.kind] = (count[l.kind] ?? 0) + 1
console.log(JSON.stringify({ total: lights.length, count, holdWays: mids.length, holdNodesAlone: alone, taxiwayKm: segs.reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0) / 1000 }, null, 1))
const rnd = (x, d) => +x.toFixed(d)
writeFileSync(here + '/../data/lights.json', JSON.stringify(lights.map((l) => { const [lat, lon] = toLL(l.e, l.n); return [l.kind, rnd(lat, 7), rnd(lon, 7), l.h, rnd(l.dir[0], 4), rnd(l.dir[1], 4), ...l.front, l.fcd, ...l.back, l.bcd, l.elev] })))
