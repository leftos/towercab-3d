"""A private headless Edge on the dev server, with KSFO's weather, clock and camera under control."""

from contextlib import contextmanager

from playwright.sync_api import Page, sync_playwright

URL = "http://localhost:5190/?airport=KSFO"
CSS = """.viewport-content{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;
  z-index:99999!important;background:#000}
.viewport-content > *:not(:has(canvas)):not(canvas){display:none!important}
.cesium-viewer-bottom,.cesium-viewer-toolbar,.cesium-credit-lightbox-overlay{display:none!important}"""
LIB = r"""() => {
  const real = performance.now.bind(performance), st = { clk: null }
  performance.now = () => st.clk ?? real()
  const scene = __tc3d.viewer.scene, s = __tc3d.stores, w = s.weather
  const frames = n => new Promise(r => { let k = 0; const off = scene.postRender.addEventListener(() => { if (++k >= n) { off(); r() } }) })
  const weather = (intensity, visib) => w.setState({ useInterpolation: false, interpolatedWeather: null,
    currentMetar: { ...w.getState().currentMetar, visib, skyObscured: false }, cloudLayers: [{ type: 'OVC', altitude: 900, coverage: 1 }],
    wind: { speed: 8, direction: 280, gustSpeed: null, isVariable: false },
    precipitation: { active: !!intensity, types: intensity ? [{ type: 'rain', intensity, code: 'X' }] : [], hasThunderstorm: false } })
  // The page's clock is stepped by hand until the drops have built up, then stands still: every lane has the same rain.
  const hour = h => s.settings.getState().updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour: h })
  const still = async () => { st.clk = st.clk ?? real(); for (let k = 0; k < 60; k++) { st.clk += 200; await frames(1) } }
  const run = () => { st.clk = null }
  const lane = (wetness, look) => { __tc3d.wetGround.hold(wetness); __tc3d.wetGround.setLook(look) }
  // KSFO is flat, so one height serves; the globe's own height at a place moves as its terrain loads.
  const FIELD_M = -29.5
  const place = (camera, aircraft) => __tc3d.weatherStage.set({
    camera: camera && { ...camera, heightM: FIELD_M + camera.upM }, testAircraft: aircraft && { ...aircraft, heightM: FIELD_M } })
  s.settings.getState().updateWeatherSettings({ enableWeatherInterpolation: false, stageQuality: 'high', precipitationIntensity: 1,
    showPrecipitation: true, showWeatherEffects: true, showClouds: true, showBabylonFog: true, fogIntensity: 1, visibilityScale: 1 })
  w.getState().setDebugOverriding(true)
  window.__m = { frames, weather, hour, still, run, lane, place, real }
}"""


@contextmanager
def ksfo():
    """Yields the page once KSFO is loaded, and the list its console errors are added to."""
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True, args=["--disable-extensions"])
        page = browser.new_page(viewport={"width": 1920, "height": 1080})
        errors: list[str] = []
        # The text only: a console line's location can hold a signed URL.
        page.on("console", lambda m: errors.append(m.text[:300]) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)[:300]))
        page.goto(URL, wait_until="domcontentloaded")
        page.bring_to_front()
        page.wait_for_function("() => !!window.__tc3d", timeout=90000)
        page.wait_for_timeout(9000)
        page.add_style_tag(content=CSS)
        page.evaluate(LIB)
        yield page, errors
        browser.close()


def tiles(page: Page) -> None:
    """Waits until the ground and the buildings in view are loaded."""
    page.wait_for_timeout(5000)
    page.wait_for_function("() => __tc3d.viewer.scene.globe.tilesLoaded", timeout=90000)
    page.wait_for_timeout(3000)
