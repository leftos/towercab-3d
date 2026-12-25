// Takes the stills of the fog page from one tree: starts its dev server and one headless Edge, drives the app
// over CDP and stops both again by their own process ids.
//
//   node shoot.mjs <tree root> <port> <output folder> [view-visibility ...]
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [tree, port, out, ...only] = process.argv.slice(2)
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const DEBUG_PORT = 9427
const VIEWPORT = { width: 1600, height: 900 }
const CANVAS = { x: 2, y: 50, width: 1596, height: 800 }
const VISIBILITIES = [0.25, 0.5, 3, 8, 10]
const EASE_WAIT_MS = 7000
const SHOTS = [
  ...VISIBILITIES.map((visib) => ({ name: 'v1-' + visib, view: 'V1', visib, overcast: false })),
  { name: 'v1-0.5-ovc', view: 'V1', visib: 0.5, overcast: true },
  ...VISIBILITIES.map((visib) => ({ name: 'v2-' + visib, view: 'V2', visib, overcast: false })),
].filter((shot) => only.length === 0 || only.includes(shot.name))

const children = []
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

function stopAll() {
  for (const child of children.splice(0).reverse()) {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
  }
}

async function until(what, seconds, check) {
  for (let i = 0; i < seconds * 2; i++) {
    const value = await check().catch(() => null)
    if (value) return value
    await sleep(500)
  }
  throw new Error('not ready in ' + seconds + ' s: ' + what)
}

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
    if (message.error) call.fail(new Error(call.method + ': ' + message.error.message))
    else call.done(message.result)
  }
  socket.onclose = () => {
    for (const call of waiting.values()) call.fail(new Error(call.method + ': the browser went away'))
  }
  return (method, params = {}) =>
    new Promise((done, fail) => {
      const id = ++nextId
      waiting.set(id, { done, fail, method })
      socket.send(JSON.stringify({ id, method, params }))
    })
}

/** Runs in the page once the app is up. */
function pageDriver() {
  const app = window.__tc3d
  const RAD = Math.PI / 180
  const HEADING = 119.4 // from the tower to the far end of the longest runway, 15R/33L
  const weather = app.stores.weather
  const scene = app.viewer.scene
  let tower = null

  const cameraHeight = () => app.viewer.camera.positionCartographic.height

  function fogUniforms() {
    const found = {}
    const visit = (stage) => {
      if (typeof stage.length === 'number' && typeof stage.get === 'function') {
        for (let i = 0; i < stage.length; i++) visit(stage.get(i))
        return
      }
      for (const key of ['u_fogExtinction', 'u_visibility']) {
        const value = stage._actualUniforms?.[key] ?? stage.uniforms?.[key]
        if (value !== undefined) found[key] = typeof value === 'function' ? value() : value
      }
    }
    for (let i = 0; i < scene.postProcessStages.length; i++) visit(scene.postProcessStages.get(i))
    return found
  }

  /** The ground point at a slant distance from the tower's eye along the view, and where it is on the page. */
  function pointAt(metres) {
    const { lat, lon, eye, ground } = tower
    const drop = eye - ground
    const along = Math.sqrt(metres * metres - drop * drop)
    const lat2 = lat + (along * Math.cos(HEADING * RAD)) / 111120
    const lon2 = lon + (along * Math.sin(HEADING * RAD)) / (111320 * Math.cos(lat * RAD))
    const curve = (along * along) / (2 * 6371000)
    return { ...app.project(lat2, lon2, ground), along: Math.round(along), curve: Math.round(curve) }
  }

  function drawMark(visib) {
    document.getElementById('mark')?.remove()
    if (visib === null) return null
    const at = pointAt(visib * 1609.34)
    const mark = document.createElement('div')
    mark.id = 'mark'
    mark.style.cssText = 'position:fixed;visibility:visible;z-index:99999;pointer-events:none;width:2px;height:56px;background:#e4002b;'
      + 'left:' + (at.x - 1) + 'px;top:' + (at.y - 56) + 'px'
    const text = document.createElement('div')
    text.textContent = visib + ' SM'
    text.style.cssText = 'position:absolute;visibility:visible;left:6px;top:-4px;font:600 17px Segoe UI,sans-serif;white-space:nowrap;'
      + 'color:#fff;background:#e4002b;padding:1px 7px'
    mark.append(text)
    document.body.append(mark)
    return at
  }

  window.__fog = {
    async setup() {
      const { useAirportStore } = await import('/stores/airportStore.ts')
      const settings = app.stores.settings.getState()
      settings.updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour: 13 })
      settings.updateWeatherSettings({ fogIntensity: 1, visibilityScale: 1, enableWeatherInterpolation: false, stageQuality: 'high' })
      useAirportStore.getState().selectAirport('KBOS')
      const style = document.createElement('style')
      style.textContent = 'body *{visibility:hidden!important}canvas,#mark,#mark *{visibility:visible!important}'
      document.head.append(style)
    },
    towerReady() {
      app.weatherStage.set({ camera: null })
      app.camera.set({ heading: HEADING, pitch: -3, fov: 60 })
      const at = app.viewer.camera.positionCartographic
      const ground = scene.globe.getHeight(at)
      if (ground === undefined) return null
      tower = { lat: at.latitude / RAD, lon: at.longitude / RAD, eye: at.height, ground }
      return Math.abs(tower.lat - 42.366) < 0.01 ? tower : null
    },
    look(view) {
      app.lightning.setClock(performance.now())
      if (view === 'V1') {
        app.weatherStage.set({ camera: null })
        app.camera.set({ heading: HEADING, pitch: -3, fov: 60 })
        return
      }
      const heightM = tower.ground + 500
      app.weatherStage.set({ camera: { lat: tower.lat, lon: tower.lon, heightM, heading: HEADING, pitch: -10 } })
    },
    force(visib, overcast) {
      const state = weather.getState()
      state.setDebugOverriding(true)
      const base = { icaoId: 'KBOS', clouds: [], fltCat: 'VFR', obsTime: Date.now(), rawOb: '', wind: state.wind }
      weather.setState({
        useInterpolation: false,
        interpolatedWeather: null,
        currentMetar: { ...base, ...state.currentMetar, visib, precipitation: [], hasThunderstorm: false },
        precipitation: { ...state.precipitation, active: false, types: [], hasThunderstorm: false },
        cloudLayers: overcast ? [{ type: 'OVC', altitude: 600, coverage: 1 }] : [],
      })
    },
    tilesLoaded: () => scene.globe.tilesLoaded,
    mark: (view, visib) => drawMark(view === 'V1' ? visib : null),
    read() {
      const { currentMetar, cloudLayers } = weather.getState()
      const camera = app.camera.get()
      return {
        visib: currentMetar.visib, layers: cloudLayers.length, ...fogUniforms(), stage: app.weatherStage.info().stageEnabled,
        height: cameraHeight(), heading: camera.heading, pitch: camera.pitch, fov: camera.fov,
      }
    },
  }
}

async function takeShot(shot, page) {
  const { evaluate, send } = page
  const call = (name, ...args) => evaluate('window.__fog.' + name + '(' + args.map((arg) => JSON.stringify(arg)).join(',') + ')')
  await call('look', shot.view)
  for (let attempt = 0; attempt < 4; attempt++) {
    await call('force', shot.visib, shot.overcast)
    await sleep(EASE_WAIT_MS)
    await until('terrain of ' + shot.name, 90, () => call('tilesLoaded'))
    const state = await call('read')
    if (state.visib !== shot.visib || state.layers !== (shot.overcast ? 1 : 0)) continue
    const mark = await call('mark', shot.view, shot.visib)
    await sleep(300)
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { ...CANVAS, scale: 1 } })
    writeFileSync(join(out, shot.name + '.png'), Buffer.from(data, 'base64'))
    console.log(JSON.stringify({ shot: shot.name, ...state, mark }))
    return
  }
  throw new Error(shot.name + ': the visibility did not stay')
}

async function main() {
  mkdirSync(out, { recursive: true })
  const origin = 'http://localhost:' + port
  const vite = ['node_modules/vite/bin/vite.js', '--mode', 'headless', '--port', port, '--strictPort']
  children.push(spawn(process.execPath, vite, { cwd: tree, stdio: 'ignore', windowsHide: true }))
  const health = await until('dev server', 90, () => fetch(origin + '/api/dev-health').then((reply) => reply.json()))
  console.log('health ' + JSON.stringify(health))
  const profile = mkdtempSync(join(tmpdir(), 'tc3d-fog-'))
  try {
    const flags = ['--headless=new', '--remote-debugging-port=' + DEBUG_PORT, '--user-data-dir=' + profile, '--disable-extensions',
      '--no-first-run', '--no-default-browser-check', '--disable-sync', '--window-size=1600,900', '--enable-gpu-rasterization',
      '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows', '--use-angle=d3d11', 'about:blank']
    children.push(spawn(EDGE, flags, { stdio: 'ignore', windowsHide: true }))
    const base = 'http://127.0.0.1:' + DEBUG_PORT
    const version = await until('Edge', 60, () => fetch(base + '/json/version').then((reply) => reply.json()))
    const browser = await connect(version.webSocketDebuggerUrl)
    const { targetId } = await browser('Target.createTarget', { url: 'about:blank' })
    const send = await connect('ws://127.0.0.1:' + DEBUG_PORT + '/devtools/page/' + targetId)
    const evaluate = async (expression) => {
      const reply = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (reply.exceptionDetails) throw new Error('page: ' + (reply.exceptionDetails.exception?.description ?? 'error').slice(0, 400))
      return reply.result.value
    }
    await send('Page.enable')
    await send('Emulation.setDeviceMetricsOverride', { ...VIEWPORT, deviceScaleFactor: 1, mobile: false })
    await send('Page.bringToFront')
    await send('Page.navigate', { url: origin + '/' })
    await until('the app', 180, () => evaluate('Boolean(window.__tc3d?.viewer)'))
    await until('the airport list', 90, () =>
      evaluate("import('/stores/airportStore.ts').then((m) => m.useAirportStore.getState().airports.has('KBOS'))"))
    await evaluate('(' + pageDriver.toString() + ')()')
    await evaluate('window.__fog.setup()')
    await sleep(15000)
    console.log('tower ' + JSON.stringify(await until('the tower view', 60, () => evaluate('window.__fog.towerReady()'))))
    for (const shot of SHOTS) await takeShot(shot, { evaluate, send })
  } finally {
    stopAll()
    await sleep(1000)
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  }
}

try {
  await main()
} catch (error) {
  console.error('stopped: ' + error.stack)
  process.exitCode = 1
} finally {
  stopAll()
}
