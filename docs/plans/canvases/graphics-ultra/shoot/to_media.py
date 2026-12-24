"""Page media from the stills: to_media.py <stills dir> <inset stills dir> <graphics-ultra out> <inset-terrain out>."""

import sys
from pathlib import Path

from PIL import Image

LANES = ("high", "lean", "table", "max")
# name: (shot, left, top, width, height), cut at 100% and kept lossless
CROPS = {
    "crop-aircraft": ("cab", 1270, 765, 440, 170),
    "crop-building": ("evening", 860, 725, 440, 150),
    "crop-town": ("evening", 150, 400, 440, 150),
    "crop-hill": ("hills", 880, 345, 440, 130),
}


def main() -> None:
    stills, insets, ultra, inset = map(Path, sys.argv[1:5])
    ultra.mkdir(parents=True, exist_ok=True)
    inset.mkdir(parents=True, exist_ok=True)
    for lane in LANES:
        for shot in ("cab", "evening", "hills"):
            Image.open(stills / f"{shot}-{lane}.png").convert("RGB").save(ultra / f"{shot}-{lane}.webp", quality=92, method=6)
        for name, (shot, x, y, w, h) in CROPS.items():
            Image.open(stills / f"{shot}-{lane}.png").convert("RGB").crop((x, y, x + w, y + h)).save(ultra / f"{name}-{lane}.webp", lossless=True)
    for lane in ("today", "low", "medium"):
        for view in ("wide", "zoomed"):
            Image.open(insets / f"{view}-{lane}.png").convert("RGB").save(inset / f"{view}-{lane}.webp", lossless=True)
    Image.open(insets / "page-today.png").convert("RGB").save(inset / "window.webp", quality=88, method=6)


if __name__ == "__main__":
    main()
