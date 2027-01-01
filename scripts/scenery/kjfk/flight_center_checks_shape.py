"""KJFK TWA Flight Center: the gates for the shapes the art director's review asked to be mended, on the finished GLB.

Like flight_center_checks, which calls it, it reads the file alone; where a line runs it takes from the brief's figures in the parts' own modules.
"brief" is docs/modelling/briefs/kjfk-flight-center.md.
"""

import numpy as np
from kjfk import flight_center_glass as glass
from kjfk import flight_center_piers as piers
from kjfk import flight_center_shells as shells
from kjfk import flight_center_skin as skin
from kjfk import flight_center_tubes as tubes
from kjfk import flight_center_wings as wings

HALVES = (1, "north"), (-1, "south")
NOTCH_BEGINS = 3.0  # metres: a slope is judged from where the level plate has rounded into it to so far before the notch
FOLLOWED = 7.0, 8.0  # how high the front and the rear pier's edge before the glass runs before it goes into the shell
NOTICED = 0.7  # degrees: a turn to and fro smaller than this shows in no light


def _unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def _angle(a, b):
    return np.degrees(np.arccos(np.clip((a * b).sum(-1), -1, 1)))


def section(corners, level):
    """The pieces in which triangles cross a height, each as two places seen from above."""
    a, b = corners, np.roll(corners, -1, axis=1)
    cut = (a[..., 2] < level) != (b[..., 2] < level)
    whole = cut.sum(1) == 2
    a, b, cut = a[whole], b[whole], cut[whole]
    share = (level - a[..., 2]) / np.where(cut, b[..., 2] - a[..., 2], 1)
    places = a[..., :2] + share[..., None] * (b[..., :2] - a[..., :2])
    return places[cut].reshape(-1, 2, 2)


def off_pieces(p, pieces):
    """How far a place is from the nearest of some pieces of line."""
    a, way = pieces[:, 0], pieces[:, 1] - pieces[:, 0]
    share = np.clip(((p - a) * way).sum(1) / np.maximum((way**2).sum(1), 1e-12), 0, 1)
    return float(np.linalg.norm(p - a - share[:, None] * way, axis=1).min())


def part_of(found, parts):
    """The shape a ray has met."""
    return next((q for q in parts if found and found[2] in q["triangles"]), None)


# ---------------------------------------------------------------- the slopes beside the slots
def measure_slopes(report, model):
    """Along each row of points on a slope the shading turns little from point to point and never to and fro."""
    roof = skin.Roof()
    lines, ring, _ = shells.edge_ring(roof)
    white = model.corners[model.material == model.material_named("shell_white")]
    lean = model.normals[model.material == model.material_named("shell_white")]
    up = np.cross(white[:, 1] - white[:, 0], white[:, 2] - white[:, 0])[:, 2] > 1e-9
    points, normals = white[up].reshape(-1, 3), lean[up].reshape(-1, 3)
    names, slots = ("rear shell", "side shell, rear slot", "side shell, front slot", "front shell"), (roof.rear_slot, roof.rear_slot, roof.front_slot)
    edges = [lines[number][1] for number in (1, 3, 6, 8)]
    for name, slot, rows, edge in zip(names, (*slots, roof.front_slot), shells.slope_rows(roof, lines, ring), edges):
        along = np.sort((edge - slot.start) @ slot.way)
        end = along[-1] - NOTCH_BEGINS
        foot = rows[2]
        s = (foot - slot.start) @ slot.way
        lip = roof.slope_foot(slot, name.split()[0], s)
        falls = np.flatnonzero((np.diff(lip) < -0.02) & (s[1:] > 20))  # from there on the rim's lip cuts the slope off
        cut = min(end, s[falls[0]] - 0.4) if len(falls) else end
        for side, half in HALVES:
            turns, back, wide, missed = 0.0, 0, 0.0, 0
            for number, row in enumerate([edge[np.argsort((edge - slot.start) @ slot.way)], *rows]):
                place = (row - slot.start) @ slot.way
                judged = (roof.off_plate(row) > skin.PLATE_ROUND) & (row[:, 1] > skin.FOLD) & (place < (end if number < 3 else cut))
                row = row[judged] * [1, side]
                gap = np.linalg.norm(points[None, :, :2] - row[:, None], axis=2)
                nearest = gap.argmin(1)
                missed += int((gap[np.arange(len(row)), nearest] > 2e-3).sum())
                seen = _unit(normals[nearest])
                turn, change = _angle(seen[1:], seen[:-1]), np.diff(seen, axis=0)
                turns = max(turns, float(turn.max()))
                back += int((((change[1:] * change[:-1]).sum(1) < 0) & (np.minimum(turn[1:], turn[:-1]) > NOTICED)).sum())
                wide = max(wide, float(np.linalg.norm(np.diff(row, axis=0), axis=1).max()))
                if number == 0:
                    found = points[nearest]
                    t = (place[judged] - end / 2) / end
                    across = np.abs(slot.across(found[:, :2] * [1, side]))
                    off = max(np.abs(np.polyval(np.polyfit(t, q, 7), t) - q).max() for q in (found[:, 2], across))
                    report.at_most(f"slope, {name}, {half}: its edge at the glass from a smooth curve", float(off), 0.02)
            report.at_most(f"slope, {name}, {half}: degrees its shading turns from point to point along a row", turns, 4.0)
            report.at_most(f"slope, {name}, {half}: places where it turns to and fro by over {NOTICED} degrees", back, 0)
            report.at_most(f"slope, {name}, {half}: metres between the points of a row", wide, 1.2)
            report.at_most(f"slope, {name}, {half}: points of the rows that are no corner of the mesh", missed, 0)


def measure_over_shells(report, model):
    """Nothing of piers, wall or glass comes out on top of the thin shells."""
    kept = np.isin(model.material, [model.material_named(name) for name in ("plaster", "frame_dark", "green_glass")])
    faces = model.corners[kept]
    faces = faces[faces[..., 2].max(1) > 5]
    share = np.array([(a, b, 1 - a - b) for a in np.linspace(0, 1, 5) for b in np.linspace(0, 1, 5) if a + b < 1.001])
    places = np.einsum("kj,ijl->ikl", share, faces).reshape(-1, 3)
    places[:, 1] = np.abs(places[:, 1])
    roof = skin.Roof()
    places = places[np.minimum(np.abs(roof.front_slot.across(places[:, :2])), np.abs(roof.rear_slot.across(places[:, :2]))) > skin.SLOT_HALF + 0.02]
    ring = shells.edge_ring(roof)[1]
    inside = np.concatenate([shells.within(part, ring) for part in np.array_split(places[:, :2], len(places) // 4000 + 1)])
    over = places[inside, 2] - roof.heights(places[inside, :2])[0]
    worst = over.argmax()
    report.at_most(f"highest thing over the shells' top, at {places[inside][worst].round(1).tolist()}", float(over[worst]), 0.0)


# ---------------------------------------------------------------- the tubes' columns and collars
def measure_columns(report, model, parts):
    for tube in tubes.TUBES:
        line = tubes.Line(tube)
        for number, along in enumerate(tube.columns):
            at = line.start + along * line.way
            mine = [q for q in parts if _middle(model, q, at) < 0.3 and abs(model.corners[q["triangles"]][..., 2].min() - tubes.SKIRT) < 0.01]
            corners = model.corners[mine[0]["triangles"]] if mine else np.zeros((1, 3, 3))
            high = line.under(along, 0.0)

            def cut(level, corners=corners, at=at, line=line):
                p = section(corners, level).reshape(-1, 2) - at
                if not len(p):
                    return 0.0, 0.0, 0.0
                x, y = p @ line.way, p @ line.left
                corner = [np.hypot(x - a, y - b).min() for a in (x.min(), x.max()) for b in (y.min(), y.max())]
                return float(np.ptp(x)), float(np.ptp(y)), float(max(corner))

            name, levels = f"{tube.name}, column at {along:g} m", np.linspace(0.02, high - 0.25, 9)
            found = np.array([cut(level) for level in levels])
            report.near(f"{name}: along the tube at the ground", found[0, 0], 0.50, 0.05)
            report.near(f"{name}: across it at the ground", found[0, 1], tube.foot, 0.05)
            head = corners.reshape(-1, 3)[:, :2] - at
            report.near(f"{name}: along the tube at its underside", float(np.ptp(head @ line.way)), tube.heads[number], 0.05)
            report.near(f"{name}: across it at its underside", float(np.ptp(head @ line.left)), tube.head_wide, 0.05)
            report.at_most(f"{name}: how far a corner is cut off, at nine heights", found[:, 2].max(), 0.02)
            steps = np.diff(found[:, :2], axis=0)
            report.at_least(f"{name}: how much it opens from step to step, at least", float(steps.min()), 0)
            report.at_least(f"{name}: how much more it opens from step to step, at least", float(np.diff(steps, axis=0).min()), -0.005)


def _middle(model, part, at):
    p = model.corners[part["triangles"]].reshape(-1, 3)[:, :2]
    return float(np.linalg.norm((p.min(0) + p.max(0)) / 2 - at))


def measure_collars(report, probe):
    """Where each tube changes between narrow and wide, seen from its side."""
    for tube in tubes.TUBES:
        line = tubes.Line(tube)

        def half_wide(s, line=line, tube=tube):
            found = probe.hit(line.at(s, 9.0, float(line.top(s)) - tube.height / 2), np.append(-line.left, 0))
            return float((found[0][:2] - line.start) @ line.left) if found else 0.0

        for name, wanted, sign in (("near", tube.collars[0], 1), ("far", tube.collars[1], -1)):
            stations = wanted + sign * np.arange(-2.0, 2.0, 0.02)
            wide = np.array([half_wide(s) for s in stations])
            step = np.flatnonzero(wide > (tubes.NARROW_WIDTH + tubes.WIDTH) / 4)
            report.near(f"{tube.name}: its {name} collar", float(stations[step[0]]) if len(step) else 99.0, wanted, 0.1)
            report.near(f"{tube.name}: width outside its {name} collar", 2 * half_wide(wanted - sign * 0.5), tubes.NARROW_WIDTH, 0.05)


# ---------------------------------------------------------------- the piers
def measure_buttress(report, probe):
    one, two = (np.array(p) for p in piers.FOOT_LINE)
    along = _unit(two - one)
    out = np.array([-along[1], along[0]]) * np.sign(along[0])
    for side, half in HALVES:
        turn = np.array([1, side, 1])
        cast = lambda p, way, turn=turn: probe.hit(np.array(p) * turn, np.array(way) * turn)
        facing = lambda found, turn=turn: _facing(probe, found) * turn
        met = [cast([*(one + t * (two - one) + 3 * out), 0.01], [*-out, 0]) for t in np.linspace(0.03, 0.97, 9)]
        off = [abs((f[0][:2] * turn[:2] - one) @ out) if f else 9.0 for f in met]
        report.at_most(f"rear buttress, {half}: its foot from a straight line", max(off), 0.03)
        ramp = []
        for near, far in ((0, 1), (1, 0)):  # places on the ramp nearer to one of its flanks than to the other
            edge = [[foot + t * (np.array(back) - foot) for t in (0.1, 0.25, 0.4, 0.55)] for foot, back in zip((one, two), piers.FLANKS)]
            spots = [a + s * (b - a) for a, b in zip(edge[near], edge[far]) for s in (0.12, 0.25, 0.38)]
            ramp.append(np.array([facing(cast([*p, 3.0], [0, 0, -1])) for p in spots]))
        lost = sum(int(np.isnan(n).any(1).sum()) for n in ramp)
        report.at_most(f"rear buttress, {half}: places where a ray misses its ramp", lost, 0)
        ramp = [n[~np.isnan(n).any(1)] for n in ramp]
        flat = max(float(_angle(n, _unit(n.mean(0))).max()) for n in ramp)
        report.at_most(f"rear buttress, {half}: degrees a face of its ramp bends", flat, 0.5)
        report.near(f"rear buttress, {half}: degrees between those two faces", float(_angle(_unit(ramp[0].mean(0)), _unit(ramp[1].mean(0)))), 10, 2)
        lean = []
        for foot, back, way in ((one, piers.FLANKS[0], -along), (two, piers.FLANKS[1], along)):
            for share, h in ((0.15, 0.1), (0.35, 0.4), (0.5, 0.8)):
                found = cast([*(foot + share * (np.array(back) - foot) + 1.2 * way), h], [*-way, 0])
                lean.append(9.0 if found is None else abs(float(facing(found)[2])))
        report.at_most(f"rear buttress, {half}: how far its flanks lean", max(lean), 0.02)


def _facing(probe, found):
    if found is None:
        return np.full(3, np.nan)
    c = probe.glb.corners[found[2]]
    return _unit(np.cross(c[1] - c[0], c[2] - c[0]))


def measure_arms(report, model, probe, parts):
    """The piers' edges before the glass run in smooth curves that bend one way, and the front ones stand on four straight lines."""
    foot, count = np.array([(u, v) for v, u in piers.FRONT_FOOT]), 0
    for side, half in HALVES:
        front = part_of(probe.hit((-45.0, side * 14.3, 1.2), (1, 0, 0)), parts)
        back = part_of(probe.hit((40.0, side * 25.2, 2.2), (-1, 0, 0)), parts)
        ramp = part_of(probe.hit((13.0, side * 34.6, 9.0), (0, 0, -1)), parts)
        count += sum(len(q["triangles"]) for q in (front, back, ramp) if q)
        corners = {"front": model.corners[front["triangles"]] * [1, side, 1], "rear": model.corners[back["triangles"]] * [1, side, 1]}
        for name, pier, pick, low, high in (
            ("front pier's edge before the front window", "front", np.min, 1.1, 5.4),
            ("front pier's edge before the side window", "front", np.max, 1.1, 6.0),
            ("rear pier's edge before the side window", "rear", np.max, 4.9, 6.5),
        ):
            levels = np.arange(low, high, 0.05)
            edge = np.array([pick(section(corners[pier], level)[..., 1]) for level in levels])
            t = 2 * (levels - low) / (high - low) - 1
            curve = np.polynomial.Polynomial.fit(t, edge, 6 if high - low > 2 else 3)
            report.at_most(f"{name}, {half}: farthest from a smooth curve", float(np.abs(curve(t) - edge).max()), 0.03)
            bend = curve.deriv(2)(np.linspace(-0.95, 0.95, 60)) * (2 / (high - low)) ** 2
            other = min(bend.max(), -bend.min())
            report.at_most(f"{name}, {half}: how much it bends the other way, 1/m", max(float(other), 0.0), 0.05)
        ring = np.stack([foot, np.roll(foot, -1, axis=0)], axis=1)
        for level in (0.05, -2.0):
            places = section(corners["front"], level).reshape(-1, 2)
            off = max(*(off_pieces(p, ring) for p in places), *(off_pieces(p, section(corners["front"], level)) for p in foot))
            report.at_most(f"front pier's foot, {half}: farthest from its four straight sides at h {level:g}", off, 0.03)
    report.at_most("triangles of the four piers", count, 20_000)
    report.at_most("triangles in plaster", int((model.material == model.material_named("plaster")).sum()), 45_000)


def _off_curve(levels, places, degree):
    """How far the worst of some places lies from a smooth curve through them all."""
    t = 2 * (levels - levels[0]) / (levels[-1] - levels[0]) - 1
    return float(np.abs(np.polynomial.Polynomial.fit(t, places, degree)(t) - places).max())


def _judge_edge(report, name, levels, places, kept, reach):
    """Judges how high an edge can be followed, then how far it lies from a smooth curve: that fits any short piece of it."""
    report.at_least(f"{name} can be followed, at least to h", float(levels[kept].max(initial=0.0)), reach)
    report.at_most(f"{name}, from a smooth curve", _off_curve(levels[kept], places[kept], 4) if kept.sum() > 5 else 9.0, 0.03)


def _unbroken(kept):
    """Which of a row of levels lie before the first that is not kept."""
    return np.cumsum(~kept) == 0


def measure_foot_tones(report, probe):
    """The darkening at the ground runs on evenly from the wall under the oval to the rear pier's inner foot."""
    for side, half in HALVES:
        met = [probe.hit((40.0, side * v, 0.1), (-1, 0, 0)) for v in np.arange(18.0, 27.2, 0.1)]
        tones = np.array([_between(probe.glb, found, probe.glb.colours)[0] for found in met])
        report.at_most(f"rear pier, {half}: how much the tone at its foot jumps within 0.1 m", float(np.abs(np.diff(tones)).max()), 0.05)


def _outermost(pieces, way, near=None):
    """The place of a section that lies farthest one way, with near only among those within half a metre of it."""
    places = pieces.reshape(-1, 2)
    if near is not None:
        places = places[np.linalg.norm(places - near, axis=1) < 0.5]
    return places[(places @ way).argmax()]


def _on_glass(corners, levels):
    """v at which a pier's skin comes through the front window's glass at each height, the place nearest the axis."""
    found = []
    for level in levels:
        pieces = section(corners, level)
        off = pieces[..., 0] - glass.front_u(pieces[..., 1], level)
        cut = np.flatnonzero((off[:, 0] < 0) != (off[:, 1] < 0))
        share = off[cut, 0] / (off[cut, 0] - off[cut, 1])
        found.append((pieces[cut, 0, 1] + share * (pieces[cut, 1, 1] - pieces[cut, 0, 1])).min() if len(cut) else np.nan)
    return np.array(found)


def measure_into_shells(report, model, probe, parts):
    """The piers' edges before the glass run on into the shells without a step or a kink, and the rear pier's inner foot has an even back."""
    under = piers.Shells(skin.Roof()).under
    for side, half in HALVES:
        front = part_of(probe.hit((-45.0, side * 14.3, 1.2), (1, 0, 0)), parts)
        rear = part_of(probe.hit((40.0, side * 25.2, 2.2), (-1, 0, 0)), parts)
        front, rear = (model.corners[q["triangles"]] * [1, side, 1] for q in (front, rear))
        levels = np.arange(5.7, 7.6, 0.05)  # below them the pier's outermost edge is the one before the glass, which measure_arms has judged
        edge = _on_glass(front, levels)
        below = under(np.column_stack([glass.front_u(edge, levels), edge, levels])) - levels
        kept = _unbroken(~np.isnan(edge) & (np.nan_to_num(below) > 0.05))
        _judge_edge(report, f"front pier, {half}: its line on the front glass up to the shell", levels, edge, kept, FOLLOWED[0])
        levels = np.arange(4.9, 8.8, 0.05)
        places = np.array([_outermost(section(rear, level), np.array([0.0, 1.0])) for level in levels])
        kept = _unbroken(under(np.column_stack([places, levels])) - levels > 0.05)
        _judge_edge(report, f"rear pier, {half}: its edge before the side window up to the shell", levels, places[:, 1], kept, FOLLOWED[1])
        levels, way = np.arange(0.02, 1.4, 0.04), _unit(np.subtract(piers.RIDGE[0][:0:-1], piers.RIDGE[2][:0:-1]))
        ridge = np.column_stack([np.interp(levels, *zip(*((h, row[k]) for h, *row in piers.RIDGE))) for k in (1, 0)])
        places = np.array([_outermost(section(rear, level), way, back) @ way for level, back in zip(levels, ridge)])
        run = np.linalg.norm(np.subtract(piers.RIDGE[0][1:], piers.RIDGE[2][1:]))
        flat = piers.RIDGE[2][0] / np.hypot(run, piers.RIDGE[2][0])  # that back falls away, and what counts is the distance square to it
        report.at_most(f"rear pier, {half}: the back of its inner foot, from a smooth curve", flat * _off_curve(levels, places, 4), 0.03)


# ---------------------------------------------------------------- the wings
def measure_edges(report, model):
    """The rear edges: one curve near the brief's points where the building has one, and its corners where it has those."""
    walls = model.corners[model.material == model.material_named("plaster")]
    for runs, (side, half) in zip((wings.NORTH_REAR, wings.SOUTH_REAR), HALVES):
        pieces = section(walls, 2.0) * [1, side]
        smooth = [p for even, points in runs if even for p in points]
        sharp = [p for even, points in runs if not even for p in points[1:-1]]
        for name, places, most in (("curves", smooth[1:], 0.10), ("corners", sharp, 0.03)):
            if places:
                off = [(off_pieces(np.array(p), pieces), p) for p in places]
                report.at_most(f"rear edge, {half} wing: {name}, farthest of the brief's points, {max(off)[1]}", max(off)[0], most)
        near = np.vstack([wings.fair(points) for even, points in runs if even])
        middles = pieces.mean(1)
        on = np.linalg.norm(middles[:, None] - near[None], axis=2).min(1) < 1.3
        on &= np.array([off_pieces(m, np.stack([near[:-1], near[1:]], axis=1)) < 0.03 for m in middles])
        report.at_most(f"rear edge, {half} wing: longest piece of its curves", float(np.linalg.norm(np.diff(pieces[on], axis=1), axis=2).max()), 2.5)


def measure_fins(report, model, probe, parts):
    for runs, (side, half) in zip((wings.NORTH_REAR, wings.SOUTH_REAR), HALVES):
        _, line, _ = wings.parted_rear(runs)
        way = _unit(np.gradient(line, axis=0))
        inside = line + 0.12 * np.column_stack([-way[:, 1], way[:, 0]])
        inside = inside if inside[len(line) // 2, 1] < line[len(line) // 2, 1] else 2 * line - inside
        order = np.argsort(inside[:, 0])
        top = lambda u, rows=inside[order], side=side: probe.hit((u, side * np.interp(u, *rows.T), 40.0), (0, 0, -1))
        levels = np.array([(u, top(u)[0][2]) for u in np.arange(-56.6, -45.95, 0.5)])
        wanted = np.interp(levels[:, 0], *zip(*wings.FIN_TOP))
        report.at_most(f"fin, {half}: top of its rear wall, farthest from the brief's line", float(np.abs(levels[:, 1] - wanted).max()), 0.06)
        report.at_most(f"fin, {half}: how far that line bulges upward", float(-np.diff(levels[:, 1], n=2).min()), 0.02)
        fin = part_of(top(-55.0), parts)
        outline = section(model.corners[fin["triangles"]], 3.0) * [1, side]
        end = outline[..., 0].min()
        near, far = (np.sort(_across(outline, end + d))[[0, -1]] for d in (0.3, 0.6))
        corners = 2 * near - far  # where its two walls would meet the end without the rounding
        report.near(f"fin, {half}: width of its end between its walls' lines", float(np.ptp(corners)), wings.FIN_WIDE, 0.1)
        tip = np.array([end, corners.mean()])
        free = [u for u in np.arange(end + 0.3, -52, 0.02) if (f := probe.hit((u, side * 60.0, 2.9), (0, side, 0))) and f[1] == "shell_white"]
        meets = probe.hit((free[0], side * 60.0, 2.9), (0, side, 0))[0] if free else np.zeros(3)
        report.near(f"fin, {half}: how far behind its tip the canopy meets it", float(np.linalg.norm(meets[:2] * [1, side] - tip)), 2.4, 0.5)


def measure_fin_joints(report, probe):
    """No line shows where a fin takes over the wing's rear wall: the shading runs on across it."""
    for runs, (side, half) in zip((wings.NORTH_REAR, wings.SOUTH_REAR), HALVES):
        _, line, square = wings.parted_rear(runs)
        out = square * np.sign(square[1])
        along = np.array([-out[1], out[0]])
        seen = []
        for step in (-0.05, 0.05):
            place = line[1] + step * along
            found = probe.hit((*((place + 2 * out) * [1, side]), 2.0), (*(-out * [1, side]), 0))
            seen.append(_unit(_between(probe.glb, found, probe.glb.normals)))
        report.at_most(f"fin, {half}: degrees its shading turns where it meets the wing's wall", float(_angle(*seen)), 2.0)


def _between(model, found, values):
    """What some values at the triangles' corners give where a ray has met one."""
    share = np.linalg.lstsq(model.corners[found[2]].T, np.array(found[0]), rcond=None)[0]
    return share @ values[found[2]]


def _across(pieces, u):
    a, b = pieces[:, 0], pieces[:, 1]
    cut = (a[:, 0] < u) != (b[:, 0] < u)
    return a[cut, 1] + (u - a[cut, 0]) / (b[cut, 0] - a[cut, 0]) * (b[cut, 1] - a[cut, 1])


# ---------------------------------------------------------------- front notch and hole, band round the oval
def measure_notch(report, probe):
    slot = skin.Slot(skin.FRONT_SLOT, (0, -1))
    for side, half in HALVES:
        eye, dark, seen, deep = np.array([-68.0, side * 14.2, 1.7]), 0, 0, 0.0
        for v in np.arange(12.6, 16.0, 0.1):
            for h in np.arange(2.9, 7.0, 0.1):
                found = probe.hit(eye, np.array([-28.6, side * v, h]) - eye)
                if found and found[0][0] < -27.6:
                    continue  # the pier or a shell
                deep = max(deep, found[0][0] - glass.front_u(abs(found[0][1]), found[0][2]) if found else 99.0)
                seen += 1
                dark += found is not None and found[1] == "frame_dark"
        report.at_least(f"front hole, {half}: rays through it", seen, 200)
        report.at_most(f"front hole, {half}: how far behind the front window's face a ray through it gets", deep, 0.1)
        report.at_most(f"front hole, {half}: share that meets something black, its bars", dark / max(seen, 1), 0.16)
        u, v = slot.at(33.0)
        levels = np.arange(6.0, 7.6, 0.005)
        met = [probe.hit((-45.0, side * v, h), (1, 0, 0)) for h in levels]
        cap = [h for h, f in zip(levels, met) if f and f[1] == "plaster" and f[0][0] < u + 1.0 and f[0][0] > u - 1.5]
        report.near(f"front notch, {half}: height of the skylight's end", 0.005 * len(cap), 0.15, 0.03)


def measure_band(report, probe):
    paint = lambda v, h: (f := probe.hit((60.0, v, h), (-1, 0, 0))) and f[1]
    step = 0.005
    for name, places in (
        ("foot", [(0.6, h) for h in np.arange(1.7, 2.4, step)]),
        ("head", [(0.6, h) for h in np.arange(9.5, 10.3, step)]),
        ("north end", [(v, 4.7) for v in np.arange(21.6, 22.6, step)]),
        ("south end", [(-v, 4.7) for v in np.arange(21.6, 22.6, step)]),
    ):
        wide = step * sum(paint(*p) == "frame_dark" for p in places)
        report.near(f"dark band round the oval: width at its {name}", wide, glass.BAND_WIDE, 0.03)


def measure_rear_notch(report, probe):
    """No ray finds a way into the hall between the side window's last panes, the rear pier and the wing's roof."""
    roof = piers.Shells(skin.Roof())
    foot = np.array([line.low[:2] for line in glass.side_lines(roof, glass.REAR_HALF)])
    foot = foot[np.argsort(foot[:, 0])]
    for side, half in HALVES:
        inside = []
        for eye in ((29.0, 41.0, 13.0), (20.0, 48.0, 8.0), (6.0, 60.0, 6.5), (30.0, 34.0, 9.0)):
            for u in np.arange(4.0, 11.0, 0.1):
                for h in np.arange(4.65, 7.0, 0.1):
                    v = float(np.interp(u, *foot.T))
                    way = np.array([u, v, h]) - eye
                    found = probe.hit(np.array(eye) * [1, side, 1], way * [1, side, 1])
                    p = found[0] * [1, side, 1] if found else np.array([0.0, 0.0, 0.0])
                    if p[2] < 4.8 and found:
                        continue  # the wing's roof, or a wall under it
                    if p[1] < float(np.interp(p[0], *foot.T)) - 1.2 and p[0] < 8.0:
                        inside.append([round(float(x), 1) for x in (u, v, h)])
        report.at_most(f"rear notch, {half}: rays that find a gap into the hall, first at {inside[:2]}", len(inside), 0)


def measure_shape(report, model, probe, parts):
    measure_rear_notch(report, probe)
    measure_slopes(report, model)
    measure_over_shells(report, model)
    measure_columns(report, model, parts)
    measure_collars(report, probe)
    measure_buttress(report, probe)
    measure_arms(report, model, probe, parts)
    measure_into_shells(report, model, probe, parts)
    measure_foot_tones(report, probe)
    measure_edges(report, model)
    measure_fins(report, model, probe, parts)
    measure_fin_joints(report, probe)
    measure_notch(report, probe)
    measure_band(report, probe)
