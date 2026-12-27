// TC3D-540: start time, memory and airport switches with official scenery, headless.
// node measure.mjs start [--pairs 6]     start times with 1 and 50 scenery airports (this PC, critical slot)
// node measure.mjs memory --set 1|50     figures with KSFO shown
// node measure.mjs switch --set 50|0 [--inset none|kept|replaced] [--snapshot]   ten switches, then an airport without scenery
// Common: --out <file.json>. It starts its own dev server and browser and stops them by process id.
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, createWriteStream, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const HERE = import.meta.dirname
/** The nearest folder up that holds package.json: the script runs from its tracked place and from a copy. */
function findRoot(folder) {
  if (existsSync(join(folder, 'package.json'))) return folder
  const parent = dirname(folder)
  if (parent === folder) throw new Error('no package.json in any folder above ' + HERE)
  return findRoot(parent)
}
const ROOT = findRoot(HERE)
const { chooseBrowser, scrub } = await import(pathToFileURL(join(ROOT, 'scripts/dev/stills/browser.ts')).href)
const { parseReadyPort, withoutIonToken } = await import(pathToFileURL(join(ROOT, 'scripts/dev/stills/shoot.ts')).href)
// Outside .tmp/routed, so the copies stay on the machine that made them.
const WORK = join(ROOT, '.tmp', 'scenery-memory-work')
const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i < 0 ? fallback : process.argv[i + 1] }
const flag = (name) => process.argv.includes('--' + name)
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const children = []
const profiles = []

const APP_FLAGS = ['--enable-gpu-rasterization', '--enable-zero-copy', '--ignore-gpu-blocklist', '--enable-webgl2-compute-context',
  '--force_high_performance_gpu', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--use-angle=d3d11']

const CODES = ['KSFO', 'KOAK', 'KLAX', 'KDEN', 'KIAD', 'KJFK', 'KSMF', 'KRNO', 'KMRY', 'KSTS', 'KBOS', 'KORD', 'KATL', 'KDFW', 'KSEA',
  'KPDX', 'KSLC', 'KPHX', 'KLAS', 'KSAN', 'KMIA', 'KMCO', 'KTPA', 'KFLL', 'KCLT', 'KPHL', 'KEWR', 'KLGA', 'KDCA', 'KBWI', 'KPIT', 'KCLE',
  'KDTW', 'KMSP', 'KMDW', 'KSTL', 'KMCI', 'KMEM', 'KBNA', 'KIAH', 'KHOU', 'KAUS', 'KSAT', 'KMSY', 'EGLL', 'EHAM', 'EDDF', 'LFPG', 'LEMD', 'KABQ']
const NO_SCENERY = 'KSJC'

/** A scenery folder of n airports: KSFO's copies, with the real KOAK when there is more than one. */
function sceneryDir(n) {
  const dir = join(WORK, 'set' + n)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  for (const code of CODES.slice(0, n)) {
    const source = join(ROOT, 'scenery', code === 'KOAK' ? 'KOAK' : 'KSFO')
    mkdirSync(join(dir, code))
    for (const name of readdirSync(source)) {
      if (name === 'manifest.json') {
        const manifest = JSON.parse(readFileSync(join(source, name), 'utf8'))
        manifest.airport = code
        writeFileSync(join(dir, code, name), JSON.stringify(manifest, null, 2))
      } else if (name.endsWith('.glb')) {
        try { linkSync(join(source, name), join(dir, code, name)) } catch { copyFileSync(join(source, name), join(dir, code, name)) }
      }
    }
  }
  return dir
}

/** Puts the set of n airports in the folder the running server reads; the dev API lists it afresh on every request. */
function serveSet(n) {
  const active = join(WORK, 'active')
  if (serveSet.current === n) return
  if (serveSet.current !== undefined) renameSync(active, join(WORK, 'set' + serveSet.current))
  renameSync(join(WORK, 'set' + n), active)
  serveSet.current = n
}

function stop(child) {
  if (child.pid === undefined || child.exitCode !== null) return
  spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
}
function cleanup() {
  for (const child of children.splice(0).reverse()) stop(child)
  for (const profile of profiles.splice(0)) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }) } catch (e) { console.error('profile left: ' + e.code) }
  }
}

async function startServer(n, dir = sceneryDir(n)) {
  const mods = join(WORK, 'no-mods')
  mkdirSync(mods, { recursive: true })
  const child = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), '--mode', 'headless', '--port', '0'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    env: { ...process.env, TC3D_SCENERY_DIR: dir, TC3D_MODS_DIR: mods },
  })
  children.push(child)
  let port = null
  let text = ''
  child.stdout.on('data', (chunk) => {
    text += chunk
    for (const line of text.split('\n')) port ??= parseReadyPort(line)
  })
  child.stderr.on('data', (chunk) => process.stderr.write(scrub(String(chunk))))
  for (let i = 0; i < 720; i++) {
    if (child.exitCode !== null) throw new Error('the dev server exited with ' + child.exitCode)
    if (port) {
      const health = await fetch('http://localhost:' + port + '/api/dev-health').then((r) => r.json()).catch(() => null)
      if (health) {
        console.log('server set' + n + ' on ' + port + ': ' + JSON.stringify(health))
        if (!health.ionToken) throw new Error('no ion token loaded')
        return { origin: 'http://localhost:' + port, child }
      }
    }
    await sleep(250)
  }
  throw new Error('the dev server did not start')
}

function connect(url) {
  const socket = new WebSocket(url)
  const pending = new Map()
  const listeners = []
  let next = 0
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(String(data))
    if (message.id === undefined) { for (const fn of listeners) fn(message.method, message.params); return }
    const call = pending.get(message.id)
    if (!call) return
    pending.delete(message.id)
    clearTimeout(call.timer)
    if (message.error) call.fail(new Error(call.method + ': ' + message.error.message))
    else call.done(message.result)
  }
  socket.onclose = () => { for (const call of pending.values()) { clearTimeout(call.timer); call.fail(new Error('the browser went away')) } }
  return new Promise((opened, failed) => {
    socket.onerror = () => failed(new Error('no CDP connection'))
    socket.onopen = () => opened({
      on: (fn) => listeners.push(fn),
      close: () => socket.close(),
      send: (method, params = {}, timeoutMs = 120000) => new Promise((done, fail) => {
        const id = ++next
        const timer = setTimeout(() => { pending.delete(id); fail(new Error(method + ': no answer in ' + timeoutMs + ' ms')) }, timeoutMs)
        pending.set(id, { done, fail, timer, method })
        socket.send(JSON.stringify({ id, method, params }))
      }),
    })
  })
}

/** Runs in every document before its scripts: marks of the start. */
function pageMarks() {
  performance.setResourceTimingBufferSize(20000)
  const m = (window.__m = { marks: {}, logs: [] })
  for (const kind of ['log', 'warn', 'error']) {
    const own = console[kind]
    console[kind] = (...args) => {
      const text = args.map(String).join(' ')
      if (text.includes('[ModService]') || text.includes('[useSceneryModels]')) m.logs.push([Math.round(performance.now() * 10) / 10, text.slice(0, 160)])
      own.apply(console, args)
    }
  }
  const timer = setInterval(() => {
    if (!m.marks.harness && window.__tc3d) m.marks.harness = performance.now()
    if (!m.marks.ready && document.querySelector('.main-content') && !document.querySelector('.loading-screen')) m.marks.ready = performance.now()
    if (m.marks.harness && m.marks.ready) clearInterval(timer)
  }, 5)
}

/** Runs in every document before its scripts: live WebGL textures and buffers, and their bytes. */
function pageGl() {
  const live = (window.__gl = { contexts: 0, textures: 0, textureBytes: 0, buffers: 0, bufferBytes: 0, renderbuffers: 0, renderbufferBytes: 0, framebuffers: 0, programs: 0 })
  const sizes = new WeakMap()
  const P = WebGL2RenderingContext.prototype
  const G = WebGL2RenderingContext
  const sum = (faces) => { let t = 0; for (const v of faces.values()) t += v; return t }
  const setSize = (object, key, bytes, total) => {
    if (!object) return
    const faces = sizes.get(object) ?? new Map()
    const before = sum(faces)
    faces.set(key, bytes)
    sizes.set(object, faces)
    live[total] += sum(faces) - before
  }
  const typeBytes = (type) => (type === G.FLOAT || type === G.UNSIGNED_INT ? 4 : type === G.HALF_FLOAT || type === G.UNSIGNED_SHORT ? 2 : 1)
  const channels = (format) => ({ [G.RGBA]: 4, [G.RGB]: 3, [G.RG]: 2, [G.RED]: 1, [G.LUMINANCE]: 1, [G.ALPHA]: 1, [G.LUMINANCE_ALPHA]: 2, [G.DEPTH_COMPONENT]: 1 })[format] ?? 4
  const sized = (format) => ({ [G.RGBA16F]: 8, [G.RGBA32F]: 16, [G.R8]: 1, [G.RG8]: 2, [G.R16F]: 2, [G.R32F]: 4, [G.RG16F]: 4, [G.DEPTH_COMPONENT16]: 2, [G.DEPTH32F_STENCIL8]: 8 })[format] ?? 4
  const textureOf = (gl, target) => {
    const cube = target >= G.TEXTURE_CUBE_MAP_POSITIVE_X && target <= G.TEXTURE_CUBE_MAP_NEGATIVE_Z
    if (cube || target === G.TEXTURE_CUBE_MAP) return gl.getParameter(G.TEXTURE_BINDING_CUBE_MAP)
    if (target === G.TEXTURE_3D) return gl.getParameter(G.TEXTURE_BINDING_3D)
    if (target === G.TEXTURE_2D_ARRAY) return gl.getParameter(G.TEXTURE_BINDING_2D_ARRAY)
    return gl.getParameter(G.TEXTURE_BINDING_2D)
  }
  const wrap = (name, after) => {
    const own = P[name]
    P[name] = function (...args) { const out = own.apply(this, args); after(this, args, out); return out }
  }
  for (const [kind, count, total] of [['Texture', 'textures', 'textureBytes'], ['Buffer', 'buffers', 'bufferBytes'],
    ['Renderbuffer', 'renderbuffers', 'renderbufferBytes'], ['Framebuffer', 'framebuffers', null], ['Program', 'programs', null]]) {
    const gone = new WeakSet()
    wrap('create' + kind, () => { live[count]++ })
    wrap('delete' + kind, (gl, [object]) => {
      if (!object || gone.has(object)) return
      gone.add(object)
      live[count]--
      if (total && sizes.has(object)) { live[total] -= sum(sizes.get(object)); sizes.delete(object) }
    })
  }
  wrap('texImage2D', (gl, a) => {
    const [target, level] = a
    let w, h, format, type
    if (a.length >= 9) { w = a[3]; h = a[4]; format = a[6]; type = a[7] } else { const s = a[5]; w = s.displayWidth ?? s.width; h = s.displayHeight ?? s.height; format = a[3]; type = a[4] }
    setSize(textureOf(gl, target), target + ':' + level, w * h * channels(format) * typeBytes(type), 'textureBytes')
  })
  wrap('texStorage2D', (gl, [target, levels, format, w, h]) => {
    let bytes = 0
    for (let i = 0; i < levels; i++) bytes += Math.max(1, w >> i) * Math.max(1, h >> i) * sized(format)
    setSize(textureOf(gl, target), 'storage', bytes * (target === G.TEXTURE_CUBE_MAP ? 6 : 1), 'textureBytes')
  })
  wrap('texImage3D', (gl, a) => setSize(textureOf(gl, a[0]), a[0] + ':' + a[1], a[3] * a[4] * a[5] * channels(a[7]) * typeBytes(a[8]), 'textureBytes'))
  wrap('compressedTexImage2D', (gl, a) => setSize(textureOf(gl, a[0]), a[0] + ':' + a[1], a[6]?.byteLength ?? 0, 'textureBytes'))
  wrap('generateMipmap', (gl, [target]) => {
    const texture = textureOf(gl, target)
    const faces = sizes.get(texture)
    if (faces) { faces.delete('mips'); setSize(texture, 'mips', 0, 'textureBytes'); setSize(texture, 'mips', Math.round(sum(faces) / 3), 'textureBytes') }
  })
  wrap('bufferData', (gl, [target, data]) => {
    const name = { [G.ARRAY_BUFFER]: G.ARRAY_BUFFER_BINDING, [G.ELEMENT_ARRAY_BUFFER]: G.ELEMENT_ARRAY_BUFFER_BINDING, [G.UNIFORM_BUFFER]: G.UNIFORM_BUFFER_BINDING }[target]
    if (name) setSize(gl.getParameter(name), 'data', typeof data === 'number' ? data : (data?.byteLength ?? 0), 'bufferBytes')
  })
  wrap('renderbufferStorage', (gl, [, format, w, h]) => setSize(gl.getParameter(G.RENDERBUFFER_BINDING), 's', w * h * sized(format), 'renderbufferBytes'))
  wrap('renderbufferStorageMultisample', (gl, [, samples, format, w, h]) =>
    setSize(gl.getParameter(G.RENDERBUFFER_BINDING), 's', w * h * sized(format) * Math.max(1, samples), 'renderbufferBytes'))
}

async function openPage(origin, inits) {
  const profile = mkdtempSync(join(tmpdir(), 'tc3d-scenery-'))
  profiles.push(profile)
  const exe = chooseBrowser(process.env)[0]
  const child = spawn(exe, ['--headless=new', '--disable-extensions', ...APP_FLAGS, '--remote-debugging-port=0', '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-background-networking', '--window-size=1600,900', 'about:blank'],
  { stdio: 'ignore', windowsHide: true, env: withoutIonToken(process.env) })
  children.push(child)
  let active = null
  for (let i = 0; i < 300 && !active; i++) {
    try { const [port, path] = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); if (path) active = { port: port.trim(), path: path.trim() } } catch { /* not written yet */ }
    if (!active) await sleep(100)
  }
  if (!active) throw new Error('the browser did not open its debugging port')
  const browser = await connect('ws://127.0.0.1:' + active.port + active.path)
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' })
  const page = await connect('ws://127.0.0.1:' + active.port + '/devtools/page/' + targetId)
  const requests = []
  const consoleErrors = new Map()
  const contexts = new Map()
  page.on((method, params) => {
    if (method === 'Network.requestWillBeSent' && params.request.url.includes('/api/mods/')) requests.push(params.request.url.replace(origin, ''))
    if (method === 'Runtime.executionContextCreated' && params.context.auxData?.isDefault) contexts.set(params.context.id, params.context.auxData.frameId)
    if (method === 'Runtime.executionContextDestroyed') contexts.delete(params.executionContextId)
    if (method === 'Runtime.executionContextsCleared') contexts.clear()
    if (method === 'Runtime.exceptionThrown') { const t = scrub(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text).slice(0, 300); consoleErrors.set(t, (consoleErrors.get(t) ?? 0) + 1) }
    if (method === 'Runtime.consoleAPICalled' && (params.type === 'error' || params.type === 'warning')) {
      const t = params.type + ': ' + scrub(params.args.map((a) => a.value ?? a.description ?? '').join(' ')).slice(0, 300)
      consoleErrors.set(t, (consoleErrors.get(t) ?? 0) + 1)
    }
  })
  await page.send('Page.enable')
  await page.send('Network.enable')
  await page.send('Runtime.enable')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false })
  for (const init of inits) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + init + ')()' })
  await page.send('Page.bringToFront')
  const { frameTree } = await page.send('Page.getFrameTree')
  const mainFrame = frameTree.frame.id
  const contextOf = (frameId) => [...contexts].find(([, frame]) => frame === frameId)?.[0]
  const evaluate = async (expression, { contextId = contextOf(mainFrame), timeoutMs = 120000 } = {}) => {
    const reply = await page.send('Runtime.evaluate', { expression, contextId, awaitPromise: true, returnByValue: true }, timeoutMs)
    if (reply.exceptionDetails) throw new Error('page: ' + scrub(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text).slice(0, 500))
    return reply.result.value
  }
  const until = async (expression, timeoutMs, options) => {
    const end = Date.now() + timeoutMs
    while (Date.now() < end) {
      try { if (await evaluate(expression, options)) return true } catch { /* still loading */ }
      await sleep(100)
    }
    return false
  }
  await page.send('Page.navigate', { url: origin + '/' })
  let reloaded = false
  if (!(await until('Boolean(window.__m?.marks.ready && window.__m.marks.harness)', 90000))) {
    reloaded = true
    await page.send('Page.reload')
    if (!(await until('Boolean(window.__m?.marks.ready && window.__m.marks.harness)', 90000))) throw new Error('the app did not get ready')
  }
  return { exe, page, requests, consoleErrors, contexts, mainFrame, contextOf, evaluate, until, reloaded,
    close: async () => { stop(child); page.close(); browser.close(); await sleep(300) } }
}

// ---- start ----------------------------------------------------------------------------------------------------
async function startOnce(origin, n) {
  const p = await openPage(origin, [pageMarks])
  await sleep(3000)
  const figures = await p.evaluate(`(() => {
    const all = performance.getEntriesByType('resource')
    const mods = all.filter((e) => e.name.includes('/api/mods/'))
    const manifests = mods.filter((e) => e.name.endsWith('/manifest.json'))
    const discover = mods.filter((e) => e.name.includes('/api/mods/discover'))
    const span = (list) => list.length ? Math.max(...list.map((e) => e.responseEnd)) - Math.min(...list.map((e) => e.startTime)) : 0
    return { harnessMs: window.__m.marks.harness, readyMs: window.__m.marks.ready, resources: all.length, modRequests: mods.length,
      discoverRequests: discover.length, discoverMs: span(discover), manifestRequests: manifests.length, manifestSpanMs: span(manifests),
      manifestEachMs: manifests.map((e) => e.duration), logs: window.__m.logs }
  })()`)
  const airport = await p.evaluate("import('/stores/airportStore.ts').then((m) => m.useAirportStore.getState().currentAirport?.icao ?? null)")
  const glbBefore = p.requests.filter((u) => u.includes('.glb')).length
  const run = { airports: n, reloaded: p.reloaded, ...figures, airport, glbBeforeChoice: glbBefore }
  if (flag('choose') || startOnce.choose) {
    p.requests.length = 0
    await p.evaluate("window.__tc3d.stores.settings.getState().updateCesiumSettings({ show3DBuildings: true })")
    await p.evaluate("import('/stores/airportStore.ts').then((m) => { m.useAirportStore.getState().selectAirport('KSFO') })")
    run.readyAfterChoice = await p.until("window.__tc3d.scenery.models.length > 0 && window.__tc3d.scenery.models.every((m) => m.loaded || m.failed)", 60000)
    await sleep(2000)
    run.requestsAfterChoice = [...p.requests]
  }
  await p.close()
  return run
}

async function start(out) {
  // One server for both sets, since Vite allows one per project; the set is swapped while no page is open.
  rmSync(join(WORK, 'active'), { recursive: true, force: true })
  sceneryDir(1)
  sceneryDir(50)
  serveSet(1)
  const { origin } = await startServer(1, join(WORK, 'active'))
  await startOnce(origin, 1) // warms Vite's transforms; not counted
  serveSet(50)
  await startOnce(origin, 50)
  const pairs = Number(arg('pairs', 6))
  const runs = []
  for (let i = 0; i < pairs; i++) {
    startOnce.choose = i === pairs - 1
    for (const n of i % 2 ? [50, 1] : [1, 50]) {
      serveSet(n)
      const run = await startOnce(origin, n)
      runs.push(run)
      console.log('start ' + n + ': ready ' + Math.round(run.readyMs) + ' ms, manifests ' + run.manifestRequests + ' in ' + Math.round(run.manifestSpanMs) + ' ms, glb ' + run.glbBeforeChoice)
      writeFileSync(out, JSON.stringify({ runs }, null, 1))
    }
  }
}

// ---- memory ---------------------------------------------------------------------------------------------------
const PROBE = `(async () => {
  const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /[/]deps[/]cesium[.]js/.test(n))
  if (!url) throw new Error('no cesium module')
  const C = await import(url)
  window.__C = C
  const scene = window.__tc3d.viewer.scene
  const models = []
  let tileset = null
  const walk = (list) => { for (let i = 0; i < list.length; i++) { const p = list.get(i); if (!p) continue
    if (p instanceof C.Model) models.push(p); else if (p instanceof C.Cesium3DTileset) tileset = p; else if (typeof p.get === 'function') walk(p) } }
  walk(scene.primitives)
  const isMod = (text) => String(text).includes('/api/mods/')
  const drawn = models.filter((m) => isMod(m._resource?.url))
  const stats = C.ResourceCache.statistics
  const keys = Object.keys(C.ResourceCache.cacheEntries)
  const modKeys = keys.filter(isMod)
  const total = (sizes, only) => Object.entries(sizes).filter(([k]) => !only || isMod(k)).reduce((s, [, v]) => s + v, 0)
  const byAirport = {}
  for (const k of modKeys) { const a = /[.]official[/]([A-Z0-9]+)[/]/.exec(k)?.[1] ?? '?'; byAirport[a] = (byAirport[a] ?? 0) + 1 }
  return {
    icao: window.__tc3d.scenery.icao, hidden: window.__tc3d.scenery.hiddenKeys.length,
    drawn: drawn.length, drawnUrls: drawn.map((m) => m._resource.url.split('/.official/')[1]), otherModels: models.length - drawn.length,
    cacheEntries: keys.length, modEntries: modKeys.length, byAirport,
    modGeometry: total(stats._geometrySizes, true), modTextures: total(stats._textureSizes, true),
    geometry: stats.geometryByteLength, textures: stats.texturesByteLength,
    tileset: tileset?.totalMemoryUsageInBytes ?? null, globeTiles: scene.globe._surface._tileReplacementQueue.count,
    shaders: scene.context.shaderCache.numberOfShaders,
    listeners: { postRender: scene.postRender.numberOfListeners, postUpdate: scene.postUpdate.numberOfListeners,
      preRender: scene.preRender.numberOfListeners, terrainChanged: scene.globe.terrainProviderChanged.numberOfListeners },
    gl: { ...window.__gl },
  }
})()`

const SETTLED = `(() => {
  const app = window.__tc3d
  if (!app) return null
  const scene = app.viewer.scene
  let tiles = true
  for (let i = 0; i < scene.primitives.length; i++) { const p = scene.primitives.get(i); if (p && typeof p.tilesLoaded === 'boolean' && p.show && !p.tilesLoaded) tiles = false }
  const C = window.__C
  return JSON.stringify([scene.globe.tilesLoaded && tiles, app.scenery.icao, app.scenery.models.map((m) => m.loaded || m.failed),
    C ? [Object.keys(C.ResourceCache.cacheEntries).filter((k) => k.includes('/api/mods/')).length, C.ResourceCache.statistics.texturesByteLength] : 0])
})()`

/** Waits until nothing in the frame loads and its scenery is the wanted one, held for 4 s. */
async function settle(p, frame, icao, timeoutMs = 120000) {
  const end = Date.now() + timeoutMs
  let last = null
  let since = 0
  while (Date.now() < end) {
    let now = null
    try { now = await p.evaluate(SETTLED, { contextId: p.contextOf(frame()) }) } catch { /* the frame is being replaced */ }
    const state = now ? JSON.parse(now) : null
    const good = state && state[0] && state[1] === icao && state[2].every(Boolean) && (icao === null || state[2].length > 0)
    if (!good || now !== last) { since = Date.now(); last = now }
    if (good && Date.now() - since >= 4000) return true
    await sleep(250)
  }
  return false
}

const READ_MODELS = `function () {
  const out = { total: this.length, destroyed: 0, scenery: {} }
  for (const m of this) {
    let gone = false
    try { gone = m.isDestroyed() } catch { gone = true }
    if (gone) out.destroyed++
    const hit = /[.]official[/]([A-Z0-9]+)[/][^/]+[/]([^/?]+)/.exec(m._resource?.url ?? '')
    if (hit) { const key = hit[1] + '/' + hit[2] + (gone ? ' destroyed' : ' alive'); out.scenery[key] = (out.scenery[key] ?? 0) + 1 }
  }
  return out
}`
/** Names every way from the viewer, React's tree and Cesium's cache to a destroyed scenery model: breadth-first over own properties. */
const TRACE = `function () {
  const targets = new Set()
  for (const m of this) { let gone = false; try { gone = m.isDestroyed() } catch { gone = true } if (gone && /[.]official[/]/.test(m._resource?.url ?? '')) targets.add(m) }
  if (targets.size === 0) return { targets: 0, paths: [] }
  const container = [...document.querySelectorAll('*')].find((el) => Object.keys(el).some((k) => k.startsWith('__reactContainer')))
  const fiber = container && container[Object.keys(container).find((k) => k.startsWith('__reactContainer'))]
  const roots = [['viewer', window.__tc3d.viewer], ['ResourceCache', window.__C.ResourceCache.cacheEntries], ['react', fiber]]
  const from = new Map()
  let queue = []
  for (const [name, o] of roots) if (o && !from.has(o)) { from.set(o, [null, name]); queue.push(o) }
  const pathOf = (o) => { const parts = []; while (o) { const [parent, key] = from.get(o); parts.unshift(key + (parent ? '' : '')); o = parent } return parts.join('.') }
  const paths = []
  let seen = 0
  const visit = (parent, key, value) => {
    if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return
    if (targets.has(value)) { if (paths.length < 40) paths.push(pathOf(parent) + '.' + String(key) + ' -> ' + value._resource.url.split('/.official/')[1]); return }
    if (from.has(value) || ArrayBuffer.isView(value) || value instanceof Node || value === window) return
    from.set(value, [parent, String(key)])
    queue.push(value)
  }
  while (queue.length && seen < 4000000) {
    const batch = queue
    queue = []
    for (const o of batch) {
      seen++
      if (o instanceof Map) { for (const [k, v] of o) { visit(o, 'mapKey', k); visit(o, 'map(' + String(typeof k === 'object' ? 'obj' : k).slice(0, 40) + ')', v) } }
      else if (o instanceof Set) for (const v of o) visit(o, 'set', v)
      let keys = []
      try { keys = Object.getOwnPropertyNames(o) } catch { continue }
      for (const k of keys) {
        let d
        try { d = Object.getOwnPropertyDescriptor(o, k) } catch { continue }
        if (d && 'value' in d) visit(o, k, d.value)
      }
    }
  }
  return { targets: targets.size, seen, paths }
}`
const READ_DEAD = "function () { let gone = 0; for (const o of this) { try { if (o.isDestroyed()) gone++ } catch { gone++ } } return { total: this.length, destroyed: gone } }"

async function instances(p, contextId, prototype, reader) {
  const found = await p.page.send('Runtime.evaluate', { expression: prototype, contextId, objectGroup: 'q' })
  const { objects } = await p.page.send('Runtime.queryObjects', { prototypeObjectId: found.result.objectId, objectGroup: 'q' })
  const read = await p.page.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: reader, returnByValue: true, objectGroup: 'q' })
  await p.page.send('Runtime.releaseObjectGroup', { objectGroup: 'q' })
  return read.result.value
}

async function probeFrame(p, frameId) {
  const contextId = p.contextOf(frameId)
  const figures = await p.evaluate(PROBE, { contextId })
  figures.models = await instances(p, contextId, 'window.__C.Model.prototype', READ_MODELS)
  // Only at the very end: reading every property makes V8 create lazy objects, which raises the heap for good.
  if (probeFrame.trace && Object.keys(figures.models.scenery).some((k) => k.endsWith('destroyed'))) {
    figures.held = await instances(p, contextId, 'window.__C.Model.prototype', TRACE)
    console.log('held: ' + JSON.stringify(figures.held, null, 1))
  }
  figures.envMaps = await instances(p, contextId, 'window.__C.DynamicEnvironmentMapManager.prototype', READ_DEAD)
  return figures
}

async function probe(p, label, insetFrame) {
  await p.page.send('HeapProfiler.collectGarbage')
  const main = await probeFrame(p, p.mainFrame)
  const inset = insetFrame ? await probeFrame(p, insetFrame) : null
  await p.page.send('HeapProfiler.collectGarbage')
  await sleep(300)
  await p.page.send('HeapProfiler.collectGarbage')
  const heap = await p.page.send('Runtime.getHeapUsage')
  const dom = await p.page.send('Memory.getDOMCounters')
  const row = { label, heap, dom, main, inset }
  const mb = (b) => (b / 1048576).toFixed(1)
  for (const [name, f] of [['main', main], ['inset', inset]]) {
    if (!f) continue
    console.log([label, name, f.icao ?? '-', 'heap ' + mb(heap.usedSize), 'backing ' + mb(heap.backingStorageSize ?? 0), 'docs ' + dom.documents, 'drawn ' + f.drawn,
      'modEntries ' + f.modEntries + ' ' + JSON.stringify(f.byAirport), 'modGeo ' + mb(f.modGeometry), 'modTex ' + mb(f.modTextures), 'geo ' + mb(f.geometry), 'tex ' + mb(f.textures),
      'glTex ' + f.gl.textures + '/' + mb(f.gl.textureBytes), 'glBuf ' + f.gl.buffers + '/' + mb(f.gl.bufferBytes), 'prog ' + f.gl.programs, 'shaders ' + f.shaders, 'hidden ' + f.hidden,
      'Model ' + JSON.stringify(f.models), 'env ' + f.envMaps.total + '/' + f.envMaps.destroyed, 'lst ' + JSON.stringify(f.listeners)].join(' | '))
  }
  return row
}

async function setUp(p) {
  await p.evaluate(`(() => {
    const s = window.__tc3d.stores.settings.getState()
    s.updateCesiumSettings({ show3DBuildings: true, timeMode: 'fixed', fixedTimeHour: 13 })
    s.updateWeatherSettings({ showWeatherEffects: false })
    s.updateGraphicsSettings({ insetGraphics: { ...s.graphics.insetGraphics, buildings: true } })
  })()`)
}
const select = (p, icao) => p.evaluate("import('/stores/airportStore.ts').then((m) => { m.useAirportStore.getState().selectAirport('" + icao + "') })")

async function insetFrameId(p, wait = true) {
  const end = Date.now() + (wait ? 60000 : 0)
  do {
    const { frameTree } = await p.page.send('Page.getFrameTree')
    const child = (frameTree.childFrames ?? []).map((c) => c.frame).find((f) => f.url.includes('inset'))
    if (child && p.contextOf(child.id)) return child.id
    await sleep(250)
  } while (Date.now() < end)
  return null
}

async function snapshot(p, file) {
  const stream = createWriteStream(file)
  p.page.on((method, params) => { if (method === 'HeapProfiler.addHeapSnapshotChunk') stream.write(params.chunk) })
  await p.page.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false }, 600000)
  await new Promise((done) => stream.end(done))
}

async function memoryRun(out) {
  const n = Number(arg('set', 50))
  const repeats = Number(arg('repeats', 3))
  const server = await startServer(n)
  const rows = []
  for (let i = 0; i < repeats; i++) {
    const p = await openPage(server.origin, [pageMarks, pageGl])
    await setUp(p)
    rows.push(await probe(p, 'set' + n + ' run ' + (i + 1) + ' no airport', null))
    await select(p, 'KSFO')
    const settled = await settle(p, () => p.mainFrame, 'KSFO')
    rows.push({ ...(await probe(p, 'set' + n + ' run ' + (i + 1) + ' KSFO settled ' + settled, null)), requests: [...p.requests].filter((u) => u.includes('.glb')) })
    writeFileSync(out, JSON.stringify({ exe: p.exe, rows, errors: Object.fromEntries(p.consoleErrors) }, null, 1))
    await p.close()
  }
}

async function switchRun(out) {
  const n = Number(arg('set', 50))
  const mode = arg('inset', 'none')
  const switches = Number(arg('switches', 10))
  const server = await startServer(n)
  const p = await openPage(server.origin, [pageMarks, pageGl])
  const rows = []
  const save = () => writeFileSync(out, JSON.stringify({ exe: p.exe, set: n, mode, rows, errors: Object.fromEntries(p.consoleErrors) }, null, 1))
  await setUp(p)
  const wanted = (icao) => (n > 0 && icao !== NO_SCENERY ? icao : null)
  const arrive = async (label, icao) => {
    const began = Date.now()
    const main = await settle(p, () => p.mainFrame, wanted(icao))
    let inset = null
    let insetOk = null
    if (mode !== 'none') {
      inset = await insetFrameId(p)
      insetOk = inset !== null && (await settle(p, () => inset, wanted(icao)))
    }
    const settledMs = Date.now() - began
    const requests = p.requests.splice(0).filter((u) => u.includes('.glb'))
    rows.push(await probe(p, label + ' settled ' + main + (insetOk === null ? '' : '/' + insetOk), inset))
    Object.assign(rows.at(-1), { settledMs, probeMs: Date.now() - began - settledMs, requests })
    console.log(label + ': settled in ' + settledMs + ' ms, probe ' + rows.at(-1).probeMs + ' ms, glb requests ' + JSON.stringify(requests))
    save()
  }
  await select(p, 'KSFO')
  await settle(p, () => p.mainFrame, wanted('KSFO'))
  if (mode !== 'none') {
    // Insets belong to an airport's saved layout. "kept" gives every airport the same inset, so its window lives through
    // each switch; "replaced" gives each its own, as a user's own insets are, so each switch closes one and opens another.
    await p.evaluate(`(() => {
      const store = window.__tc3d.stores.viewport
      const id = store.getState().addViewport()
      const { viewports, airportViewportConfigs } = store.getState()
      const configs = { ...airportViewportConfigs }
      for (const icao of ['KOAK', 'KSJC']) configs[icao] = { viewports: viewports.map((v) => v.id === id ? { ...v, id: '\${MODE}' === 'kept' ? id : id + '-' + icao } : v), activeViewportId: viewports[0].id }
      store.setState({ airportViewportConfigs: configs })
    })()`.replace('\${MODE}', mode))
  }
  await arrive('0 KSFO', 'KSFO')
  for (let i = 1; i <= switches; i++) {
    // Live allocations by function, from the second visit to KSFO on, when both airports have been seen.
    if (flag('sample') && i === 3) await p.page.send('HeapProfiler.startSampling', { samplingInterval: 8192 })
    const icao = i % 2 ? 'KOAK' : 'KSFO'
    if (flag('stay')) { await sleep(5000); await arrive(i + ' KSFO', 'KSFO'); continue } // the control without a switch
    await select(p, icao)
    await arrive(i + ' ' + icao, icao)
  }
  if (flag('sample')) {
    for (let i = 0; i < 3; i++) await p.page.send('HeapProfiler.collectGarbage')
    const { profile } = await p.page.send('HeapProfiler.getSamplingProfile')
    const lines = []
    const walk = (node, path) => {
      const { functionName, url, lineNumber } = node.callFrame
      const here = [...path, (functionName || '(anonymous)') + ' ' + scrub(url).split('/').slice(-2).join('/') + ':' + (lineNumber + 1)]
      if (node.selfSize > 40000) lines.push([node.selfSize, here.slice(-7).join(' < ')])
      for (const child of node.children) walk(child, here)
    }
    walk(profile.head, [])
    const total = (node) => node.selfSize + node.children.reduce((sum, child) => sum + total(child), 0)
    console.log('sampled live total ' + (total(profile.head) / 1048576).toFixed(2) + ' MB')
    for (const [size, text] of lines.sort((a, b) => b[0] - a[0]).slice(0, 40)) console.log('live ' + (size / 1024).toFixed(0) + ' KB ' + text)
  }
  await select(p, NO_SCENERY)
  await arrive('after ' + NO_SCENERY, NO_SCENERY)
  // What the stale tail of Cesium's draw lists holds: cut each list to its own count, then collect and compare.
  for (const [name, frame] of [['main', p.mainFrame], ['inset', mode === 'none' ? null : await insetFrameId(p, false)]]) {
    if (!frame) continue
    const contextId = p.contextOf(frame)
    const used = async () => { for (let i = 0; i < 2; i++) await p.page.send('HeapProfiler.collectGarbage'); return (await p.page.send('Runtime.getHeapUsage')).usedSize }
    const before = await used()
    const cut = await p.evaluate(`(() => { let n = 0; for (const f of window.__tc3d.viewer.scene._defaultView.frustumCommandsList) f.commands.forEach((list, pass) => { n += list.length - f.indices[pass]; list.length = f.indices[pass] }); return n })()`, { contextId })
    const after = await used()
    const models = await instances(p, contextId, 'window.__C.Model.prototype', READ_MODELS)
    if (Object.keys(models.scenery).some((k) => k.endsWith('destroyed'))) console.log('still held: ' + JSON.stringify(await instances(p, contextId, 'window.__C.Model.prototype', TRACE), null, 1))
    rows.push({ label: 'tail cut ' + name, cut, beforeMb: before / 1048576, afterMb: after / 1048576, models })
    console.log('tail cut ' + name + ': ' + cut + ' commands, heap ' + (before / 1048576).toFixed(2) + ' -> ' + (after / 1048576).toFixed(2) + ' MB, Model ' + JSON.stringify(models))
  }
  if (flag('snapshot')) await snapshot(p, join(WORK, 'heap-' + n + '-' + mode + '.heapsnapshot'))
  console.log(JSON.stringify(Object.fromEntries(p.consoleErrors), null, 1).slice(0, 6000))
  save()
  await p.close()
}

// ---- frame rate at rest -----------------------------------------------------------------------------------------
async function idleRun(out) {
  const server = await startServer(1)
  const rows = []
  for (const variant of (arg('variants', 'gl,plain')).split(',')) {
    const p = await openPage(server.origin, variant.startsWith('gl') ? [pageMarks, pageGl] : [pageMarks])
    await setUp(p)
    if (variant.includes('nobuild')) await p.evaluate("window.__tc3d.stores.settings.getState().updateCesiumSettings({ show3DBuildings: false })")
    await select(p, 'KSFO')
    if (variant.includes('inset')) await p.evaluate("(() => { window.__tc3d.stores.viewport.getState().addViewport() })()")
    await p.evaluate("(() => { window.__frames = 0; window.__raf = 0; window.__tc3d.viewer.scene.postRender.addEventListener(() => { window.__frames++ }); const f = () => { window.__raf++; requestAnimationFrame(f) }; f() })()")
    const sample = async (label) => {
      const read = () => p.evaluate('[window.__frames, window.__raf, performance.now()]')
      const a = await read()
      await sleep(5000)
      const b = await read()
      const heap = await p.page.send('Runtime.getHeapUsage')
      const s = (b[2] - a[2]) / 1000
      const row = { variant, label, fps: Math.round((b[0] - a[0]) / s * 10) / 10, raf: Math.round((b[1] - a[1]) / s * 10) / 10, heapMb: Math.round(heap.usedSize / 1048576) }
      rows.push(row)
      console.log(JSON.stringify(row))
    }
    for (let i = 0; i < Number(arg('samples', 14)); i++) await sample('t' + i * 5)
    await p.page.send('HeapProfiler.collectGarbage')
    for (let i = 0; i < 3; i++) await sample('afterGC' + i)
    await p.close()
    writeFileSync(out, JSON.stringify(rows, null, 1))
  }
}

// ---- who holds a destroyed model ------------------------------------------------------------------------------
/** Reads a heap snapshot's numbers as they stream, since the file is larger than a string can be. */
async function readSnapshot(file) {
  const { createReadStream } = await import('node:fs')
  let head = ''
  let mode = 'head'
  let meta = null
  let at = 0
  let value = 0
  let digits = false
  let nodes, edges
  const tail = []
  for await (const chunk of createReadStream(file, { highWaterMark: 1 << 22 })) {
    let i = 0
    while (i < chunk.length) {
      if (mode === 'head') {
        head += chunk.toString('latin1', i)
        const start = head.indexOf('"nodes":[')
        if (start < 0) { i = chunk.length; continue }
        meta = JSON.parse(head.slice(head.indexOf('{', 1), start).trim().replace(/,$/, ''))
        nodes = new Uint32Array(meta.node_count * meta.meta.node_fields.length)
        edges = new Uint32Array(meta.edge_count * meta.meta.edge_fields.length)
        const consumedBefore = head.length - (chunk.length - i)
        i += start + 9 - consumedBefore
        mode = 'nodes'
        at = 0
      } else if (mode === 'nodes' || mode === 'edges') {
        const into = mode === 'nodes' ? nodes : edges
        for (; i < chunk.length; i++) {
          const c = chunk[i]
          if (c >= 48 && c <= 57) { value = value * 10 + c - 48; digits = true } else {
            if (digits) { into[at++] = value; value = 0; digits = false }
            if (c === 93) { i++; mode = mode === 'nodes' ? 'between' : 'tail'; break }
          }
        }
      } else if (mode === 'between') {
        const start = chunk.indexOf('[', i)
        if (start < 0) { i = chunk.length; continue }
        i = start + 1
        mode = 'edges'
        at = 0
      } else { tail.push(chunk.subarray(i)); i = chunk.length }
    }
  }
  const rest = Buffer.concat(tail)
  const from = rest.lastIndexOf('"strings":[')
  const strings = JSON.parse(rest.subarray(from + 10, rest.lastIndexOf(']') + 1).toString('utf8'))
  return { meta: meta.meta, nodes, edges, strings }
}

/** The shortest way from the roots to each destroyed Model, and everything that refers to it directly; weak edges left out. */
async function retainers(file) {
  const { meta, nodes, edges, strings } = await readSnapshot(file)
  const NF = meta.node_fields.length
  const EF = meta.edge_fields.length
  const n = nodes.length / NF
  const [nName, nEdges, nSelf] = ['name', 'edge_count', 'self_size'].map((f) => meta.node_fields.indexOf(f))
  const edgeTypes = meta.edge_types[0]
  const first = new Uint32Array(n + 1)
  for (let i = 0; i < n; i++) first[i + 1] = first[i] + nodes[i * NF + nEdges]
  const edgeName = (e) => { const type = edgeTypes[edges[e * EF]]; const v = edges[e * EF + 1]; return type === 'element' || type === 'hidden' ? '[' + v + ']' : (type === 'context' ? 'closure:' : type === 'internal' ? 'internal:' : '') + strings[v] }
  const weak = edgeTypes.indexOf('weak')
  const nameOf = (i) => strings[nodes[i * NF + nName]].slice(0, 80)
  const targets = new Set()
  for (let i = 0; i < n; i++) {
    if (!/^Model\d*$/.test(nameOf(i))) continue
    let own = false
    let resource = false
    for (let e = first[i]; e < first[i + 1]; e++) { const k = edgeName(e); if (k === 'isDestroyed') own = true; if (k === '_resource') resource = true }
    if (own && resource) targets.add(i)
  }
  const parent = new Int32Array(n).fill(-1)
  const via = new Uint32Array(n)
  const queue = new Uint32Array(n)
  let tailAt = 1
  parent[0] = 0
  for (let q = 0; q < tailAt; q++) {
    const i = queue[q]
    if (targets.has(i)) continue
    for (let e = first[i]; e < first[i + 1]; e++) {
      if (edges[e * EF] === weak) continue
      const to = edges[e * EF + 2] / NF
      if (parent[to] !== -1) continue
      parent[to] = i
      via[to] = e
      queue[tailAt++] = to
    }
  }
  const pathOf = (i) => { const parts = []; let at = i; for (let k = 0; k < 60 && at !== 0 && parent[at] !== -1; k++) { parts.unshift(edgeName(via[at]) + ' (' + nameOf(at) + ')'); at = parent[at] } return parts.join('\n      ') }
  const direct = new Map([...targets].map((t) => [t, []]))
  for (let i = 0; i < n; i++) for (let e = first[i]; e < first[i + 1]; e++) {
    const to = edges[e * EF + 2] / NF
    if (direct.has(to) && direct.get(to).length < 60) direct.get(to).push([i, e, edges[e * EF] === weak])
  }
  for (const t of targets) {
    console.log('destroyed Model node ' + t + ', reachable ' + (parent[t] !== -1) + '\n  shortest: \n      ' + pathOf(t))
    for (const [i, e, isWeak] of direct.get(t)) console.log('  from ' + nameOf(i) + ' . ' + edgeName(e) + (isWeak ? ' (weak)' : '') + (parent[i] === -1 ? ' (unreachable)' : ''))
    const outside = direct.get(t).filter(([i, , isWeak]) => !isWeak && parent[i] !== -1).slice(0, 12)
    for (const [i] of outside) console.log('  way to ' + nameOf(i) + ':\n      ' + pathOf(i))
  }
  console.log('snapshot: ' + n + ' nodes, ' + targets.size + ' destroyed models, self sizes ' + [...targets].map((t) => nodes[t * NF + nSelf]))
}

/** One inset kept from KSFO to an airport without scenery: what still holds the inset's old models, and whether a new frame lets go. */
async function holdRun(out) {
  const server = await startServer(50)
  const p = await openPage(server.origin, [pageMarks])
  await setUp(p)
  await select(p, 'KSFO')
  await settle(p, () => p.mainFrame, 'KSFO')
  await p.evaluate(`(() => {
    const store = window.__tc3d.stores.viewport
    store.getState().addViewport()
    const { viewports, airportViewportConfigs } = store.getState()
    const layout = { viewports, activeViewportId: viewports[0].id }
    store.setState({ airportViewportConfigs: { ...airportViewportConfigs, KSJC: layout, KOAK: layout } })
  })()`)
  const inset = await insetFrameId(p)
  console.log('inset settled ' + (await settle(p, () => inset, 'KSFO')))
  for (const icao of ['KOAK', 'KSFO'].slice(0, Number(arg('before', 0)))) {
    await select(p, icao)
    console.log(icao + ': ' + (await settle(p, () => p.mainFrame, icao)) + '/' + (await settle(p, () => inset, icao)))
    await p.page.send('HeapProfiler.collectGarbage')
  }
  await select(p, NO_SCENERY)
  console.log('left: main ' + (await settle(p, () => p.mainFrame, null)) + ', inset ' + (await settle(p, () => inset, null)))
  const contextId = p.contextOf(inset)
  await p.evaluate(PROBE, { contextId })
  await p.evaluate(PROBE)
  const cut = "(() => { let n = 0; for (const f of window.__tc3d.viewer.scene._defaultView.frustumCommandsList) f.commands.forEach((list, pass) => { n += list.length - f.indices[pass]; list.length = f.indices[pass] }); return n })()"
  const count = async (label) => console.log(label + ': main ' + JSON.stringify(await instances(p, undefined, 'window.__C.Model.prototype', READ_MODELS)) + ' inset ' + JSON.stringify(await instances(p, contextId, 'window.__C.Model.prototype', READ_MODELS)))
  await count('after the switch')
  console.log('tail cut main ' + (await p.evaluate(cut)) + ', inset ' + (await p.evaluate(cut, { contextId })))
  await count('after the cut')
  const file = join(WORK, 'hold.heapsnapshot')
  await snapshot(p, file)
  await p.evaluate("new Promise((done) => { const scene = window.__tc3d.viewer.scene; let n = 0; const off = scene.postRender.addEventListener(() => { n++; if (n >= 30) { off(); done(n) } else scene.requestRender() }); scene.requestRender() })", { contextId })
  await count('after 30 more inset frames')
  await p.close()
  await retainers(file)
  rmSync(file, { force: true })
  writeFileSync(out, '{}')
}

const verb = process.argv[2]
const out = resolve(HERE, arg('out', verb + '.json'))
let code = 0
try {
  mkdirSync(dirname(out), { recursive: true })
  mkdirSync(WORK, { recursive: true })
  if (!existsSync(join(ROOT, 'node_modules/vite'))) {
    // Only on a builder's fresh copy; on this PC the modules are installed first.
    const install = spawnSync('pnpm install --frozen-lockfile', { cwd: ROOT, shell: true, stdio: 'inherit', windowsHide: true, env: withoutIonToken(process.env) })
    if (install.status !== 0) throw new Error('pnpm install failed with ' + install.status)
  }
  if (verb === 'start') await start(out)
  else if (verb === 'memory') await memoryRun(out)
  else if (verb === 'switch') await switchRun(out)
  else if (verb === 'idle') await idleRun(out)
  else if (verb === 'hold') await holdRun(out)
  else throw new Error('start, memory, switch or idle')
  console.log('done: ' + out)
} catch (error) {
  console.error('stopped: ' + scrub(error.stack ?? String(error)))
  code = 1
} finally {
  cleanup()
}
process.exit(code)
