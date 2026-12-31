"""Paints runways and taxiways as if cleared into the white still, from the bare still and the pavement mask."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
S = Path(__file__).resolve().parent.parent / "stills" / "page"
load = lambda n: np.asarray(Image.open(S / f"{n}.png").convert("RGB"), dtype=np.float32)
white, bare, nob, mask = (load(n) for n in ("q2-white", "q2-bare", "q2-bare-nob", "q2-mask"))
blur = lambda a, r: np.asarray(Image.fromarray(np.clip(a*255, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), dtype=np.float32)/255
# Pixels a building covers keep the app's own snow; its shadow only darkens the pavement, alike in every channel.
ratio = (bare+4)/(nob+4)
shade = (ratio.max(axis=2) < .85) & (ratio.max(axis=2)-ratio.min(axis=2) < .12)
covered = ((np.abs(bare-nob).max(axis=2) > 10) & ~shade).astype(np.float32)
roof = np.median(bare[960:1060, 100:500].reshape(-1, 3), axis=0)
covered = np.maximum(covered, (np.abs(bare-roof).max(axis=2) < 7) & (np.abs(bare-nob).max(axis=2) > 0)).astype(np.float32)
covered = (blur(covered, 2) > .4).astype(np.float32)
pave = blur((mask[..., 0] > 128).astype(np.float32), .8)
inner = blur((mask[..., 0] > 128).astype(np.float32), 3)
rng = np.random.default_rng(3)
left = .06 + .5*np.clip(1-inner, 0, 1)
left = np.where(shade, 0, left)
share = pave*(1-covered)*(1-np.clip(left, 0, .8))
out = white*(1-share[..., None]) + bare*.86*share[..., None]
Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(S / "q2-cleared.png")
print("pavement share", round(float(pave.mean()), 3), "covered", round(float(covered.mean()), 3))
