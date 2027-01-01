"""KJFK TWA Flight Center: the brief's gates for what stands under the shells: piers, windows, side wings and annexe.

Like flight_center_checks, which calls it, it reads the finished GLB alone. "brief" is docs/modelling/briefs/kjfk-flight-center.md.
"""

import numpy as np

GLASS, DOOR = "green_glass", "cove_door"
HALVES = (1, "north"), (-1, "south")


def across(model, paint, height, keep=lambda p: True):
    """How far a paint reaches at a height: the least and the greatest v at which its triangles cross that level.

    keep picks triangles by their middle."""
    faces = model.corners[model.material == model.material_named(paint)]
    faces = faces[[bool(keep(m)) for m in faces.mean(1)]]
    found = []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        one, two = faces[:, a], faces[:, b]
        cut = (one[:, 2] - height) * (two[:, 2] - height) < 0
        share = (height - one[cut, 2]) / (two[cut, 2] - one[cut, 2])
        found.append(one[cut, 1] + share * (two[cut, 1] - one[cut, 1]))
    found = np.concatenate(found)
    return (float(found.min()), float(found.max())) if len(found) else (99.0, 99.0)


def longest_run(clear):
    """How many places in a row are clear, at most."""
    best = run = 0
    for free in clear:
        run = run + 1 if free else 0
        best = max(best, run)
    return best


def measure_piers(report, probe):
    for side, half in HALVES:
        clear = lambda v, h: probe.hit((-45.0, side * v, h), (1, 0, 0), 19.0) is None
        report.at_most(f"front hole, {half}: hits of the ray at h 4.3 from u -45 to -26", int(not clear(14.2, 4.3)), 0)
        step = 0.05
        upright = [h for h in np.arange(1.5, 6.6, step) if clear(14.2, h)]
        report.near(f"front hole, {half}: width at h 4.3", step * longest_run([clear(v, 4.3) for v in np.arange(11.5, 17.5, step)]), 2.7, 0.35)
        report.near(f"front hole, {half}: its foot at v 14.2", float(min(upright, default=0)), 2.55, 0.15)
        report.at_least(f"front hole, {half}: open at v 14.2 up to the notch, at least to h", float(max(upright, default=0)), 6.0)


def panes(model, triangles):
    """How many panes a piece of glass has: only their outer faces carry a stretch of the glass picture."""
    uv = model.uvs[triangles]
    one, two = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    return int((np.abs(one[:, 0] * two[:, 1] - one[:, 1] * two[:, 0]) > 1e-7).sum()) // 2


def measure_windows(report, model, probe, parts):
    side_glass = lambda m: abs(m[1]) > 20 and m[0] < 9
    for height, wanted in ((4.6, 40.8), (15.0, 45.2)):
        low, high = across(model, GLASS, height, side_glass)
        for (_, half), found in zip(HALVES, (high, -low)):
            report.near(f"side window's corner, {half}: v at h {height:g}", found, wanted, 0.15)
    glass, count = model.material_named(GLASS), {}
    for q in parts:
        if model.material[q["triangles"][0]] != glass:
            continue
        middle = model.corners[q["triangles"]].reshape(-1, 3)
        if middle[:, 2].min() > 5 and np.ptp(middle[:, 1]) < 7 and abs(middle[:, 1]).max() < 16:
            continue  # the glass over the two panes behind a front pier, up to the skylight
        middle = (middle.min(0) + middle.max(0)) / 2
        name = (
            "front window"
            if middle[0] < -20 and abs(middle[1]) < 1
            else "rear window"
            if middle[0] > 15
            else f"side window, {'north' if middle[1] > 0 else 'south'}"
        )
        name += (
            ""
            if middle[0] > 15 or abs(middle[1]) < 1
            else " behind the pier"
            if abs(middle[1]) < 21
            else ", rear half"
            if middle[0] > -10
            else ", front half"
        )
        count[name] = count.get(name, 0) + panes(model, q["triangles"])
    sides = [
        (f"side window, {half}{part}", panes)
        for _, half in HALVES
        for part, panes in ((", rear half", 12), (", front half", 11), (" behind the pier", 3))
    ]
    for name, wanted in (*sides, ("rear window", 22), ("front window", 14)):
        report.near(f"panes: {name}", count.get(name, 0), wanted, 0)
    axis = probe.hit((-60.0, 0.0, 3.0), (1, 0, 0))
    report.near("front window: an upright stands on the axis", int(axis is not None and axis[1] == "frame_dark"), 1, 0)
    seen = lambda v, h: (found := probe.hit((60.0, v, h), (-1, 0, 0))) is not None and found[1] in (GLASS, "frame_dark")
    step = 0.02
    upright = [h for h in np.arange(1.0, 10.6, step) if seen(0.6, h)]
    report.near("rear oval: its foot", min(upright, default=0), 1.85, 0.06)
    report.near("rear oval: its head", max(upright, default=0), 10.0, 0.12)
    for side, half in HALVES:
        wide = [v for v in np.arange(18, 26, step) if seen(side * v, 4.7) and probe.hit((60.0, side * v, 4.7), (-1, 0, 0))[0][0] > 13]
        report.near(f"rear oval: half its width, {half}", max(wide, default=0), 22.2, 0.1)


def measure_wings(report, model, probe, parts):
    down = lambda u, v: probe.hit((u, v, 40.0), (0, 0, -1))
    for u, v in ((-40, 60), (-40, -60), (-20, -55), (-20, 55), (5, -50), (-10, -62)):
        found = down(u, v)
        report.near(f"wing roof at {u}, {v}", float(found[0][2]) if found else -99.0, 4.78, 0.02)
    points = model.corners.reshape(-1, 3)
    for side, half in HALVES:
        tip = points[(points[:, 0] < -56.8) & (side * points[:, 1] > 70)]
        report.near(f"fin tip, {half}: height at u -57", float(tip[:, 2].max()) if len(tip) else 0.0, 7.6, 0.1)
        edge, into = np.array([-38.75, side * 43.05]), np.array([0.929, side * 0.369])  # half-way between two of the brief's points
        for d, h in ((0.1, 3.16), (1, 3.59), (2, 4.06), (3, 4.39), (4, 4.63)):
            found = down(*(edge + d * into))
            report.near(f"canopy, {half}: top {d:g} m in from its edge", float(found[0][2]) if found else -99.0, h, 0.08)
        at = edge + 0.5 * into
        found = probe.hit((*at, 0.5), (0, 0, 1))
        report.near(f"canopy, {half}: underside of its edge", float(found[0][2]) if found else -99.0, 2.75, 0.03)
    middles = []
    for q in parts:
        doors = q["triangles"][model.material[q["triangles"]] == model.material_named(DOOR)]
        if len(doors):
            p = model.corners[doors].reshape(-1, 3)
            middles.append(((p[:, 1].min() + p[:, 1].max()) / 2, p[:, 2].max()))
    report.near("door bays", len(middles), 8, 0)
    wanted = sorted(side * v for side in (1, -1) for v in (24.8, 34.5, 43.4, 52.8))
    off = max((abs(a - b) for a, b in zip(sorted(v for v, _ in middles), wanted)), default=99.0) if len(middles) == 8 else 99.0
    report.at_most("door bays: farthest from the brief's v", float(off), 0.2)
    report.near("doors: height", float(np.mean([h for _, h in middles])) if middles else 0.0, 2.4, 0.01)


def measure_base(report, model, probe, parts):
    measure_piers(report, probe)
    measure_windows(report, model, probe, parts)
    measure_wings(report, model, probe, parts)
