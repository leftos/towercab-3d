# Rain splashes on wet ground: the question and its clips

The question (TC3D-604): are rain splashes on wet ground worth building? The owner's answer: "Rain splashes are built for close cameras: drawn at Medium and High when the camera is close to the ground, nowhere else". The splashes are on by default; `__tc3d.wetGround.setSplashes(false)` turns them off.

The clips the answer was given on were filmed with the trial's numbers, not today's `WET_GROUND_SPLASHES`: a fade from 100 m to 150 m, the other numbers as in the constant when filmed. From the KSFO cab no splash could be seen. From 4 m above the apron single rings could be told apart to about 15 m, and by about 20 m had turned into their mean, which cannot be seen.

## Clips

Each is 6 s at 60 frames a second, 1920 x 1080: 3 s of moderate rain, then 3 s of heavy, each settled before its first frame; VP9, `-crf 10`, `yuv420p`.

- `cab-off.webm`, `cab-on.webm`: KSFO tower cab, 75.7 m above the ground, nearest pavement in view about 125 m away
- `cab-crop-off.webm`, `cab-crop-on.webm`: the same frames, 640 x 360 pixels from (200, 720), enlarged 3 times unsmoothed
- `close-off.webm`, `close-on.webm`: 4 m above the apron, an airliner about 20 m away or more (no landing gear, so on its belly)

## Rebuild

A rebuild films today's numbers, so it will not match those clips. The script has not been run against the current splash code, whose rate ramps after a weather change.

Held the same: KSFO at 13:00, quality High, 3D buildings on, canvas only, overcast at 5000 ft, 10 miles, no wind, wetness held at 1. The page's `performance.now` is stepped 1/60 s a frame, and every part starts on a wrap of the splash clock with the drops' fall zeroed, so off and on show the same rain.

1. Write the clip plan below to `make-plan.mjs` and run it as its first line says; save the script after it as `.tmp/routed/splash-clips/record.mjs`. The script patches a copy of `scripts/dev/stills/shoot.ts` and stops if the lines it replaces are gone. The first view only loads the building styles.
2. From the repo root: `pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log .tmp/clips.log --timeout 2400 --slot heavy -- node .tmp/routed/splash-clips/record.mjs`. It needs ffmpeg.
3. The clips, and frames 90 to 92 of every part as PNG, land in `.tmp/routed/splash-clips/out/`.

## make-plan.mjs

```js
// node make-plan.mjs > .tmp/routed/splash-clips/clips.json
const cab = {"heading":110,"pitch":-20,"fov":60}
const close = {"lat":37.615666,"lon":-122.3821,"heightM":-25.3,"heading":20,"pitch":-12}
const testAircraft = {"lat":37.61597,"lon":-122.38196,"heightM":-29.3,"heading":250}
const settings = {
  weather: {"stageQuality":"high","showWeatherEffects":true,"showPrecipitation":true,"precipitationIntensity":1,"fogIntensity":1,"visibilityScale":1},
  cesium: {"show3DBuildings":true},
}
const view = (name, camera, intensity, prepare) => ({
  name, airport: 'KSFO', hour: 13, camera, testAircraft, settings, wetness: 1, prepare,
  weather: {
    precipitation: { type: 'rain', intensity },
    clouds: [{ type: 'OVC', altitudeFt: 5000, convective: null }],
    wind: { direction: 280, speed: 0, gustSpeed: null },
    visibilitySM: 10,
  },
})
const views = [view('warm-up', cab, 'moderate')]
for (const [name, camera] of [['cab', cab], ['close', close]]) {
  for (const rain of ['moderate', 'heavy']) {
    for (const splashes of ['off', 'on']) {
      views.push(view(name + '-' + rain + '-' + splashes, camera, rain, '__tc3d.wetGround.setSplashes(' + (splashes === 'on') + ');'))
    }
  }
}
console.log(JSON.stringify({ size: [1920, 1080], views }, null, 1))
```

## record.mjs

```js
/**
 * Records off and on clips of a stills plan: a copy of scripts/dev/stills/shoot.ts whose picture step takes FRAMES
 * pictures on a page clock stepped by hand. Run from the repo root.
 */
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const HERE = '.tmp/routed/splash-clips'
const FRAMES = 180
const KEEP = [90, 91, 92]
const SHOTS = join(HERE, 'frames')
const OUT = join(HERE, 'out')

const START = `
if (!window.__clip) {
  const real = performance.now.bind(performance)
  const c = { offset: 0, held: null }
  performance.now = () => c.held ?? real() + c.offset
  const scene = __tc3d.viewer.scene
  c.frames = (n) => new Promise((done) => {
    let k = 0
    const off = scene.postRender.addEventListener(() => { if (++k >= n) { off(); done() } })
  })
  c.step = async () => { c.held += 1000 / 60; await c.frames(2) }
  c.start = async () => {
    // A whole number of the splash clock's wraps, so that every clip starts at splash time 0.
    c.held = Math.ceil((real() + c.offset) / 409600) * 409600
    await c.frames(3)
    for (let i = 0; i < scene.primitives.length; i++) {
      const p = scene.primitives.get(i)
      if (!p?.rain?.ramp || !p.snow) continue
      for (const field of p.fields) field.fallenM.fill(0)
      p.wind.offsetEastM = 0
      p.wind.offsetNorthM = 0
      p.timeS = 0
    }
    await c.frames(2)
  }
  c.end = () => { c.offset = c.held - real(); c.held = null }
  window.__clip = c
}
await window.__clip.start()`

const record = `
async function recordFrames(view: ViewPlan, ctx: RunContext): Promise<void> {
  const folder = join(REPO_ROOT, ${JSON.stringify(SHOTS)}, view.name)
  mkdirSync(folder, { recursive: true })
  await ctx.runPrepare(${JSON.stringify(START)})
  for (let i = 0; i < ${FRAMES}; i++) {
    await ctx.runPrepare('await window.__clip.step()')
    writeFileSync(join(folder, String(i).padStart(3, '0') + '.png'), Buffer.from(await ctx.screenshot(), 'base64'))
  }
  await ctx.runPrepare('window.__clip.end()')
}
`

function swap(text, from, to) {
  if (!text.includes(from)) throw new Error('shoot.ts no longer holds: ' + from)
  return text.replaceAll(from, () => to)
}

let source = readFileSync('scripts/dev/stills/shoot.ts', 'utf8')
source = swap(source, "'./plan.ts'", "'../../../scripts/dev/stills/plan.ts'")
source = swap(source, "'../childEnv.ts'", "'../../../scripts/dev/childEnv.ts'")
source = swap(source, '  const png = await ctx.screenshot()\n', "  if (view.name !== 'warm-up') await recordFrames(view, ctx)\n  const png = await ctx.screenshot()\n")
source = swap(source, 'async function runView(', record + '\nasync function runView(')
writeFileSync(join(HERE, 'record.ts'), source)

function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { stdio: 'inherit', env })
  if (result.status !== 0) throw new Error(command + ' ended with ' + (result.error?.message ?? result.status))
}
const plainEnv = { ...process.env }
delete plainEnv.TC3D_ION_TOKEN
const encode = (inputs, filter, name) =>
  run('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', filter, '-map', '[v]', '-c:v', 'libvpx-vp9', '-crf', '10', '-b:v', '0',
    '-pix_fmt', 'yuv420p', '-row-mt', '1', join(OUT, name + '.webm')], plainEnv)

rmSync(SHOTS, { recursive: true, force: true })
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
try {
  run(process.execPath, [join(HERE, 'record.ts'), join(HERE, 'clips.json'), '--out', OUT])
  for (const camera of ['cab', 'close']) {
    for (const splashes of ['off', 'on']) {
      const parts = ['moderate', 'heavy'].map((rain) => camera + '-' + rain + '-' + splashes)
      const inputs = parts.flatMap((part) => ['-framerate', '60', '-i', join(SHOTS, part, '%03d.png')])
      encode(inputs, '[0][1]concat=n=2[v]', camera + '-' + splashes)
      if (camera === 'cab') {
        encode(inputs, '[0][1]concat=n=2,crop=640:360:200:720,scale=1920:1080:flags=neighbor[v]', 'cab-crop-' + splashes)
      }
      for (const part of parts) {
        for (const i of KEEP) copyFileSync(join(SHOTS, part, String(i).padStart(3, '0') + '.png'), join(OUT, part + '-' + i + '.png'))
      }
    }
  }
} finally {
  rmSync(SHOTS, { recursive: true, force: true })
  rmSync(join(HERE, 'record.ts'), { force: true })
}
process.exit(0)
```
