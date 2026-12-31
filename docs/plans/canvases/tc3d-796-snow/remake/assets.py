"""Cuts the stills to the page's pictures, and a few close crops for judging edges."""
import runpy
from pathlib import Path
from PIL import Image
runpy.run_path(str(Path(__file__).with_name("paint.py")))
S = Path(__file__).resolve().parent.parent / "stills"
OUT = Path(__file__).resolve().parent / "img"; OUT.mkdir(exist_ok=True)
FULL = {"q1-sfo-bare": "page", "q1-sfo-white": "page", "q2-white": "page", "q2-cleared": "page", "q3-summer": "retake", "q3-white2": "retake",
        **{f"g-{d}-{t}": "page" for d in (5, 30, 200) for t in ("noon", "dusk", "night")}, **{f"far-{t}": "page" for t in ("noon", "dusk", "night")}}
CROP = {"q1-den-bare": ("page", (560, 480, 1360, 930)), "q1-den-white": ("page", (560, 480, 1360, 930)),
        "q4-white": ("retake", (300, 290, 1100, 740)), "q4-clean": ("retake", (300, 290, 1100, 740))}
for n, d in FULL.items(): Image.open(S/d/f"{n}.png").convert("RGB").resize((1600, 900), Image.LANCZOS).save(OUT/f"{n}.webp", quality=84, method=6)
for n, (d, b) in CROP.items(): Image.open(S/d/f"{n}.png").convert("RGB").crop(b).resize((1600, 900), Image.LANCZOS).save(OUT/f"{n}.webp", quality=84, method=6)
sheet = Image.new("RGB", (1600, 1350))
cells = [("retake", "plane-bare", (790, 735, 1190, 960)), ("retake", "plane-30", (790, 735, 1190, 960)), ("page", "q1-den-bare", (820, 580, 1100, 737)),
         ("page", "q1-den-white", (820, 580, 1100, 737)), ("page", "far-noon", (1140, 840, 1340, 952)), ("retake", "msp-night", (600, 330, 1400, 780))]
for k, (d, n, b) in enumerate(cells): sheet.paste(Image.open(S/d/f"{n}.png").convert("RGB").crop(b).resize((800, 450), Image.NEAREST), (800*(k % 2), 450*(k//2)))
sheet.save(OUT/"check.png")
print("total", sum(f.stat().st_size for f in OUT.glob("*.webp")), len(list(OUT.glob("*.webp"))))
