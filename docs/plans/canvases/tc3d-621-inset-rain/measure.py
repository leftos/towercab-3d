"""GPU time of rain and snow in the main view and in insets: python measure.py OUT.json [rain|snow] [layouts] [--stills DIR]

showPrecipitation takes turns between off and on in blocks, off at both ends, since the card's clock drifts by more over a
minute than the drops cost. Needs the temporary edit of useFrameListeners.ts that RECIPE.md gives, so insets time theirs.
"""

import json
import statistics
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = "http://localhost:5190/?airport=KSFO"
# name: inset layouts, fractions of the main view; None keeps the app's default inset (0.24 by 0.3).
LAYOUTS = {
    "one-default": [None],
    "one-half": [{"x": 0.02, "y": 0.02, "width": 0.75, "height": 0.75}],
    "four-default": [None, None, None, None],
}
VISIBILITY_SM = {"rain": 2, "snow": 1}
ON_BLOCKS = 8
WINDOWS = "[window, ...[...document.querySelectorAll('iframe[src*=\"inset.html\"]')].map((f) => f.contentWindow)]"

SETUP = """() => {
  const s = __tc3d.stores
  s.settings.getState().updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour: 13 })
  s.settings.getState().updateWeatherSettings({ enableWeatherInterpolation: false, stageQuality: 'high', precipitationIntensity: 1,
    showPrecipitation: true, showWeatherEffects: true, showClouds: true, showBabylonFog: true, fogIntensity: 1, visibilityScale: 1 })
  s.weather.getState().setDebugOverriding(true)
}"""

FORCE = """([kind, visib]) => {
  const w = __tc3d.stores.weather
  w.setState({ useInterpolation: false, interpolatedWeather: null,
    currentMetar: { ...w.getState().currentMetar, visib, skyObscured: false }, cloudLayers: [{ type: 'OVC', altitude: 900, coverage: 1 }],
    wind: { speed: 8, direction: 280, gustSpeed: null, isVariable: false },
    precipitation: { active: true, types: [{ type: kind, intensity: 'heavy', code: 'X' }], hasThunderstorm: false } })
}"""

DESCRIBE = f"""() => {WINDOWS}.map((win) => {{
  const t = win.__tc3d, all = t.viewer.scene.primitives
  let drops = null
  for (let i = 0; i < all.length; i++) {{
    const p = all.get(i)
    if (p.rain?.ramp && p.snow?.ramp) drops = p.rain.count + p.snow.count
  }}
  const canvas = t.viewer.scene.canvas
  return {{ drops, canvas: [canvas.width, canvas.height], types: t.stores.weather.getState().precipitation.types.map((x) => x.type),
    fps: Math.round(t.perf().current.fps), headingDeg: Math.round((t.viewer.camera.heading * 180) / Math.PI) }}
}})"""

# A frame's GPU time is read back a few frames late, so a block starts after the change has settled.
SAMPLE = f"""async (ms) => {{
  const wins = {WINDOWS}
  const out = wins.map(() => [])
  const offs = wins.map((win, i) => win.__tc3d.viewer.scene.postRender.addEventListener(() =>
    out[i].push(win.__tc3d.perf().current.gpuCesiumMs)))
  await new Promise((done) => setTimeout(done, ms))
  for (const off of offs) off()
  return out
}}"""


def percentile(values: list[float], share: float) -> float:
    return sorted(values)[int((len(values) - 1) * share)]


def open_insets(page, layouts: list) -> None:
    page.evaluate("""(layouts) => {
      const store = __tc3d.stores.viewport
      for (const { id } of store.getState().viewports.slice(1)) store.getState().removeViewport(id)
      for (const layout of layouts) {
        const id = store.getState().addViewport()
        if (layout) store.getState().updateViewportLayout(id, layout)
      }
      store.getState().setActiveViewport(store.getState().viewports[0].id)
    }""", layouts)
    page.wait_for_function(f"(n) => {{ const w = {WINDOWS}; return w.length === n + 1 && w.every((x) => x.__tc3d?.viewer) }}",
                           arg=len(layouts), timeout=90000)
    page.wait_for_timeout(5000)
    page.wait_for_function(f"() => {WINDOWS}.every((x) => x.__tc3d.viewer.scene.globe.tilesLoaded)", timeout=60000)


def switch(page, kind: str, on: bool) -> None:
    page.evaluate("(on) => __tc3d.stores.settings.getState().updateWeatherSettings({ showPrecipitation: on })", on)
    page.evaluate(FORCE, [kind, VISIBILITY_SM[kind]])
    page.wait_for_timeout(5500 if on else 1500)
    if on:
        page.evaluate("() => __tc3d.cabGlass.hold(1)")
        page.wait_for_timeout(500)


def measure(page, kind: str) -> list[dict]:
    off: list[list[float]] = []
    on: list[list[float]] = []
    extra: list[list[float]] = []
    seen = {}

    def block(state: bool) -> list[list[float]]:
        switch(page, kind, state)
        seen["on" if state else "off"] = page.evaluate(DESCRIBE)
        return page.evaluate(SAMPLE, 2000)

    before = block(False)
    off = [list(v) for v in before]
    on = [[] for _ in before]
    extra = [[] for _ in before]
    for _ in range(ON_BLOCKS):
        mine = block(True)
        after = block(False)
        for i, values in enumerate(mine):
            on[i] += values
            off[i] += after[i]
            extra[i].append(statistics.median(values) - (statistics.median(before[i]) + statistics.median(after[i])) / 2)
        before = after
    rows = []
    for i, values in enumerate(on):
        rows.append({
            "window": "main" if i == 0 else f"inset {i}",
            "drops": seen["on"][i]["drops"], "dropsOff": seen["off"][i]["drops"], "canvas": seen["on"][i]["canvas"],
            "types": seen["on"][i]["types"], "fps": seen["on"][i]["fps"], "frames": [len(off[i]), len(values)],
            "off": [statistics.median(off[i]), percentile(off[i], 0.95)], "on": [statistics.median(values), percentile(values, 0.95)],
            "extra": statistics.median(extra[i]), "extraRange": [min(extra[i]), max(extra[i])],
        })
    return rows


def main() -> None:
    out, kind = Path(sys.argv[1]), sys.argv[2]
    names = sys.argv[3].split(",")
    stills = Path(sys.argv[sys.argv.index("--stills") + 1]) if "--stills" in sys.argv else None
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True, args=["--disable-extensions"])
        page = browser.new_page(viewport={"width": 1920, "height": 1080})
        errors: list[str] = []
        # The text only: a console line's location can hold a signed URL.
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.goto(URL, wait_until="domcontentloaded")
        page.bring_to_front()
        page.wait_for_function("() => !!window.__tc3d?.viewer", timeout=90000)
        page.wait_for_timeout(8000)
        page.evaluate(SETUP)
        page.evaluate("() => __tc3d.wetGround.hold(0)")
        results = {}
        for name in names:
            open_insets(page, LAYOUTS[name])
            page.evaluate(FORCE, [kind, VISIBILITY_SM[kind]])
            page.wait_for_timeout(8000)
            if stills:
                switch(page, kind, True)
                page.wait_for_timeout(3000)
                page.screenshot(path=stills / f"{kind}-{name}.jpg", type="jpeg", quality=70)
                print(name, json.dumps(page.evaluate(DESCRIBE)), flush=True)
            else:
                results[name] = measure(page, kind)
                for row in results[name]:
                    print(name, json.dumps(row), flush=True)
                print(name, "insetTurns", json.dumps(page.evaluate("() => __tc3d.insetTurns()")), flush=True)
        if not stills:
            out.write_text(json.dumps(results, indent=1), encoding="utf-8", newline="\n")
        ours = [e for e in errors if "WebSocket" not in e and "Failed to load resource" not in e]
        print("console errors:", len(ours), ours[:3])
        browser.close()


if __name__ == "__main__":
    main()
