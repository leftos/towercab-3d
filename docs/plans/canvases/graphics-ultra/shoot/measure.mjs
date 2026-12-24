// Cost per lane: node docs/plans/canvases/graphics-ultra/shoot/measure.mjs <out.json> <lane,lane,...>
// Run through the gate, alone (RECIPE.md). Name High first and last: the spread of its runs is the noise floor.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { LANES, close, launch, openLane, readback, setHour, settleAt } from './lib.mjs'

const SHOTS = JSON.parse(fs.readFileSync(new URL('./shots.json', import.meta.url), 'utf8')).filter((s) => s.id === 'cab' || s.id === 'evening')
const [out, order] = process.argv.slice(2)
const RUNS = order.split(',').map((lane, i) => [lane + '-' + (i + 1), lane])
const sizes = ['1920x1080']
const result = { started: new Date().toISOString(), windows: 5, framesPerWindow: 300, sizes: {} }

const smi = () =>
  execFileSync('nvidia-smi', ['--query-gpu=name,driver_version,clocks.gr,clocks.mem,utilization.gpu,temperature.gpu', '--format=csv,noheader'], { encoding: 'utf8' }).trim()

/** Dedicated video memory of this browser's GPU process, in MB, from Windows' own counter. */
function gpuProcessMB(profile) {
  const name = path.basename(profile)
  const script =
    "$p = Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*" + name + "*' -and $_.CommandLine -like '*--type=gpu-process*' } | Select-Object -First 1;" +
    "(Get-Counter ('\\GPU Process Memory(pid_' + $p.ProcessId + '_*)\\Dedicated Usage')).CounterSamples | Measure-Object CookedValue -Sum | ForEach-Object { $_.Sum }"
  return Math.round(Number(execFileSync('pwsh', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim()) / 1048576)
}

/** Medians of successive 300-frame windows, taken with the frame cap off. The first window is discarded. */
async function sample(page) {
  return page.evaluate(async (windows) => {
    const t = window.__tc3d
    const frames = (n) => new Promise((r) => { let c = 0; const off = t.viewer.scene.postRender.addEventListener(() => { if (++c >= n) { off(); r() } }) })
    await frames(330)
    const rows = []
    for (let i = 0; i < windows; i++) {
      await frames(330)
      const w = t.perf().window
      rows.push({
        gpuMs: w.gpuCesiumMs?.median ?? null, gpuP95: w.gpuCesiumMs?.p95 ?? null,
        overlayGpuMs: w.gpuBabylonMs?.median ?? null,
        frameMs: w.frameInterval?.median ?? null, frameP95: w.frameInterval?.p95 ?? null, cpuMs: w.totalFrame?.median ?? null,
      })
    }
    return rows
  }, result.windows)
}

/** Processor time of the whole PC, every core and process: shows when something else was running. */
const cpuTimes = () => os.cpus().reduce((s, c) => ({ idle: s.idle + c.times.idle, all: s.all + Object.values(c.times).reduce((x, y) => x + y, 0) }), { idle: 0, all: 0 })
const busyPercent = (a, b) => +(100 * (1 - (b.idle - a.idle) / (b.all - a.all))).toFixed(1)

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]

const t0 = Date.now()
const elapsed = () => Math.round((Date.now() - t0) / 1000)
setInterval(() => console.log('...', elapsed(), 's'), 30000)

for (const size of sizes) {
  const [width, height] = size.split('x').map(Number)
  const browser = await launch(width, height, ['--disable-gpu-vsync', '--disable-frame-rate-limit'])
  const rows = []
  result.sizes[size] = rows
  try {
    // Warm-up, not recorded: fills the browser's tile cache and lets the GPU reach its working clock.
    await openLane(browser.page, LANES.high, { hour: SHOTS[0].hour, uncapped: true })
    await settleAt(browser.page, SHOTS[0].pose, 120000).catch((e) => console.log('warm-up:', e.message))
    for (const [run, lane] of RUNS) {
      await openLane(browser.page, LANES[lane], { hour: SHOTS[0].hour, uncapped: true })
      for (const shot of SHOTS) {
        await setHour(browser.page, shot.hour)
        const settledMs = await settleAt(browser.page, shot.pose, 240000).catch((e) => e.message)
        const before = cpuTimes()
        const windows = await sample(browser.page)
        const pcCpuPercent = busyPercent(before, cpuTimes())
        const row = {
          run, lane, shot: shot.id, settledMs, gpuMs: median(windows.map((w) => w.gpuMs)), frameMs: median(windows.map((w) => w.frameMs)),
          windows, pcCpuPercent, gpuProcessMB: gpuProcessMB(browser.profile), smi: smi(), ...(await readback(browser.page)),
        }
        rows.push(row)
        fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n')
        console.log([size, run, shot.id, 'settled', settledMs, 'gpu', row.gpuMs?.toFixed(3), 'frame', row.frameMs?.toFixed(3), 'pc cpu %', pcCpuPercent, 'vram', row.gpuProcessMB, 'buildings', row.buildings?.memoryMB, 'tiles', row.globeTilesDrawn + '/' + row.globeTilesHeld, '|', row.smi].join(' '))
      }
    }
  } finally {
    await close(browser)
  }
}
console.log('measured')
process.exit(0)
