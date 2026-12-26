"""GPU time of each lane against dry ground: python cost.py OUT.json [lanes]

The lanes take turns in blocks of frames, dry ground between every two, since the card's clock drifts by more
over a minute than a lane costs. A lane's cost is its block's median less the mean of the dry blocks beside it.
"""

import json
import statistics
import sys
from pathlib import Path

from drive import ksfo
from shoot import LANES, show

BLOCKS = 150
CYCLE = sys.argv[2].split(",") if len(sys.argv) > 2 else ["b", "c", "d"]
# A frame's GPU time is read back a few frames late, so a block's first frames are left out.
BLOCK = """async ([w, look]) => {
  const scene = __tc3d.viewer.scene
  __m.lane(w, look)
  await __m.frames(15)
  const out = []
  const off = scene.postRender.addEventListener(() => out.push(__tc3d.perf().current.gpuCesiumMs))
  await __m.frames(30)
  off()
  return out
}"""


def percentile(values: list[float], share: float) -> float:
    return sorted(values)[int(len(values) * share)]


def main() -> None:
    samples: dict[str, list[float]] = {lane: [] for lane in ["a", *CYCLE]}
    extra: dict[str, list[float]] = {lane: [] for lane in CYCLE}
    with ksfo() as (page, _errors):
        show(page, "apron-day")
        page.evaluate("() => __m.run()")
        page.wait_for_timeout(8000)

        def block(lane: str) -> float:
            values = page.evaluate(BLOCK, list(LANES[lane]))
            samples[lane] += values
            return statistics.median(values)

        before = block("a")
        for _ in range(BLOCKS // len(CYCLE)):
            for lane in CYCLE:
                mine = block(lane)
                after = block("a")
                extra[lane].append(mine - (before + after) / 2)
                before = after
    rows = {}
    for lane, values in samples.items():
        rows[lane] = {"frames": len(values), "median": statistics.median(values), "p95": percentile(values, 0.95)}
        if lane in extra:
            low, _, high = statistics.quantiles(extra[lane], n=4)
            rows[lane]["extra"] = {"median": statistics.median(extra[lane]), "quartiles": [low, high]}
        print(lane, json.dumps(rows[lane]), flush=True)
    Path(sys.argv[1]).write_text(json.dumps(rows, indent=1), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
