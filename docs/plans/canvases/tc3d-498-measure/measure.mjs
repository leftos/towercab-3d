// Measures what many insets cost and what taking turns wins back: the branch against main (the tree prepare.mjs names,
// in which every inset always draws), over the number of insets, their frame rate setting and still or panning cameras.
// This copy runs on the Windows gate builder, through gate-with-ion-token.ps1.
// Everything it starts (two local servers, one headless Chromium at a time, counters) it stops by its own process ids.
// Run it with --help for its options.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { cpus, tmpdir } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'

const HELP = `node measure.mjs             the measurement (10 s a cell, two airports, two repeats)
node measure.mjs --rehearse  a short run to prove the script; its figures decide nothing
  --stretch <seconds>      length of a cell (10, a rehearsal 2)
  --repeats <n>            repeats of every cell (2; 1 with --cases or --rehearse)
  --only-repeat <n>        only this repeat
  --airports KSFO,EGLL     airports (KSFO and the busiest other one)
  --insets 0,1,4           numbers of insets
  --cases four,six,step    these cases in place of the grid of airports and insets:
                             four  four insets at KSFO, cameras still, then panning
                             six   six insets at the last airport, cameras still
                             step  two insets at the last airport, then four, then two, in one page load
  --budget <seconds>       ends the run after this long, with the cells it has (540)
  --out <folder>           where the results go
  --build-only             builds both trees and ends`
if (process.argv.includes('--help')) {
  console.log(HELP)
  process.exit(0)
}

const HERE = import.meta.dirname
/** The nearest folder up from this script that holds package.json: the script runs from its tracked place and from a copy. */
function findRoot(folder) {
  if (existsSync(join(folder, 'package.json'))) return folder
  const parent = dirname(folder)
  if (parent === folder) throw new Error('no package.json in any folder above ' + HERE)
  return findRoot(parent)
}
const ROOT = findRoot(HERE)
// Outside .tmp/routed, so the trees and builds stay on the builder.
const WORK = join(ROOT, '.tmp', 'measure-work')
const TREES = {
  main: { dir: join(WORK, 'trees', 'main'), port: 5195 },
  branch: { dir: join(WORK, 'trees', 'branch'), port: 5196 },
}
const DEBUG_PORT = 9395
const BUSY_PERCENT = 15
const QUIET_WAIT_MS = 10000

/** Playwright's newest Chromium on this machine. */
function findBrowser() {
  const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH
  if (!root && existsSync(edge)) return edge
  if (!root) throw new Error('neither PLAYWRIGHT_BROWSERS_PATH nor Edge is here')
  const newest = readdirSync(root).filter((name) => /^chromium-\d+$/.test(name)).sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)))[0]
  const path = join(root, newest ?? 'chromium', 'chrome-win64', 'chrome.exe')
  if (!existsSync(path)) throw new Error('no Chromium at ' + path)
  return path
}
const BROWSER = findBrowser()

/** Error text with every address's query cut off, since a query can hold an access token. */
const scrub = (text) => String(text).replace(/\?[^\s'")]*/g, '?…')
// The desktop app's own WebView2 flags (set_webview2_args in src-tauri/src/lib.rs), so the page draws as it does there.
const APP_FLAGS = [
  '--enable-gpu-rasterization', '--enable-zero-copy', '--ignore-gpu-blocklist', '--enable-webgl2-compute-context',
  '--force_high_performance_gpu', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--use-angle=d3d11',
]
const FEED_URL = 'https://data.vatsim.net/v3/vatsim-data.json'
const FEED_STEP_MS = 15000
const PLACEHOLDER = 'tc3d-dev-api-ion-placeholder'
const RATES = ['match', 30]
const CAMERAS = ['still', 'panning']
const PAN = { degrees: 20, periodMs: 10000 }
const VIEWPORT = { width: 1920, height: 1080 }
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

// ---------------------------------------------------------------------------------------------------------------
// Builds: production builds, with two files changed on their way in: the agent hook and the dev server's route to
// Cesium ion, both dev-only, are compiled in, and the stores the driver needs are put on window.__measure.
// ---------------------------------------------------------------------------------------------------------------
const DEV_ONLY_FILES = ['hooks/useAgentHarness.ts', 'utils/devIonServer.ts']
const DRIVER_EXPORTS = [
  "import { useVatsimStore as measureVatsim } from '@/stores/vatsimStore'",
  "import { useAirportStore as measureAirport } from '@/stores/airportStore'",
  "import { useAircraftTimelineStore as measureTimeline } from '@/stores/aircraftTimelineStore'",
  ';(window as any).__measure = { Cesium, vatsim: measureVatsim, airport: measureAirport, timeline: measureTimeline,',
  '  viewport: useViewportStore, settings: useSettingsStore, weather: useWeatherStore }',
].join('\n')

function measurePlugin() {
  const changed = new Set()
  return {
    name: 'measure-hook',
    enforce: 'pre',
    transform(code, id) {
      const path = id.split('?')[0].replaceAll('\\', '/')
      const file = DEV_ONLY_FILES.find((name) => path.endsWith('/src/renderer/' + name))
      if (file) {
        changed.add(file)
        const open = code.replaceAll('import.meta.env.DEV', 'true')
        return { code: file.startsWith('hooks/') ? open + '\n' + DRIVER_EXPORTS + '\n' : open, map: null }
      }
      if (path.endsWith('/src/renderer/constants/api.ts')) {
        if (!code.includes("'" + FEED_URL + "'")) throw new Error('the VATSIM feed URL is not where it was')
        changed.add('constants/api.ts')
        return { code: code.replaceAll("'" + FEED_URL + "'", "'/measure/feed.json'"), map: null }
      }
      return null
    },
    buildEnd(error) {
      if (!error && changed.size !== 3) throw new Error('measure build changed only: ' + [...changed].join(', '))
    },
  }
}

async function viteOf(tree) {
  const entry = createRequire(join(resolve(tree), 'package.json')).resolve('vite/package.json')
  return import(pathToFileURL(join(dirname(entry), 'dist/node/index.js')).href)
}

async function buildTree(tree, outDir) {
  process.chdir(tree)
  const vite = await viteOf(tree)
  await vite.build({
    configFile: join(resolve(tree), 'vite.config.ts'),
    logLevel: 'warn',
    plugins: [measurePlugin()],
    build: { outDir: resolve(outDir), emptyOutDir: true },
  })
}

/** Commits and content stamps, taken where git is (prepare step) and sent along. */
const REVISIONS = JSON.parse(readFileSync(join(HERE, 'revisions.json'), 'utf8'))

function sourceStamp(name) {
  return createHash('sha256').update(JSON.stringify(REVISIONS[name])).update(measurePlugin.toString()).update(DRIVER_EXPORTS).digest('hex')
}

/**
 * Lays out one tree's own source in the work folder. Both trees are laid out alike, so neither build sees a dist folder.
 * The public folder and src-tauri/resources are the same in both commits and come from the worktree.
 */
function layOutTree(name) {
  const { dir } = TREES[name]
  const own = name === 'main' ? join(HERE, 'main') : ROOT
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  for (const part of ['package.json', 'tsconfig.json', 'tsconfig.web.json', 'tsconfig.node.json', 'vite.config.ts', 'scripts', 'src/renderer']) {
    cpSync(join(own, part), join(dir, part), { recursive: true })
  }
  if (name === 'main') cpSync(join(ROOT, 'src/renderer/public'), join(dir, 'src/renderer/public'), { recursive: true })
  cpSync(join(ROOT, 'src-tauri/resources'), join(dir, 'src-tauri/resources'), { recursive: true })
}

function ensureBuild(name) {
  const tree = TREES[name].dir
  const outDir = join(WORK, 'build', name)
  const stampFile = join(WORK, 'build', name + '.stamp')
  const stamp = sourceStamp(name)
  if (existsSync(stampFile) && existsSync(join(outDir, 'index.html')) && readFileSync(stampFile, 'utf8') === stamp) {
    console.log('build ' + name + ': up to date')
    return outDir
  }
  console.log('build ' + name + ': building ' + tree)
  rmSync(stampFile, { force: true })
  layOutTree(name)
  // With this folder there, vite.config.ts leaves out its copy of Cesium's files, which finds none from here; they are copied below.
  mkdirSync(join(tree, 'dist/cesium-package/Workers'), { recursive: true })
  const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--build', tree, outDir], { cwd: tree, stdio: 'inherit' })
  if (run.status !== 0) throw new Error('the build of ' + name + ' failed (exit ' + run.status + ')')
  for (const part of ['ThirdParty', 'Workers', 'Assets', 'Widgets']) {
    cpSync(join(ROOT, 'node_modules/cesium/Build/Cesium', part), join(outDir, 'cesium-package', part), { recursive: true })
  }
  writeFileSync(stampFile, stamp)
  return outDir
}

// ---------------------------------------------------------------------------------------------------------------
// Traffic: one snapshot of the public feed, kept on disk. Every page load plays it from its start: a new report
// each 15 s, moving aircraft carried on along their heading at their speed.
// ---------------------------------------------------------------------------------------------------------------
async function loadFeed() {
  const file = join(HERE, 'data', 'feed.json')
  if (!existsSync(file)) {
    const reply = await fetch(FEED_URL)
    if (!reply.ok) throw new Error('the VATSIM feed answered ' + reply.status)
    const feed = await reply.json()
    for (const list of [feed.pilots, feed.controllers, feed.atis, feed.prefiles]) {
      for (const person of list ?? []) person.name = ''
    }
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(feed))
  }
  return JSON.parse(readFileSync(file, 'utf8'))
}

function feedAt(feed, epoch, step) {
  const hours = (step * FEED_STEP_MS) / 3600000
  const pilots = feed.pilots.map((pilot) => {
    if (pilot.groundspeed <= 0 || step === 0) return pilot
    const miles = pilot.groundspeed * hours
    const heading = (pilot.heading * Math.PI) / 180
    const latitude = pilot.latitude + (miles * Math.cos(heading)) / 60
    const longitude = pilot.longitude + (miles * Math.sin(heading)) / (60 * Math.cos((pilot.latitude * Math.PI) / 180))
    return { ...pilot, latitude, longitude }
  })
  const stamp = new Date(epoch + step * FEED_STEP_MS - 3000).toISOString()
  return gzipSync(JSON.stringify({ ...feed, general: { ...feed.general, update_timestamp: stamp }, pilots }), { level: 1 })
}

function distanceNm(a, b) {
  const north = (a.latitude - b.latitude) * 60
  const east = (a.longitude - b.longitude) * 60 * Math.cos((b.latitude * Math.PI) / 180)
  return Math.hypot(north, east)
}

function groundTraffic(feed, airport) {
  const field = { latitude: airport.lat, longitude: airport.lon }
  return feed.pilots.filter((pilot) => pilot.groundspeed < 40 && distanceNm(pilot, field) < 2.5)
    .map(({ latitude, longitude }) => ({ latitude, longitude }))
}

function readAirports() {
  return JSON.parse(readFileSync(join(TREES.main.dir, 'src-tauri/resources/airports.json'), 'utf8'))
}

function busiestAirport(feed, airports) {
  const large = Object.values(airports).filter((airport) => airport.iata && airport.icao !== 'KSFO')
  const parked = feed.pilots.filter((pilot) => pilot.groundspeed < 40)
  let best = null
  for (const airport of large) {
    const field = { latitude: airport.lat, longitude: airport.lon }
    let count = 0
    for (const pilot of parked) {
      if (Math.abs(pilot.latitude - airport.lat) < 0.05 && distanceNm(pilot, field) < 2.5) count++
    }
    if (!best || count > best.count) best = { icao: airport.icao, count }
  }
  return best.icao
}

// ---------------------------------------------------------------------------------------------------------------
// Servers: the build's files, the tree's own dev API (scripts/dev/devApi.ts), the recorded feed and METAR. The
// page gets default settings and a placeholder token; the dev API adds the real token on its own side.
// ---------------------------------------------------------------------------------------------------------------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.ktx2': 'image/ktx2', '.csv': 'text/csv', '.xml': 'text/xml', '.webp': 'image/webp',
}

function sendFile(res, root, path) {
  const file = resolve(root, '.' + decodeURIComponent(path === '/' ? '/index.html' : path))
  if (!file.startsWith(resolve(root) + sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' })
  createReadStream(file).pipe(res)
}

/** Answers the page's METAR calls from the first reply each address got, so every run has the same weather. */
function createMetarCache() {
  const file = join(HERE, 'data', 'metar.json')
  const replies = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  return async (url) => {
    if (!replies[url]) {
      if (new URL(url).hostname !== 'aviationweather.gov') return { status: 403, body: '{}' }
      const reply = await fetch(url, { headers: { Accept: 'application/json' } })
      const body = await reply.text()
      if (!reply.ok) return { status: reply.status, body }
      replies[url] = { status: reply.status, body }
      writeFileSync(file, JSON.stringify(replies, null, 1))
    }
    return replies[url]
  }
}

async function startServer(name, outDir, feed, metar) {
  const { dir, port } = TREES[name]
  const vite = await viteOf(dir)
  const api = (await vite.runnerImport(join(resolve(dir), 'scripts/dev/devApi.ts'), { configFile: false, root: resolve(dir), logLevel: 'error' })).module
  const logger = { info() {}, warn: (text) => console.log(name + ' ' + text), error: (text) => console.log(name + ' ' + text) }
  const devApi = api.createDevApiHandler(api.devApiOptionsFromEnv(resolve(dir), logger))
  const play = { epoch: Date.now(), step: -1, body: null }
  const serveFeed = (res) => {
    const step = Math.floor((Date.now() - play.epoch) / FEED_STEP_MS)
    if (step !== play.step) Object.assign(play, { step, body: feedAt(feed, play.epoch, step) })
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip', 'Cache-Control': 'no-store' }).end(play.body)
  }
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1:' + port)
      if (url.pathname === '/measure/feed.json') return serveFeed(res)
      if (url.pathname === '/measure/blank') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html>')
      if (url.pathname === '/api/global-settings' && req.method === 'GET') {
        return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ cesiumIonToken: PLACEHOLDER }))
      }
      if (url.pathname === '/api/proxy') {
        const reply = await metar(url.searchParams.get('url'))
        return res.writeHead(reply.status, { 'Content-Type': 'application/json' }).end(reply.body)
      }
      await devApi(req, res, () => sendFile(res, outDir, url.pathname))
    } catch (error) {
      console.log(name + ' server: ' + scrub(error.message))
      if (!res.headersSent) res.writeHead(500)
      res.end()
    }
  })
  server.on('upgrade', (_req, socket) => socket.destroy())
  await new Promise((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', done))
  return {
    origin: 'http://127.0.0.1:' + port,
    rewind: () => Object.assign(play, { epoch: Date.now(), step: -1 }),
    stop: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The browser, over raw CDP.
// ---------------------------------------------------------------------------------------------------------------
async function connect(url) {
  const socket = new WebSocket(url)
  await new Promise((done, fail) => {
    socket.onopen = done
    socket.onerror = () => fail(new Error('no CDP connection'))
  })
  const waiting = new Map()
  let nextId = 0
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data)
    const call = waiting.get(message.id)
    if (!call) return
    waiting.delete(message.id)
    clearTimeout(call.timer)
    if (message.error) call.fail(new Error(call.method + ': ' + message.error.message))
    else call.done(message.result)
  }
  socket.onclose = () => {
    for (const call of waiting.values()) {
      clearTimeout(call.timer)
      call.fail(new Error(call.method + ': the browser went away'))
    }
    waiting.clear()
  }
  const send = (method, params = {}, timeoutMs = 60000) =>
    new Promise((done, fail) => {
      const id = ++nextId
      const timer = setTimeout(() => {
        waiting.delete(id)
        fail(new Error(method + ': no answer in ' + timeoutMs / 1000 + ' s'))
      }, timeoutMs)
      waiting.set(id, { done, fail, timer, method })
      socket.send(JSON.stringify({ id, method, params }))
    })
  return { send, close: () => socket.close() }
}

function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function openEdge(profile) {
  const flags = [
    '--headless=new', '--remote-debugging-port=' + DEBUG_PORT, '--user-data-dir=' + profile, '--disable-extensions',
    '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-background-networking',
    '--hide-crash-restore-bubble', '--window-size=' + VIEWPORT.width + ',' + VIEWPORT.height, ...APP_FLAGS, 'about:blank',
  ]
  const child = spawn(BROWSER, flags, { stdio: 'ignore', windowsHide: true })
  started.edge = child
  let version = null
  for (let i = 0; i < 300 && !version; i++) {
    await sleep(200)
    version = await fetch('http://127.0.0.1:' + DEBUG_PORT + '/json/version').then((reply) => reply.json()).catch(() => null)
  }
  if (!version) {
    killTree(child)
    started.edge = null
    throw new Error('Edge did not open its debugging port')
  }
  const browser = await connect(version.webSocketDebuggerUrl)
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' })
  const page = await connect('ws://127.0.0.1:' + DEBUG_PORT + '/devtools/page/' + targetId)
  await page.send('Page.enable')
  await page.send('Performance.enable')
  await page.send('Emulation.setDeviceMetricsOverride', { ...VIEWPORT, deviceScaleFactor: 1, mobile: false })
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + collectErrors.toString() + ')()' })
  await page.send('Page.bringToFront')
  const evaluate = async (expression, timeoutMs = 60000) => {
    const reply = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeoutMs)
    if (reply.exceptionDetails) {
      throw new Error('page: ' + scrub(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text).slice(0, 400))
    }
    return reply.result.value
  }
  const close = async () => {
    await browser.send('Browser.close', {}, 10000).catch(() => {})
    for (let i = 0; i < 50 && isAlive(child.pid); i++) await sleep(200)
    killTree(child)
    started.edge = null
  }
  return { browser, page, evaluate, close, version: version.Browser }
}

function killTree(child) {
  if (child?.pid && child.exitCode === null && isAlive(child.pid)) {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
  }
}

/** Runs in every document before its scripts: keeps the first errors, with addresses' queries cut off. */
function collectErrors() {
  const top = window.top
  top.__errors ??= []
  const keep = (text) => {
    const line = String(text).replace(/\?[^\s'")]*/g, '?…').slice(0, 300)
    if (top.__errors.length < 30 && !top.__errors.includes(line)) top.__errors.push(line)
  }
  const original = console.error
  console.error = (...args) => {
    keep(args.map((arg) => (arg instanceof Error ? arg.message : String(arg))).join(' '))
    original.apply(console, args)
  }
  window.addEventListener('error', (event) => keep('uncaught: ' + event.message))
  window.addEventListener('unhandledrejection', (event) => keep('unhandled: ' + (event.reason?.message ?? event.reason)))
}

// ---------------------------------------------------------------------------------------------------------------
// The driver inside the page. Injected as text once the app is up; everything it does is the same in both trees.
// ---------------------------------------------------------------------------------------------------------------
function pageDriver(PAN) {
  const RAD = Math.PI / 180
  const frames = () => [...document.querySelectorAll('iframe[src*="inset.html"]')].map((frame) => frame.contentWindow)
  const windows = () => [window, ...frames()]
  const store = (win) => win.__measure.viewport.getState()
  const viewerOf = (win) => win.__tc3d.viewer
  const completed = new Map()
  const lastDrawn = new Map()
  const drawnBy = new Map()
  const drawn = { all: 0, loading: 0 }
  let bases = []
  let panFrame = 0
  const turnsState = () => window.__insetTurns?.state() ?? null
  const turnsLog = []

  /** Notes each time the insets began or stopped taking turns, from the page's start; looks every 250 ms. */
  function watchTurns() {
    let wasOn = false
    setInterval(() => {
      const state = turnsState()
      if (!state || state.on === wasOn) return
      wasOn = state.on
      turnsLog.push({ atSeconds: performance.now() / 1000, insetsOpen: frames().length, ...state })
    }, 250)
  }

  /** Looks at the turns every 250 ms until stopped: the share of looks that found them on, and the switches between. */
  function sampleTurns() {
    const looks = [turnsState()]
    const timer = setInterval(() => looks.push(turnsState()), 250)
    return () => {
      clearInterval(timer)
      looks.push(turnsState())
      if (looks.some((state) => state === null)) return { turnsOnPercent: null, turnsSwitches: null }
      return {
        turnsOnPercent: (looks.filter((state) => state.on).length / looks.length) * 100,
        turnsSwitches: looks.at(-1).switches - looks[0].switches,
        fullMs: looks.map((state) => state.fullMs).sort((a, b) => a - b)[looks.length >> 1],
        ruleIntervalMs: looks.map((state) => state.mainIntervalMs).sort((a, b) => a - b)[looks.length >> 1],
      }
    }
  }

  function walk(collection, visit) {
    for (let i = 0; i < collection.length; i++) {
      const item = collection.get(i)
      visit(item)
      if (typeof item.get === 'function' && typeof item.length === 'number') walk(item, visit)
    }
  }

  function modelsShown(win) {
    let count = 0
    walk(viewerOf(win).scene.primitives, (item) => {
      if (item instanceof win.__measure.Cesium.Model && item.show) count++
    })
    return count
  }

  /** A view that draws nothing never updates its loading state: it is as loaded as it gets. */
  function isSettled(win) {
    const { scene } = viewerOf(win)
    if (win !== window && performance.now() - (lastDrawn.get(win) ?? 0) > 1500) return true
    if (!scene.globe.tilesLoaded) return false
    let loaded = true
    walk(scene.primitives, (item) => {
      if (item instanceof win.__measure.Cesium.Cesium3DTileset && item.show && !item.tilesLoaded) loaded = false
    })
    return loaded
  }

  function countRequests() {
    for (const win of windows()) {
      if (completed.has(win)) continue
      completed.set(win, 0)
      lastDrawn.set(win, performance.now())
      const { scene } = viewerOf(win)
      scene.postRender.addEventListener(() => {
        lastDrawn.set(win, performance.now())
        drawnBy.set(win, (drawnBy.get(win) ?? 0) + 1)
        drawn.all++
        if (!scene.globe.tilesLoaded) drawn.loading++
      })
      win.__measure.Cesium.RequestScheduler.requestCompletedEvent.addEventListener(() => completed.set(win, completed.get(win) + 1))
    }
  }
  const requestsByView = () => windows().map((win) => completed.get(win) ?? 0)

  /** The bearing and distance of each target from a view's own camera (an inset need not stand where the main view does). */
  function seenFrom(win, targets) {
    const camera = viewerOf(win).camera.positionCartographic
    return targets.map((target, id) => {
      const north = (target.latitude * RAD - camera.latitude) * 6371000
      const east = (target.longitude * RAD - camera.longitude) * 6371000 * Math.cos(camera.latitude)
      return { id, bearing: (Math.atan2(east, north) / RAD + 360) % 360, distance: Math.hypot(north, east) }
    })
  }

  /** Where each view looks: the direction holding the most aircraft on the ground, insets each taking a new group. */
  function aims(targets) {
    const best = (list, fov) => {
      let result = { heading: 0, held: [] }
      for (let heading = 0; heading < 360; heading += 5) {
        const held = list.filter((item) => Math.abs(((item.bearing - heading + 540) % 360) - 180) < fov / 2 - 2)
        if (held.length > result.held.length) result = { heading, held }
      }
      return result
    }
    const pitchTo = (win, held) => {
      const camera = viewerOf(win).camera.positionCartographic
      const ground = viewerOf(win).scene.globe.getHeight(camera) ?? camera.height - 50
      const distances = held.map((item) => item.distance).sort((a, b) => a - b)
      const middle = distances[Math.floor(distances.length / 2)] ?? 800
      return Math.max(-15, Math.min(-1, -Math.atan2(camera.height - ground, middle) / RAD))
    }
    const first = best(seenFrom(window, targets), 60)
    const views = [{ heading: first.heading, pitch: pitchTo(window, first.held), fov: 60, aimedAt: first.held.length }]
    const taken = new Set()
    frames().forEach((win, i) => {
      const seen = seenFrom(win, targets)
      const next = best(seen.filter((item) => !taken.has(item.id)), 40)
      if (next.held.length === 0) {
        // Every aircraft already has a view: look at the largest group again, turned a little aside.
        const group = best(seen, 40)
        Object.assign(next, { heading: (group.heading + (i % 2 ? -8 : 8) * Math.ceil((i + 1) / 2) + 360) % 360, held: group.held })
      }
      views.push({ heading: next.heading, pitch: pitchTo(win, next.held), fov: 40, aimedAt: next.held.length })
      for (const item of next.held) taken.add(item.id)
    })
    return views
  }

  function aim(offset) {
    windows().forEach((win, i) => store(win).setHeading(bases[i].heading + offset))
  }

  function median(sorted, at) {
    return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * at))] : null
  }

  function summarize(times, seconds) {
    const gaps = times.slice(1).map((time, i) => time - times[i]).sort((a, b) => a - b)
    return { frames: times.length, fps: times.length / seconds, medianMs: median(gaps, 0.5), p95Ms: median(gaps, 0.95), p99Ms: median(gaps, 0.99),
      worst1Ms: gaps.length ? gaps.slice(-Math.ceil(gaps.length / 100)).reduce((sum, gap, _i, all) => sum + gap / all.length, 0) : null }
  }

  /** One frame of a view, shrunk: how much of its lower half (the ground) is black, and how much it varies. */
  function groundLook(win) {
    const viewer = viewerOf(win)
    // Main's insets draw only when something changed or a frame was asked for.
    viewer.scene.requestRender()
    viewer.render()
    const canvas = win.document.createElement('canvas')
    Object.assign(canvas, { width: 64, height: 36 })
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(viewer.canvas, 0, 0, 64, 36)
    const { data } = context.getImageData(0, 18, 64, 18)
    const light = []
    for (let i = 0; i < data.length; i += 4) light.push((data[i] + data[i + 1] + data[i + 2]) / 3)
    const mean = light.reduce((sum, value) => sum + value, 0) / light.length
    return {
      black: light.filter((value) => value < 10).length / light.length, mean,
      deviation: Math.sqrt(light.reduce((sum, value) => sum + (value - mean) ** 2, 0) / light.length),
    }
  }

  window.__driver = {
    /** Turns every view a little and back: how many frames each drew of it, and what its ground looks like. */
    async proveDrawing() {
      const views = windows()
      const before = views.map((win) => drawnBy.get(win) ?? 0)
      const start = performance.now()
      while (performance.now() - start < 1000) {
        aim(Math.sin(((performance.now() - start) / 1000) * 2 * Math.PI))
        await new Promise((done) => requestAnimationFrame(done))
      }
      aim(0)
      return { frames: views.map((win, i) => (drawnBy.get(win) ?? 0) - before[i]), ground: views.map(groundLook) }
    },
    groundLooks: () => windows().map(groundLook),
    countRequests,
    watchTurns,
    turnsLog: () => (window.__insetTurns ? turnsLog : null),
    /** Opens or closes insets, the newest first, until there are this many. */
    setInsets(count) {
      const { viewports, addViewport, removeViewport } = store(window)
      const open = viewports.slice(1)
      for (const { id } of open.slice(count)) removeViewport(id)
      for (let i = open.length; i < count; i++) addViewport()
    },
    drawnFrames: () => ({ ...drawn }),
    modelsShown: () => windows().map(modelsShown),
    settled: () => windows().map(isSettled),
    insetsUp: (count) => frames().length === count && frames().every((win) => win.__tc3d && win.__measure),
    aimAll(targets) {
      const state = store(window)
      state.setActiveViewport(state.viewports[0].id)
      bases = aims(targets)
      windows().forEach((win, i) => {
        store(win).setPitch(bases[i].pitch)
        store(win).setFov(bases[i].fov)
      })
      aim(0)
      return bases
    },
    /** Main's insets draw with JulianDate.now() instead of the chosen hour; both trees get the main view's time. */
    holdInsetTime() {
      const time = viewerOf(window).clock.currentTime
      for (const win of frames()) {
        const { JulianDate } = win.__measure.Cesium
        JulianDate.now = (result) => JulianDate.clone(time, result ?? new JulianDate())
      }
    },
    setRate(rate) {
      const { updateGraphicsSettings, graphics } = window.__measure.settings.getState()
      updateGraphicsSettings({ insetGraphics: { ...graphics.insetGraphics, maxFramerate: rate } })
    },
    ratesApplied: (rate) => windows().every((win) => win.__measure.settings.getState().graphics.insetGraphics.maxFramerate === rate),
    startPan() {
      const start = performance.now()
      const step = () => {
        aim(PAN.degrees * Math.sin(((performance.now() - start) / PAN.periodMs) * 2 * Math.PI))
        panFrame = requestAnimationFrame(step)
      }
      panFrame = requestAnimationFrame(step)
    },
    stopPan() {
      cancelAnimationFrame(panFrame)
      aim(0)
    },
    async record(ms) {
      const views = windows()
      const times = views.map(() => [])
      const removers = views.map((win, i) => viewerOf(win).scene.postRender.addEventListener(() => times[i].push(performance.now())))
      const headings = views.map((win) => [viewerOf(win).camera.heading])
      let ticks = 0
      let running = true
      const tick = () => {
        ticks++
        views.forEach((win, i) => headings[i].push(viewerOf(win).camera.heading))
        if (running) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
      const requestsBefore = requestsByView()
      const drawnBefore = { ...drawn }
      const fetched = {}
      const observers = views.map((win) => {
        const observer = new win.PerformanceObserver((list) => {
          for (const { name } of list.getEntries()) {
            const { host, pathname } = new URL(name)
            const place = host + pathname.split('/').slice(0, 3).join('/')
            fetched[place] = (fetched[place] ?? 0) + 1
          }
        })
        observer.observe({ type: 'resource' })
        return observer
      })
      const stopTurns = sampleTurns()
      const start = performance.now()
      await new Promise((done) => setTimeout(done, ms))
      const seconds = (performance.now() - start) / 1000
      const turns = stopTurns()
      const edgeMs = Math.min(2000, ms / 2)
      const drewAtStart = times.map((list) => list.filter((time) => time < start + edgeMs).length)
      const drewAtEnd = times.map((list) => list.filter((time) => time > start + ms - edgeMs).length)
      running = false
      for (const remove of removers) remove()
      for (const observer of observers) observer.disconnect()
      return {
        seconds,
        views: times.map((list) => summarize(list, seconds)),
        drewAtStart,
        drewAtEnd,
        turned: headings.map((list) => new Set(list.map((value) => value.toFixed(4))).size > 1),
        rafPerSecond: ticks / seconds,
        requests: requestsByView().map((count, i) => count - requestsBefore[i]),
        fetched,
        loadingPercent: ((drawn.loading - drawnBefore.loading) / Math.max(1, drawn.all - drawnBefore.all)) * 100,
        models: views.map(modelsShown),
        visible: document.visibilityState,
        ...turns,
      }
    },
    renderer() {
      const gl = viewerOf(window).scene.context._gl
      const info = gl.getExtension('WEBGL_debug_renderer_info')
      return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'
    },
    sizes: () => windows().map((win) => viewerOf(win).canvas.width + 'x' + viewerOf(win).canvas.height),
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Graphics counters: Windows' per-process engine use for this Edge, and nvidia-smi for the whole card.
// ---------------------------------------------------------------------------------------------------------------
function sampler(command, args, parse) {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
  const samples = []
  let rest = ''
  child.on('error', (error) => console.log(command + ' gives no figures: ' + error.message))
  child.stdout.on('data', (chunk) => {
    const lines = (rest + chunk).split(/\r?\n/)
    rest = lines.pop()
    for (const line of lines) {
      const value = parse(line)
      if (value) samples.push({ at: Date.now(), ...value })
    }
  })
  started.samplers.add(child)
  return {
    mean(key, from, to) {
      const held = samples.filter((sample) => sample.at >= from && sample.at <= to && Number.isFinite(sample[key]))
      return held.length ? held.reduce((sum, sample) => sum + sample[key], 0) / held.length : null
    },
    /** Resolves once figures arrive, or after ten seconds without any. */
    async begun() {
      for (let i = 0; i < 50 && samples.length === 0; i++) await sleep(200)
    },
    stop() {
      child.kill()
      started.samplers.delete(child)
    },
  }
}

function engineSampler(gpuPid) {
  let columns = null
  return sampler('typeperf', ['\\GPU Engine(pid_' + gpuPid + '_*)\\Utilization Percentage', '-si', '1'], (line) => {
    if (!line.startsWith('"')) return null
    const cells = line.slice(1, -1).split('","')
    if (!columns) {
      columns = cells.map((cell) => /engtype_3D/i.test(cell))
      return null
    }
    return { engine3d: cells.reduce((sum, cell, i) => (columns[i] && Number.isFinite(parseFloat(cell)) ? sum + parseFloat(cell) : sum), 0) }
  })
}

function cardSampler() {
  return sampler('nvidia-smi', ['--query-gpu=utilization.gpu,clocks.sm,power.draw', '--format=csv,noheader,nounits', '-lms', '500'], (line) => {
    const [use, clock, watts] = line.split(',').map(Number)
    return Number.isFinite(use) ? { use, clock, watts } : null
  })
}

async function processTimes(browser) {
  const { processInfo } = await browser.send('SystemInfo.getProcessInfo')
  const gpu = processInfo.find((info) => info.type === 'GPU')
  return { gpuPid: gpu?.id, gpu: gpu?.cpuTime ?? NaN, all: processInfo.reduce((sum, info) => sum + info.cpuTime, 0) }
}

function machineBusy() {
  let busy = 0
  let total = 0
  for (const { times } of cpus()) {
    const sum = times.user + times.nice + times.sys + times.idle + times.irq
    total += sum
    busy += sum - times.idle
  }
  return { busy: busy / 1000, total: total / 1000 }
}

/** Processor seconds so far: the whole machine's, and this script's own (its browser and itself). */
async function loadPoint(edge) {
  const own = process.cpuUsage()
  return { machine: machineBusy(), own: (await processTimes(edge.browser)).all + (own.user + own.system) / 1e6 }
}

function foreignPercent(before, after) {
  const foreign = after.machine.busy - before.machine.busy - (after.own - before.own)
  return Math.max(0, (foreign / (after.machine.total - before.machine.total)) * 100)
}

/** Waits up to QUIET_WAIT_MS for the rest of the machine to use no more than BUSY_PERCENT of the processor. */
async function waitForQuiet(edge) {
  const begun = Date.now()
  for (;;) {
    const before = await loadPoint(edge)
    await sleep(3000)
    const load = foreignPercent(before, await loadPoint(edge))
    const waitedMs = Date.now() - begun
    if (load <= BUSY_PERCENT || waitedMs >= QUIET_WAIT_MS) return { foreignBefore: load, waitedSeconds: waitedMs / 1000 }
  }
}

async function snapshotCounters(edge) {
  const { metrics } = await edge.page.send('Performance.getMetrics')
  const metric = Object.fromEntries(metrics.map(({ name, value }) => [name, value]))
  return { at: Date.now(), metric, process: await processTimes(edge.browser), load: await loadPoint(edge) }
}

function counterDeltas(before, after) {
  const page = after.metric.Timestamp - before.metric.Timestamp
  const perSecond = (name) => ((after.metric[name] - before.metric[name]) / page) * 1000
  const wall = (after.at - before.at) / 1000
  return {
    pageBusyMs: perSecond('TaskDuration'),
    pageCpuMs: perSecond('ThreadTime'),
    pageScriptMs: perSecond('ScriptDuration'),
    gpuProcessCpuMs: ((after.process.gpu - before.process.gpu) / wall) * 1000,
    otherCpuPercent: foreignPercent(before.load, after.load),
  }
}

// ---------------------------------------------------------------------------------------------------------------
// One page load and the cells measured in it.
// ---------------------------------------------------------------------------------------------------------------
async function waitFor(what, check, timeoutMs, everyMs = 250) {
  const end = Date.now() + timeoutMs
  let last
  while (Date.now() < end) {
    last = await check()
    if (last === true) return
    await sleep(everyMs)
  }
  throw new Error('waited ' + timeoutMs / 1000 + ' s for ' + what + ', last seen ' + JSON.stringify(last))
}

/**
 * Every view's map and building tiles loaded for two seconds. Requests are no part of it: with many aircraft on the
 * ground the app goes on asking for other things all the time.
 */
async function settle(edge) {
  const checks = []
  await waitFor('tiles to settle', async () => {
    const settled = await edge.evaluate('__driver.settled()')
    checks.push({ at: Date.now(), settled: settled.every(Boolean) })
    // At least four checks, however far apart a busy page answers them.
    const recent = checks.slice(-Math.max(4, checks.filter((check) => check.at >= Date.now() - 2000).length))
    const spans = checks.length >= 4 && checks[0].at < Date.now() - 2000
    return spans && recent.filter((check) => check.settled).length >= recent.length * 0.8 ? true : settled
  }, 90000)
}

/**
 * Pans until map loading has reached its steady state: in a whole sweep almost no frame is drawn with tiles missing,
 * or as many as in the sweep before it (a view whose cache is smaller than the sweep loads the same tiles again each
 * time). After eight sweeps it goes on regardless; each cell records its own share, which shows whether it mattered.
 */
async function sweepUntilSteady(edge) {
  const shares = []
  for (let sweep = 0; sweep < 8; sweep++) {
    const before = await edge.evaluate('__driver.drawnFrames()')
    await sleep(PAN.periodMs)
    const after = await edge.evaluate('__driver.drawnFrames()')
    shares.push(Math.round(((after.loading - before.loading) / Math.max(1, after.all - before.all)) * 100))
    const last = shares.at(-1)
    if (last <= 5 || (shares.length > 1 && Math.abs(last - shares.at(-2)) <= 5)) return shares
  }
  console.log('tiles were still loading after eight sweeps')
  return shares
}

async function loadPage(edge, server, job) {
  await edge.page.send('Page.navigate', { url: server.origin + '/measure/blank' })
  await waitFor('the blank page', () => edge.evaluate("location.pathname === '/measure/blank' && document.readyState === 'complete'"), 20000)
  await edge.evaluate('localStorage.clear()')
  server.rewind()
  await edge.page.send('Page.navigate', { url: server.origin + '/' })
  await waitFor('the app', () => edge.evaluate('Boolean(window.__tc3d && window.__measure && __measure.airport.getState().airports.size > 0)'), 60000)
  await edge.evaluate('(' + pageDriver.toString() + ')(' + JSON.stringify(PAN) + ')')
  await edge.evaluate(
    "__measure.settings.getState().updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour: 13 });" +
    '__measure.settings.getState().updateUISettings({ keyboardCheatsheetDismissed: true });' +
    '__measure.airport.getState().selectAirport(' + JSON.stringify(job.airport) + ');' +
    '__measure.vatsim.getState().startPolling(); true',
  )
  const { lat, lon } = job.field
  await waitFor('the camera at ' + job.airport, () => edge.evaluate(
    '(() => { const at = __tc3d.viewer.camera.positionCartographic, deg = 180 / Math.PI;' +
    'return Math.abs(at.latitude * deg - ' + lat + ') < 0.1 && Math.abs(at.longitude * deg - ' + lon + ') < 0.15 })()'), 60000)
  await edge.evaluate('__driver.watchTurns(); true')
  await openInsets(edge, job.insets)
}

async function openInsets(edge, count) {
  await edge.evaluate('__driver.setInsets(' + count + '); true')
  await waitFor('the insets', () => edge.evaluate('__driver.insetsUp(' + count + ')'), 90000)
}

/** Changes the number of insets of a page that is up, and aims and settles its views as at the start. */
async function changeInsets(edge, job, count) {
  await openInsets(edge, count)
  await edge.evaluate('__driver.countRequests(); __driver.holdInsetTime(); true')
  await settle(edge)
  await edge.evaluate('__driver.aimAll(' + JSON.stringify(job.targets) + '); true')
  await waitForAircraft(edge)
}

async function waitForAircraft(edge) {
  await waitFor('aircraft in every view', async () => {
    const shown = await edge.evaluate('__driver.modelsShown()')
    return shown.every((count) => count > 0) ? true : shown
  }, 60000)
}

async function preparePage(edge, server, job) {
  await loadPage(edge, server, job)
  await edge.evaluate('__driver.countRequests(); __driver.holdInsetTime(); true')
  const renderer = await edge.evaluate('__driver.renderer()')
  if (/swiftshader|basic render|llvmpipe/i.test(renderer)) throw new Error('drawn in software: ' + renderer)
  await settle(edge)
  const views = await edge.evaluate('__driver.aimAll(' + JSON.stringify(job.targets) + ')')
  await waitFor('aircraft in the main view', async () => (await edge.evaluate('__driver.modelsShown()'))[0] > 0 || 'none', 90000)
  await edge.evaluate('__driver.startPan(); true')
  const sweeps = await sweepUntilSteady(edge)
  await edge.evaluate('__driver.stopPan(); true')
  await waitForAircraft(edge)
  return { renderer, views, sweeps, sizes: await edge.evaluate('__driver.sizes()') }
}

const isEmptyGround = (look) => look.black > 0.6 || look.deviation < 2

/** Waits until every view shows its ground, which an inset just made does not yet; past the limit the cell's own check judges. */
async function waitForGround(edge) {
  const end = Date.now() + 60000
  while (Date.now() < end) {
    if (!(await edge.evaluate('__driver.groundLooks()')).some(isEmptyGround)) return
    await sleep(250)
  }
  console.log('a globe was still black or empty after 60 s')
}

function checkCell(cell) {
  const [mainView, ...insets] = cell.views
  if (cell.visible !== 'visible') throw new Error('the page was hidden')
  if (mainView.frames === 0) throw new Error('the main view drew nothing')
  if (cell.views.length !== cell.insets + 1) throw new Error('found ' + (cell.views.length - 1) + ' insets')
  if (insets.some((view) => view.frames === 0)) throw new Error('an inset drew nothing')
  if ([...cell.drewAtStart, ...cell.drewAtEnd].some((count) => count === 0)) throw new Error('a view stopped drawing during the cell')
  for (const [when, proof] of Object.entries(cell.proof)) {
    if (proof.frames.some((count) => count === 0)) throw new Error('a view did not draw when turned, ' + when + ' the cell: ' + proof.frames.join(' '))
    if (proof.ground.some(isEmptyGround)) {
      throw new Error('a black or empty globe, ' + when + ' the cell: ' + JSON.stringify(proof.ground))
    }
  }
  if (cell.turned.some((turned) => turned !== (cell.cameras === 'panning'))) throw new Error('the cameras did not follow the script')
}

async function measureCell(edge, samplers, job, setting, options) {
  const insets = setting.insets ?? job.insets
  if (setting.insets !== undefined && !(await edge.evaluate('__driver.insetsUp(' + insets + ')'))) await changeInsets(edge, job, insets)
  if (insets > 0) {
    await edge.evaluate('__driver.setRate(' + JSON.stringify(setting.rate) + '); true')
    await waitFor('the insets frame rate setting', () => edge.evaluate('__driver.ratesApplied(' + JSON.stringify(setting.rate) + ')'), 15000)
  }
  await waitForGround(edge)
  const provenBefore = await edge.evaluate('__driver.proveDrawing()')
  if (setting.cameras === 'panning') {
    await edge.evaluate('__driver.startPan(); true')
    await sweepUntilSteady(edge)
  } else {
    await settle(edge)
  }
  const quiet = await waitForQuiet(edge)
  const ms = options.stretch * 1000
  const before = await snapshotCounters(edge)
  const recorded = await edge.evaluate('__driver.record(' + ms + ')', ms + 60000)
  const after = await snapshotCounters(edge)
  if (setting.cameras === 'panning') await edge.evaluate('__driver.stopPan(); true')
  const proof = { before: provenBefore, after: await edge.evaluate('__driver.proveDrawing()') }
  const cell = {
    tree: job.tree, airport: job.airport, insets, stage: setting.stage ?? null, rate: setting.rate, cameras: setting.cameras, repeat: job.repeat,
    at: new Date(before.at).toISOString(), ...recorded, ...counterDeltas(before, after), ...quiet, proof,
    engine3dPercent: samplers.engine.mean('engine3d', before.at + 1000, after.at + 1000),
    cardPercent: samplers.card.mean('use', before.at + 500, after.at),
    cardMhz: samplers.card.mean('clock', before.at, after.at),
    cardWatts: samplers.card.mean('watts', before.at + 500, after.at),
  }
  cell.busy = cell.foreignBefore > BUSY_PERCENT || cell.otherCpuPercent > BUSY_PERCENT
  checkCell(cell)
  return cell
}

async function runLoad(server, job, options, profile, report) {
  const pending = [...job.settings]
  const opened = Date.now()
  console.log('load: ' + Object.values(describe(job)).join(' '))
  const edge = await openEdge(profile)
  const samplers = {}
  try {
    const page = await preparePage(edge, server, job)
    samplers.engine = engineSampler((await processTimes(edge.browser)).gpuPid)
    samplers.card = cardSampler()
    await Promise.all([samplers.engine.begun(), samplers.card.begun()])
    const readySeconds = (Date.now() - opened) / 1000
    report.loads.push({ ...describe(job), browser: edge.version, readySeconds, ...page })
    console.log('ready after ' + round(readySeconds) + ' s, frames with tiles loading per sweep ' + page.sweeps.join('% ') + '%')
    while (pending.length > 0) {
      const cell = await measureCell(edge, samplers, job, pending[0], options)
      pending.shift()
      report.cells.push(cell)
      console.log(cellLine(cell))
    }
    const turnsLog = await edge.evaluate('__driver.turnsLog()')
    report.loads.at(-1).turnsLog = turnsLog
    console.log('turns: ' + turnsText(turnsLog))
    const { data } = await edge.page.send('Page.captureScreenshot', { format: 'jpeg', quality: 70 })
    const name = [job.airport, ...(job.name ? [job.name] : []), job.insets + 'insets', job.tree, 'r' + job.repeat].join('-') + '.jpg'
    writeFileSync(join(options.out, name), Buffer.from(data, 'base64'))
  } catch (error) {
    error.pending = pending
    throw error
  } finally {
    const errors = await edge.evaluate('window.__errors ?? []', 5000).catch(() => [])
    if (errors.length > 0) report.pageErrors.push({ ...describe(job), errors })
    samplers.engine?.stop()
    samplers.card?.stop()
    await edge.close()
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The plan of the run and its report.
// ---------------------------------------------------------------------------------------------------------------
function describe({ tree, airport, insets, repeat, name }) {
  return { tree, airport, insets, repeat, ...(name ? { case: name } : {}) }
}

const STILL = { rate: 'match', cameras: 'still' }
/** The cases of --cases: the insets a page opens with, and its cells in order. */
const CASES = {
  four: { place: () => 'KSFO', insets: 4, settings: [STILL, { rate: 'match', cameras: 'panning' }] },
  six: { place: (airports) => airports.at(-1), insets: 6, settings: [STILL] },
  step: {
    place: (airports) => airports.at(-1), insets: 2,
    settings: [{ ...STILL, insets: 2, stage: 'before' }, { ...STILL, insets: 4, stage: 'loaded' }, { ...STILL, insets: 2, stage: 'after' }],
  },
}

/** The cells of one number of insets, in the order they are measured: Match and still for all, two more for four. */
function settingsFor(insets, repeat) {
  const settings = [{ rate: insets === 0 ? null : 'match', cameras: 'still' }]
  if (insets === 4) settings.push({ rate: 30, cameras: 'still' }, { rate: 'match', cameras: 'panning' })
  return repeat % 2 === 0 ? settings.reverse() : settings
}

/** One page load a tree and number of insets, with its rates and cameras inside: main and the branch follow each other, and swap places every second repeat. */
function planJobs(options, feed, airports) {
  const jobs = []
  const repeats = options.onlyRepeat ? [options.onlyRepeat] : Array.from({ length: options.repeats }, (_, i) => i + 1)
  if (options.cases) return repeats.flatMap((repeat) => options.cases.flatMap((name) => planCase(name, repeat, options, feed, airports)))
  for (const repeat of repeats) {
    for (const airport of options.airports) {
      const field = airports[airport]
      const targets = groundTraffic(feed, field)
      for (const insets of options.insets) {
        const trees = repeat % 2 === 1 ? ['main', 'branch'] : ['branch', 'main']
        for (const tree of trees) jobs.push({ tree, airport, field, targets, insets, repeat, settings: settingsFor(insets, repeat) })
      }
    }
  }
  return jobs
}

/** One case, a page load in each tree. */
function planCase(name, repeat, options, feed, airports) {
  const { place, insets, settings } = CASES[name]
  const airport = place(options.airports)
  const field = airports[airport]
  const targets = groundTraffic(feed, field)
  const trees = repeat % 2 === 1 ? ['main', 'branch'] : ['branch', 'main']
  return trees.map((tree) => ({ tree, airport, field, targets, insets, repeat, name, settings: [...settings] }))
}

/** When the insets of one page load began and stopped taking turns. */
function turnsText(turnsLog) {
  if (!turnsLog) return '-'
  if (turnsLog.length === 0) return 'never on'
  return turnsLog.map(({ on, atSeconds, insetsOpen }) => (on ? 'on' : 'off') + ' at ' + round(atSeconds, 1) + ' s (' + insetsOpen + ' insets open)').join(', ')
}

const round = (value, digits = 0) => (value === null || !Number.isFinite(value) ? '-' : value.toFixed(digits))
const meanOf = (list) => list.reduce((sum, value) => sum + value, 0) / list.length

function cellLine(cell) {
  const insets = cell.views.slice(1)
  return [
    cell.airport, cell.tree.padEnd(6), insetsText(cell) + ' insets', String(cell.rate ?? '-').padEnd(5), cell.cameras.padEnd(7), 'r' + cell.repeat,
    'main view ' + round(cell.views[0].fps, 1) + ' fps (' + round(cell.views[0].medianMs, 1) + '/' + round(cell.views[0].p95Ms, 1) + '/' + round(cell.views[0].p99Ms, 1) + ' ms)',
    'insets ' + (insets.length ? insets.map((view) => round(view.fps, 1)).join(' ') : '-'),
    'page ' + round(cell.pageBusyMs) + ' busy, ' + round(cell.pageCpuMs) + ' cpu ms/s', 'gpu process ' + round(cell.gpuProcessCpuMs) + ' ms/s',
    '3D ' + round(cell.engine3dPercent) + '%', 'foreign load ' + round(cell.foreignBefore) + '% before, ' + round(cell.otherCpuPercent) + '% during' + (cell.busy ? ' BUSY' : ''), 'frames with tiles loading ' + round(cell.loadingPercent) + '%', 'requests ' + cell.requests.join(' '), 'aircraft ' + cell.models.join(' '),
    'turns on ' + round(cell.turnsOnPercent) + '%, switches ' + round(cell.turnsSwitches) + ', full ' + round(cell.fullMs ?? null, 1) + ' ms, interval ' + round(cell.ruleIntervalMs ?? null, 1) + ' ms',
  ].join(' | ')
}

const insetsText = ({ insets, stage }) => insets + (stage ? ' (' + stage + ')' : '')
const groupKey = (cell) => [cell.airport, insetsText(cell), cell.rate ?? '-', cell.cameras, cell.tree].join('|')

/** The table rows of a run of cases, each case's two trees below each other. */
function plannedRows(jobs) {
  const rows = jobs.flatMap((job) => job.settings.flatMap((setting) =>
    ['main', 'branch'].map((tree) => groupKey({ airport: job.airport, insets: job.insets, ...setting, tree }))))
  return [...new Set(rows)]
}

/** The frames a second of the main view and then of each inset, each the mean of the repeats. */
function fpsOfEachView(cells) {
  return cells[0].views.map((_view, i) => round(meanOf(cells.map((cell) => cell.views[i].fps)), 1)).join(' ')
}

const COLUMNS = [
  ['Main view fps', 1, (cell) => cell.views[0].fps],
  ['median ms', 1, (cell) => cell.views[0].medianMs],
  ['p95 ms', 1, (cell) => cell.views[0].p95Ms],
  ['p99 ms', 1, (cell) => cell.views[0].p99Ms],
  ['Fps per inset', 1, (cell) => (cell.insets ? meanOf(cell.views.slice(1).map((view) => view.fps)) : null)],
  ['Slowest inset fps', 1, (cell) => (cell.insets ? Math.min(...cell.views.slice(1).map((view) => view.fps)) : null)],
  ['Inset median ms', 1, (cell) => insetWorst(cell, 'medianMs')],
  ['Inset p95 ms', 1, (cell) => insetWorst(cell, 'p95Ms')],
  ['Aircraft in main view', 0, (cell) => cell.models[0]],
  ['Aircraft per inset', 1, (cell) => (cell.insets ? meanOf(cell.models.slice(1)) : null)],
  ['Page thread busy ms/s', 0, (cell) => cell.pageBusyMs],
  ['Page thread CPU ms/s', 0, (cell) => cell.pageCpuMs],
  ['Graphics process CPU ms/s', 0, (cell) => cell.gpuProcessCpuMs],
  ['Graphics card 3D %', 0, (cell) => cell.engine3dPercent],
  ['Frames with tiles loading %', 0, (cell) => cell.loadingPercent],
  ['Card MHz', 0, (cell) => cell.cardMhz],
  ['Foreign load %', 0, (cell) => cell.otherCpuPercent],
  ['Turns on %', 0, (cell) => cell.turnsOnPercent],
  ['Switches', 0, (cell) => cell.turnsSwitches],
]

function insetWorst(cell, key) {
  const values = cell.views.slice(1).map((view) => view[key]).filter((value) => value !== null)
  return values.length ? Math.max(...values) : null
}

function spread(cells, read, digits) {
  const values = cells.map(read).filter((value) => value !== null && Number.isFinite(value))
  if (values.length === 0) return '-'
  const low = round(Math.min(...values), digits)
  const high = round(Math.max(...values), digits)
  return round(meanOf(values), digits) + (low === high ? '' : ' (' + low + ' to ' + high + ')')
}

function markdownTable(report) {
  const groups = Map.groupBy(report.cells, groupKey)
  const order = report.plannedRows?.map((row) => row.split('|')) ?? report.options.airports.flatMap((airport) => report.options.insets.flatMap((insets) => (insets ? RATES : ['-']).flatMap((rate) =>
    CAMERAS.flatMap((cameras) => ['main', 'branch'].map((tree) => [airport, insets, rate, cameras, tree])))))
  const lines = [
    report.rehearsal ? '**Rehearsal: these figures decide nothing (the machine was shared and each cell was short).**' : 'Measured run.',
    '',
    'Each figure is the mean of the repeats, with the lowest and highest in brackets.',
    '',
    '| Airport | Insets | Inset rate | Cameras | Tree | Repeats | ' + COLUMNS.map(([title]) => title).join(' | ') + ' | Fps of each view |',
    '|---|---|---|---|---|---|' + COLUMNS.map(() => '---|').join('') + '---|',
  ]
  for (const key of order) {
    const cells = groups.get(key.join('|')) ?? []
    const figures = COLUMNS.map(([, digits, read]) => (cells.length ? spread(cells, read, digits) : 'not measured'))
    lines.push('| ' + [...key, cells.length, ...figures, cells.length ? fpsOfEachView(cells) : 'not measured'].join(' | ') + ' |')
  }
  if (report.startedAgain.length > 0) lines.push('')
  for (const { tree, airport, repeat, case: name, dropped, error } of report.startedAgain) {
    lines.push('Repeated: case ' + name + ' at ' + airport + ', tree ' + tree + ', repeat ' + repeat + ', was started again on a new page from its first stage; '
      + dropped + ' cells of the failed attempt were dropped (' + error + ').', '')
  }
  return lines.join('\n').trimEnd() + '\n'
}

function readOptions(argv) {
  const value = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null)
  const rehearsal = argv.includes('--rehearse')
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '')
  const cases = value('--cases')?.split(',') ?? null
  const unknown = cases?.filter((name) => !Object.hasOwn(CASES, name)) ?? []
  if (unknown.length > 0) throw new Error('no such case: ' + unknown.join(', ') + ' (there are ' + Object.keys(CASES).join(', ') + ')')
  return {
    rehearsal,
    stretch: Number(value('--stretch') ?? (rehearsal ? 2 : 10)),
    repeats: Number(value('--repeats') ?? (rehearsal || cases ? 1 : 2)),
    cases,
    onlyRepeat: value('--only-repeat') ? Number(value('--only-repeat')) : null,
    airports: value('--airports')?.split(',') ?? null,
    budgetSeconds: Number(value('--budget') ?? 540),
    insets: (value('--insets') ?? '0,1,4').split(',').map(Number),
    out: resolve(value('--out') ?? join(HERE, 'results', (rehearsal ? 'rehearsal-' : 'run-') + stamp)),
  }
}

function save(report, out) {
  writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 1))
  writeFileSync(join(out, 'table.md'), markdownTable(report))
}

async function refuseUsedPorts() {
  for (const port of [DEBUG_PORT, TREES.main.port, TREES.branch.port]) {
    const used = await fetch('http://127.0.0.1:' + port + '/').then(() => true, () => false)
    if (used) throw new Error('port ' + port + ' is in use by another program')
  }
}

const started = { edge: null, samplers: new Set(), servers: [], profile: null }

function stopEverything() {
  killTree(started.edge)
  for (const child of started.samplers) child.kill()
  for (const server of started.servers) server.stop()
  if (started.profile) {
    try {
      rmSync(started.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
    } catch (error) {
      console.log('left behind: ' + started.profile + ' (' + error.code + ')')
    }
  }
}

/**
 * Runs a page load, and once more on a new page when a cell fails: with the cells still to do, or, for a case in stages,
 * from its first cell, since a late stage means nothing on a page that never went through the earlier ones.
 */
async function runJob(server, job, options, report) {
  const cellsBefore = report.cells.length
  try {
    await runLoad(server, job, options, started.profile, report)
  } catch (error) {
    console.log('again: ' + JSON.stringify(describe(job)) + ': ' + scrub(error.message))
    let settings = error.pending ?? job.settings
    if (job.settings.some((setting) => setting.stage)) {
      settings = job.settings
      const dropped = report.cells.splice(cellsBefore).length
      report.startedAgain.push({ ...describe(job), dropped, error: scrub(error.message) })
      console.log('from its first stage, cells dropped: ' + dropped)
    }
    await runLoad(server, { ...job, settings }, options, started.profile, report).catch((second) => {
      report.failed.push({ ...describe(job), cells: second.pending ?? settings, error: scrub(second.message), firstError: scrub(error.message) })
      console.log('NOT MEASURED: ' + JSON.stringify(report.failed.at(-1)))
    })
  }
}

async function main() {
  const options = readOptions(process.argv.slice(2))
  await refuseUsedPorts()
  const begun = Date.now()
  const outDirs = { main: ensureBuild('main'), branch: ensureBuild('branch') }
  const buildSeconds = (Date.now() - begun) / 1000
  if (process.argv.includes('--build-only')) return 0
  const feed = await loadFeed()
  const airports = readAirports()
  options.airports ??= options.rehearsal ? ['KSFO'] : ['KSFO', busiestAirport(feed, airports)]
  const metar = createMetarCache()
  const servers = {}
  for (const name of Object.keys(TREES)) {
    servers[name] = await startServer(name, outDirs[name], feed, metar)
    started.servers.push(servers[name])
  }
  started.profile = mkdtempSync(join(tmpdir(), 'tc3d-measure-'))
  mkdirSync(options.out, { recursive: true })
  const jobs = planJobs(options, feed, airports)
  const report = {
    rehearsal: options.rehearsal, options, begun: new Date(begun).toISOString(), feedPilots: feed.pilots.length,
    groundTraffic: Object.fromEntries(jobs.map((job) => [job.airport, job.targets.length])),
    trees: Object.fromEntries(Object.entries(TREES).map(([name, { dir }]) => [name, { dir, ...REVISIONS[name] }])),
    machine: { cpu: cpus()[0].model, threads: cpus().length },
    plannedRows: options.cases ? plannedRows(jobs) : undefined,
    loads: [], cells: [], failed: [], startedAgain: [], pageErrors: [],
  }
  console.log('writing to ' + options.out + '; ' + feed.pilots.length + ' aircraft, on the ground: ' + JSON.stringify(report.groundTraffic))
  const measuring = Date.now()
  // The machine is held for this run alone: it ends when its time is up, with the cells it has.
  setTimeout(() => {
    report.stoppedAtBudget = true
    save(report, options.out)
    console.log('time is up: ' + report.cells.length + ' cells measured, the rest not reached')
    stopEverything()
    process.exit(0)
  }, options.budgetSeconds * 1000 - (measuring - begun))
  for (const job of jobs) {
    await runJob(servers[job.tree], job, options, report)
    save(report, options.out)
  }
  Object.assign(report, { buildSeconds, measureSeconds: (Date.now() - measuring) / 1000 })
  save(report, options.out)
  console.log(report.cells.length + ' cells measured, ' + report.failed.length + ' loads failed, builds ' + round(buildSeconds) + ' s, cells '
    + round(report.measureSeconds) + ' s; table: ' + join(options.out, 'table.md'))
  // Always 0: the gate brings the results back only from a run that passed. Cells that failed are listed in them.
  return 0
}

if (process.argv[2] === '--build') {
  await buildTree(process.argv[3], process.argv[4])
  process.exit(0)
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) {
  process.on(signal, () => {
    stopEverything()
    process.exit(130)
  })
}
let code = 1
try {
  code = await main()
} catch (error) {
  console.error('stopped: ' + scrub(error.stack))
} finally {
  stopEverything()
}
process.exit(code)
