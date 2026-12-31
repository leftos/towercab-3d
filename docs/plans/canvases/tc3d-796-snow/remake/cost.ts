import { cleanup, errorText, scrub } from '../../../scripts/dev/stills/browser.ts'
import { pageScript } from '../../../scripts/dev/stills/page.ts'
import { buildStillsMetar } from '../../../scripts/dev/stills/plan.ts'
import type { ViewPlan } from '../../../scripts/dev/stills/plan.ts'
import { arriveAtView, openBrowser, settleView, startServer } from '../../../scripts/dev/stills/session.ts'
import { resolve } from 'node:path'

const view: ViewPlan = { name: 'cost', airport: 'KBOS', hour: 12, camera: { heading: 270, pitch: -4, fov: 60 },
  weather: { precipitation: null, clouds: [], wind: { direction: 0, speed: 0, gustSpeed: null }, visibilitySM: 10 },
  settings: { cesium: { buildings3D: 'all' } } }
const LOAD = `(() => { const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('webgl2');
  const s = (t, x) => { const o = g.createShader(t); g.shaderSource(o, x); g.compileShader(o); return o };
  const p = g.createProgram(); g.attachShader(p, s(g.VERTEX_SHADER, '#version 300 es\\nvoid main(){vec2 v=vec2(gl_VertexID%2,gl_VertexID/2)*4.-1.;gl_Position=vec4(v,0,1);}'));
  g.attachShader(p, s(g.FRAGMENT_SHADER, '#version 300 es\\nprecision highp float;out vec4 o;void main(){float a=gl_FragCoord.x;for(int i=0;i<700;i++)a=sin(a*1.01+gl_FragCoord.y);o=vec4(a);}'));
  g.linkProgram(p); g.useProgram(p); const off = window.__tc3d.viewer.scene.preUpdate.addEventListener(() => { g.drawArrays(g.TRIANGLES, 0, 3); g.flush() }); return g.getError() + ' ' + g.getProgramInfoLog(p) })()`
const GROUND = (mm: number) => `window.__tc3d.groundSnow.hold({ stationIcao: 'KBOS', waterMm: 3, depthMm: ${mm}, isLoose: true, wetness: 0, standingMm: 0 })`
const READ = `new Promise((done) => { let n = 0; const stop = window.__tc3d.viewer.scene.postRender.addEventListener(() => { if (++n < 420) return; stop(); const w = window.__tc3d.perf().window; done(JSON.stringify(w)) }) })`

let code = 0
try {
  const server = await startServer(resolve(import.meta.dirname, '../../..'), [])
  const s = await openBrowser([1920, 1080], server.origin, pageScript())
  const metar = buildStillsMetar(view.weather!)
  await s.call('setState', [view, metar], 60000)
  await arriveAtView(view, s.call)
  console.log('cost: settled', await settleView(view, metar, s.call))
  console.log('cost: load', await s.evaluate(LOAD))
  const cases: [string, number, string][] = [['bare', 0, '{}'], ['stage-without-snow-code', 30, '{}'], ['snow30', 30, '{}']]
  await s.evaluate(GROUND(30)); await s.evaluate(READ, 120000)
  for (let round = 0; round < 4; round++) {
    for (const [name, mm, knobs] of round % 2 ? [...cases].reverse() : cases) {
      await s.evaluate(GROUND(0)); await new Promise((r) => setTimeout(r, 1500))
      await s.evaluate('globalThis.__tc3dSnow = ' + knobs + '; globalThis.__tc3dPlain = ' + (name === 'stage-without-snow-code') + '; 1')
      // The stage is built anew only when its resolution changes.
      for (const q of ['low', 'high']) { await s.evaluate("window.__tc3d.stores.settings.getState().updateWeatherSettings({ stageQuality: '" + q + "' }); 1"); await new Promise((r) => setTimeout(r, 2500)) }
      await s.evaluate(GROUND(mm))
      const src = await s.evaluate('window.__tc3d.viewer.scene.postProcessStages.getStageByName("tc3dWeatherComposite")?.fragmentShader.includes("scene.rgb = snowOnScene")')
      const w = JSON.parse((await s.evaluate(READ, 120000)) as string)
      const info = await s.evaluate('window.__tc3d.weatherStage.info().stageEnabled')
      console.log(`cost: ${round} ${name} stage=${info} snowCode=${src} gpu median ${w.gpuCesiumMs?.median} p95 ${w.gpuCesiumMs?.p95}`)
    }
  }
  await s.close()
} catch (error) {
  console.error('cost: stopped: ' + scrub(errorText(error)))
  code = 1
} finally {
  cleanup()
}
process.exit(code)
