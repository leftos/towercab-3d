"""Stills of wet ground at KSFO: python shoot.py OUT [views] [lanes] [--extra]"""

import json
import math
import sys
from pathlib import Path

from drive import ksfo, tiles

MODERATE = 0.974
LANES = {
    "a": (0, None),
    "b": (MODERATE, {"darken": 0.35, "sheen": 0.6, "mirror": 0, "puddles": 0.4}),
    "c": (MODERATE, {"darken": 0.35, "sheen": 0.6, "mirror": 1.0, "puddles": 0.4}),
    "d": (MODERATE, {"darken": 0.45, "sheen": 0.85, "mirror": 1.7, "puddles": 0.9}),
}
PLANE = {"lat": 37.61354, "lon": -122.38297, "heading": 75}


def seen_from(target: dict, bearing: float, distance_m: float, up_m: float) -> dict:
    """A camera `distance_m` from a place on `bearing`, looking back at it."""
    east, north = (distance_m * f(math.radians(bearing)) for f in (math.sin, math.cos))
    lon = target["lon"] + east / (111320 * math.cos(math.radians(target["lat"])))
    pitch = -math.degrees(math.atan2(up_m - 4, distance_m))
    return {"lat": target["lat"] + north / 111000, "lon": lon, "upM": up_m, "heading": (bearing + 180) % 360, "pitch": pitch}


RUNWAY = {"lat": 37.61353, "lon": -122.35717, "upM": 9, "heading": 298, "pitch": -4}
# The eye in the cab.
CAB = {"lat": 37.61578, "lon": -122.38383, "upM": 76, "heading": 205, "pitch": -11}
# name: hour, visibility in miles, camera, aircraft
VIEWS = {
    "apron-day": (13, 6, CAB, None),
    "apron-night": (22, 6, CAB, None),
    "runway": (13, 3, RUNWAY, None),
    "airliner": (13, 6, seen_from(PLANE, 150, 48, 13), PLANE),
}


# A storm past its onset delay, then a flash held at its peak.
FLASH = """async bearing => {
  const w = __tc3d.stores.weather, bolt = __tc3d.lightning
  w.setState({ precipitation: { ...w.getState().precipitation, hasThunderstorm: true } })
  const start = __m.real()
  for (const later of [0, 30000]) { bolt.setClock(start + later); await __m.frames(5) }
  bolt.trigger(bearing)
  await __m.frames(3)
  return bolt.state()
}"""


def show(page, view: str, intensity: str = "moderate") -> None:
    hour, visibility, camera, plane = VIEWS[view]
    page.evaluate("() => __m.run()")
    page.evaluate("([h, i, v]) => { __m.hour(h); __m.weather(i, v) }", [hour, intensity, visibility])
    page.evaluate("() => __tc3d.camera.set({ fov: 60 })")
    page.evaluate("([c, a]) => __m.place(c, a)", [camera, plane])
    tiles(page)
    page.evaluate("() => __m.still()")


def shoot(page, out: Path, name: str, lane: tuple) -> None:
    page.evaluate("async ([w, look]) => { __m.lane(w, look); await __m.frames(4) }", list(lane))
    page.screenshot(path=out / f"{name}.png")


def main() -> None:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    words = [w for w in sys.argv[2:] if not w.startswith("--")]
    views = words[0].split(",") if words else list(VIEWS)
    lanes = words[1].split(",") if len(words) > 1 else list(LANES)
    with ksfo() as (page, errors):
        for view in views:
            show(page, view)
            for lane in lanes:
                shoot(page, out, f"{view}-{lane}", LANES[lane])
            print(view, json.dumps(page.evaluate("() => [__tc3d.wetGround.state(), __tc3d.weatherStage.info()]")), flush=True)
        if "--extra" in sys.argv:
            for intensity, wetness in (("light", 0.597), ("heavy", 1.0)):
                show(page, "apron-day", intensity)
                shoot(page, out, f"apron-day-{intensity}-c", (wetness, LANES["c"][1]))
        if "--flash" in sys.argv:
            show(page, "apron-night")
            print("flash", json.dumps(page.evaluate(FLASH, 205)), flush=True)
            shoot(page, out, "flash-a", LANES["a"])
            shoot(page, out, "flash-c", LANES["c"])
        ours = [e for e in errors if "WebSocket" not in e and "Failed to load resource" not in e]
        print("console errors:", len(ours), ours[:5])


if __name__ == "__main__":
    main()
