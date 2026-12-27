// @ts-nocheck
// Throwaway trial for TC3D-636: draws an airfield's lights two ways and measures them.
import * as Cesium from 'cesium'
import { performanceMonitor } from '@/utils/performanceMonitor'
import { drawnFog } from '@/utils/drawnFog'
import { GpuFrameTimer } from '@/utils/gpuTimer'
import data from './lights.json'

const VS = /* glsl */ `
in vec2 corner;
in vec3 pos;      // east, north, up from the origin, metres
in vec2 facing;   // unit vector the front is seen from, 0 for all round
in vec4 front;    // colour, candela
in vec4 back;
uniform mat4 u_enuToEye;
uniform vec3 u_camEnu;
uniform vec2 u_viewport;
uniform float u_extinction;   // per metre
uniform float u_threshold;    // lux an eye sees against this sky
uniform float u_gain;
out vec2 v_px;
out vec4 v_light;  // colour, alpha
out vec2 v_size;   // core radius px, halo radius px
out float v_depth;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec4 eye = u_enuToEye * vec4(pos, 1.0);
  if (eye.z > -1.0) return;
  vec3 toCam = u_camEnu - pos;
  float dist = length(toCam);
  float side = dot(normalize(toCam.xy), facing);
  bool all = dot(facing, facing) < 0.25;
  vec4 light = all || side >= 0.0 ? front : back;
  // A beam: full along the axis, a tenth of it to the side.
  float beam = all ? 1.0 : mix(0.06, 1.0, pow(abs(side), 6.0));
  float lux = light.a * beam * exp(-u_extinction * dist) / (dist * dist);
  float level = log(max(lux * u_gain / u_threshold, 1e-6)) / 2.302585;  // decades over the threshold
  if (level <= 0.0) return;
  float s = clamp(level / 4.0, 0.0, 1.0);
  float core = mix(0.8, 2.6, s);
  float halo = core + mix(0.5, 9.0, s * s) * (1.0 + 2.0 * (1.0 - exp(-u_extinction * dist)));
  vec2 px = (halo + 1.0) * corner;
  vec4 clip = czm_projection * eye;
  gl_Position = vec4(clip.xy / clip.w + px / u_viewport * 2.0, 0.0, 1.0);
  v_px = px;
  v_size = vec2(core, halo);
  v_light = vec4(light.rgb, smoothstep(0.0, 0.6, level));
  v_depth = -eye.z;
}
`
const FS = /* glsl */ `
uniform sampler2D u_depth;
in vec2 v_px;
in vec4 v_light;
in vec2 v_size;
in float v_depth;
void main() {
  vec2 uv = gl_FragCoord.xy / czm_viewport.zw;
  float raw = texture(u_depth, uv).r;
  if (raw < 1.0) {
    vec4 eye = czm_windowToEyeCoordinates(gl_FragCoord.xy, raw);
    // Ground behind or just before the lamp does not hide it: the drawn tiles are off by decimetres.
    if (-eye.z / eye.w < v_depth * 0.985 - 1.0) discard;
  }
  float r = length(v_px);
  float core = 1.0 - smoothstep(v_size.x - 0.6, v_size.x + 0.6, r);
  float g = max(1.0 - r / v_size.y, 0.0);
  float a = (core + 0.3 * g * g) * v_light.a;
  if (a < 0.003) discard;
  out_FragColor = vec4(mix(v_light.rgb, vec3(1.0), 0.35 * core) * a, 0.0);
}
`
class QuadLights {
  show = true
  constructor(viewer, lights, origin) {
    this.viewer = viewer; this.lights = lights; this.origin = origin
    this.enuToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(origin)
    this.fixedToEnu = Cesium.Matrix4.inverseTransformation(this.enuToFixed, new Cesium.Matrix4())
    this.m = new Cesium.Matrix4(); this.cam = new Cesium.Cartesian3(); this.vp = new Cesium.Cartesian2()
    this.gain = 1
  }
  build(ctx, logDepth) {
    const n = this.lights.length
    const pos = new Float32Array(n * 3), facing = new Float32Array(n * 2), front = new Float32Array(n * 4), back = new Float32Array(n * 4)
    this.lights.forEach((l, i) => { pos.set(l.enu, i * 3); facing.set(l.dir, i * 2); front.set(l.front, i * 4); back.set(l.back, i * 4) })
    const attr = (index, a, c, d) => ({ index, vertexBuffer: Cesium.Buffer.createVertexBuffer({ context: ctx, typedArray: a, usage: Cesium.BufferUsage.STATIC_DRAW }), componentsPerAttribute: c, componentDatatype: Cesium.ComponentDatatype.FLOAT, instanceDivisor: d })
    this.bytes = pos.byteLength + facing.byteLength + front.byteLength + back.byteLength
    this.va = new Cesium.VertexArray({ context: ctx, attributes: [attr(0, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2, 0), attr(1, pos, 3, 1), attr(2, facing, 2, 1), attr(3, front, 4, 1), attr(4, back, 4, 1)] })
    const defines = logDepth ? ['LOG_DEPTH'] : []
    this.program = Cesium.ShaderProgram.fromCache({ context: ctx, vertexShaderSource: new Cesium.ShaderSource({ defines, sources: [VS] }), fragmentShaderSource: new Cesium.ShaderSource({ defines, sources: [FS] }), attributeLocations: { corner: 0, pos: 1, facing: 2, front: 3, back: 4 } })
    if (!this.program.allUniforms) throw new Error('lights shader')
    const scene = this.viewer.scene
    this.command = new Cesium.DrawCommand({
      owner: this, primitiveType: Cesium.PrimitiveType.TRIANGLE_STRIP, vertexArray: this.va, count: 4, instanceCount: n, shaderProgram: this.program, pass: Cesium.Pass.OVERLAY,
      renderState: Cesium.RenderState.fromCache({ depthTest: { enabled: false }, depthMask: false, blending: { enabled: true, equationRgb: Cesium.BlendEquation.ADD, equationAlpha: Cesium.BlendEquation.ADD, functionSourceRgb: Cesium.BlendFunction.ONE, functionDestinationRgb: Cesium.BlendFunction.ONE, functionSourceAlpha: Cesium.BlendFunction.ZERO, functionDestinationAlpha: Cesium.BlendFunction.ONE } }),
      uniformMap: { u_enuToEye: () => this.m, u_camEnu: () => this.cam, u_viewport: () => this.vp, u_depth: () => scene._view.globeDepth.depthStencilTexture, u_extinction: () => (drawnFog()?.densityPerMeter ?? 1 / 40000), u_threshold: () => this.threshold, u_gain: () => this.gain },
    })
  }
  update(frame) {
    if (!this.show || !frame.passes.render) return
    if (!this.viewer.scene._view.globeDepth.depthStencilTexture) return
    const t0 = performance.now()
    if (!this.command) this.build(frame.context, frame.useLogDepth)
    const camera = this.viewer.camera
    Cesium.Matrix4.multiply(camera.viewMatrix, this.enuToFixed, this.m)
    Cesium.Matrix4.multiplyByPoint(this.fixedToEnu, camera.positionWC, this.cam)
    this.vp.x = frame.context.drawingBufferWidth; this.vp.y = frame.context.drawingBufferHeight
    const up = Cesium.Cartesian3.normalize(camera.positionWC, new Cesium.Cartesian3())
    const sine = Cesium.Cartesian3.dot(up, frame.context.uniformState.sunDirectionWC)
    const day = Cesium.Math.clamp((sine + 0.2) / 0.3, 0, 1)
    // Illuminance an eye sees: 8e-7 lux at night to 1e-3 by day (ICAO Annex 3 attachment D), on the app's daylight curve.
    this.threshold = 10 ** Cesium.Math.lerp(-6.1, -3, day * day * (3 - 2 * day))
    frame.commandList.push(this.command)
    this.cpuMs = performance.now() - t0
  }
  isDestroyed() { return false }
  destroy() { this.va?.destroy(); this.program?.destroy() }
}

function pointLights(lights, origin, eyeEnu, threshold) {
  const c = new Cesium.PointPrimitiveCollection({ blendOption: Cesium.BlendOption.TRANSLUCENT })
  const m = Cesium.Transforms.eastNorthUpToFixedFrame(origin)
  for (const l of lights) {
    const dx = eyeEnu.x - l.enu[0], dy = eyeEnu.y - l.enu[1], h = Math.hypot(dx, dy)
    const omni = l.dir[0] === 0 && l.dir[1] === 0
    const side = (dx * l.dir[0] + dy * l.dir[1]) / h
    const v = omni || side >= 0 ? l.front : l.back
    if (v[3] <= 0) continue
    const beam = omni ? 1 : 0.06 + 0.94 * Math.abs(side) ** 6
    const at = (d) => Math.max(0, Math.min(1, Math.log10((v[3] * beam) / (d * d) / threshold) / 4))
    c.add({
      position: Cesium.Matrix4.multiplyByPoint(m, new Cesium.Cartesian3(l.enu[0], l.enu[1], l.enu[2] + 0.4), new Cesium.Cartesian3()),
      color: new Cesium.Color(v[0], v[1], v[2], 0.99), pixelSize: 1,
      scaleByDistance: new Cesium.NearFarScalar(200, 1.6 + 4.4 * at(200), 5000, 1.6 + 4.4 * at(5000)),
      translucencyByDistance: new Cesium.NearFarScalar(200, Math.min(1, at(200) * 6), 8000, Math.min(1, at(8000) * 6)),
    })
  }
  return c
}

export async function prepareLights(win = window) {
  if (win.__lights) return win.__lights
  const viewer = win.__tc3d.viewer
  const cart = data.map((l) => Cesium.Cartographic.fromDegrees(l[2], l[1]))
  const t0 = performance.now()
  await Cesium.sampleTerrainMostDetailed(viewer.terrainProvider, cart)
  const sampleMs = performance.now() - t0
  const ref = cart[data.findIndex((l) => l[0] === 'rwy-centre')].height
  const origin = Cesium.Cartesian3.fromDegrees(-122.38382777777778, 37.61578055555556, ref)
  const inv = Cesium.Matrix4.inverseTransformation(Cesium.Transforms.eastNorthUpToFixedFrame(origin), new Cesium.Matrix4())
  let lifted = 0, bad = 0
  const lights = data.map((l, i) => {
    let h = cart[i].height
    if (!Number.isFinite(h)) { bad++; h = ref }
    // Approach lights stand on piers level with the threshold; the water is lower.
    if (/approach|flasher|threshold/.test(l[0]) && h < ref - 0.5) { h = ref; lifted++ }
    const p = Cesium.Matrix4.multiplyByPoint(inv, Cesium.Cartesian3.fromDegrees(l[2], l[1], h + l[3]), new Cesium.Cartesian3())
    return { kind: l[0], ll: [l[1], l[2]], h: h + l[3], enu: [p.x, p.y, p.z], dir: [l[4], l[5]], front: l.slice(6, 10), back: l.slice(10, 14) }
  })
  const ten = []
  for (let k = 0; k < 10; k++) for (let i = 0; i < lights.length; i++) { const l = lights[i], a = i * 2.4 + k * 0.6283, r = k * 3; ten.push(k ? { ...l, enu: [l.enu[0] + Math.cos(a) * r, l.enu[1] + Math.sin(a) * r, l.enu[2]] } : l) }
  const eye = Cesium.Matrix4.multiplyByPoint(inv, viewer.camera.positionWC, new Cesium.Cartesian3())
  const made = {}, buildMs = {}
  const L = { viewer, lights, ten, made, buildMs, sampleMs, lifted, bad, ref, eye }
  L.use = (name) => {
    for (const k of Object.keys(made)) made[k].show = k === name
    if (name === 'off' || made[name]) return
    let set = name.endsWith('10') ? ten : lights
    if (name.endsWith('100')) { set = []; for (let k = 0; k < 10; k++) for (const l of ten) set.push({ ...l, enu: [l.enu[0] + k, l.enu[1] - k, l.enu[2]] }) }
    const t = performance.now()
    const p = name.startsWith('points') ? pointLights(set, origin, eye, L.threshold ?? 8e-7) : new QuadLights(viewer, set, origin)
    made[name] = p
    // What the primitive's own update costs each frame.
    const inner = p.update.bind(p); p.cpu = []
    p.update = (f) => { const t = performance.now(); inner(f); p.cpu.push(performance.now() - t) }
    viewer.scene.primitives.add(p, 0) // before the drops, so rain falls over the lights
    buildMs[name] = performance.now() - t
  }
  L.drop = () => { for (const k of Object.keys(made)) { viewer.scene.primitives.remove(made[k]); delete made[k] } }
  return (win.__lights = L)
}

const frames = (viewer, n) => new Promise((resolve) => { let c = 0; const off = viewer.scene.postRender.addEventListener(() => { if (++c >= n) { off(); resolve() } }) })
const r2 = (x) => Math.round(x * 1000) / 1000

/** Runs the named states in order and says what each frame costs. */
export async function measure(order, count = 240, win = window) {
  const L = win.__lights, out = []
  for (const name of order) {
    L.use(name)
    await frames(L.viewer, 40)
    performanceMonitor.reset()
    const prim = L.made[name]; if (prim) prim.cpu.length = 0
    const t = performance.now()
    await frames(L.viewer, count)
    const w = win.__tc3d.perf().window
    out.push([name, r2(w.gpuCesiumMs?.median ?? -1), r2(w.gpuCesiumMs?.p95 ?? -1), r2(w.cesiumUpdate.median), r2(w.cesiumDraw.median), r2(w.totalFrame.median), Math.round((count * 1000) / (performance.now() - t)), prim ? r2(prim.cpu.reduce((a, b) => a + b, 0) / Math.max(prim.cpu.length, 1)) : 0])
  }
  return out
}

/** Heap the page holds after building each way, MB, from performance.memory (coarse). */
export async function heap(win = window) {
  const L = win.__lights, out = {}
  const now = () => performance.memory.usedJSHeapSize / 1048576
  const settle = async () => { win.gc?.(); await frames(L.viewer, 60) }
  for (const name of ['points10', 'quads10']) { L.drop(); await settle(); const a = now(); L.use(name); await frames(L.viewer, 5); out[name] = r2(now() - a) }
  out.quads10GpuMB = r2(L.made.quads10.bytes / 1048576)
  L.drop()
  return out
}

/** Opens one inset, waits for it, and measures lights off and on in it. */
export async function inset(order, count) {
  const store = window.__tc3d.stores.viewport.getState()
  const before = new Set(document.querySelectorAll('iframe'))
  const id = store.addViewport()
  const pause = (ms) => new Promise((r) => setTimeout(r, ms))
  let frame = null
  for (let i = 0; i < 120 && !frame; i++) { await pause(500); frame = [...document.querySelectorAll('iframe')].find((f) => !before.has(f) && f.contentWindow?.__tc3d?.viewer) ?? null }
  if (!frame) throw new Error('no inset')
  for (let i = 0; i < 60 && !frame.contentWindow.__tc3d.viewer.scene.globe.tilesLoaded; i++) await pause(500)
  await pause(6000)
  const m = await frame.contentWindow.eval("import('/dev/lightsTrial.ts')")
  await m.prepareLights(frame.contentWindow)
  const c = frame.contentWindow.__tc3d.viewer.scene.canvas
  const rows = await m.measureOwnTimer(order, count, frame.contentWindow)
  const turns = window.__tc3d.insetTurns()
  window.__tc3d.stores.viewport.getState().removeViewport(id)
  return { size: [c.width, c.height], turns: turns && turns.on, rows }
}

const mid = (a, q) => [...a].sort((x, y) => x - y)[Math.floor(a.length * q)]
/** As measure, with a timer of its own round Cesium's render: an inset has none. */
export async function measureOwnTimer(order, count, win) {
  const L = win.__lights, scene = L.viewer.scene, out = []
  const timer = new GpuFrameTimer(scene.canvas.getContext('webgl2') ?? scene.context._gl)
  let got = [], cpu = [], t0 = 0
  const off1 = scene.preUpdate.addEventListener(() => { got.push(...timer.poll()); timer.begin(); t0 = win.performance.now() })
  const off2 = scene.postRender.addEventListener(() => { timer.end(); cpu.push(win.performance.now() - t0) })
  for (const name of order) {
    L.use(name)
    await frames(L.viewer, 40)
    got = []; cpu = []
    const t = performance.now()
    await frames(L.viewer, count)
    out.push([name, r2(mid(got, .5) ?? -1), r2(mid(got, .95) ?? -1), got.length, r2(mid(cpu, .5)), Math.round((count * 1000) / (performance.now() - t))])
  }
  off1(); off2(); timer.dispose()
  return out
}
