"""The pose a converted model stands in.

A converted model is drawn without its animations playing, so each animated node takes one key of its
clip: the first, or the rotation key nearest to none, with wing flex leaving the bones of the skins
alone. A nose wheel steering clip then takes the one time at which the wheel is straight, and a control
surface the time at which it is not deflected. A clip that cannot be measured or read keeps that first
pose.
"""

import math
import re
import struct
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

SURFACE_WORDS = ('aileron', 'elevator', 'rudder')
# The 777's flaperon, which is neutral at the start of its clip
FLAPERON_CLIP = 'inner_aileron'
# The names of the clips that steer the nose wheel, by the whole name, as the app tells them
NOSE_STEERING_CLIP_PATTERN = re.compile(
    r'(?:custom_anim_C_WHEEL_LR|c_wheel|c_wheel_key|GEAR_STEER|GEAR_Steering|center_gear_steer|front_gear_steer'
    r'|nose_steer|nose_steering|Steering|custom_anim_GEAR_CENTER_STEER_ANGLE)(?:_\d+)*',
    re.IGNORECASE | re.ASCII,
)
# The A340-500 and -600 are neutral at three quarters of their aileron clips; other aircraft use the same clip names
A340_AILERON_CLIPS = ('l_aileron_key', 'r_aileron_key')
A340_FILE_PREFIXES = ('TFS_Airbus_A340-500', 'TFS_Airbus_A340-600')
# A surface tilted less than this, in degrees, at an end of its elevator clip is level there
LEVEL_PITCH = 8.0
# An elevator that only droops is neutral at an end even where the tail's own shape leaves its middle a few degrees more level, so this is not small
MIDDLE_OVERRULES_END_BY = 4.0
# A key this share of the clip's time ahead of a moment is at it: key times are 32-bit floats
TIME_TOLERANCE = 1e-6
# Fewer distinct points than this say nothing about how a surface lies
FEWEST_POINTS = 6
# A rotation within this angle of none, in radians (5 degrees), is the neutral key of a steering clip
NEAR_IDENTITY = 0.087
# A channel of a steering clip that turns this far, in degrees, goes all the way round and is straight where it starts
FULL_TURN_DEG = 300.0
# One that turns this far and less than all the way round is a piston, which says nothing about where straight is
PISTON_TURN_DEG = 200.0
# From this turn between two keys on, in degrees, the shortest way round no longer tells the direction
AMBIGUOUS_STEP_DEG = 170.0
# A channel that turns less than this in all, in degrees, does not steer
LEAST_STEERING_DEG = 5.0
# A step smaller than this, in degrees, is a held key: rounding alone turns a repeated key by less
HELD_STEP_DEG = 0.05
# Two turns that differ by no more than this, in degrees, are even
EVEN_DEG = 1.0

FLOAT = 5126
COMPONENT_TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, FLOAT: np.float32}
NORMALIZED_LIMITS = {5120: 127.0, 5121: 255.0, 5122: 32767.0, 5123: 65535.0}
COMPONENT_COUNTS = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}
VALUE_FORMATS = {'translation': '<3f', 'rotation': '<4f', 'scale': '<3f'}


@dataclass(frozen=True)
class _Source:
    """The document the surfaces are posed in, its surface clips, and what tells one aircraft from another."""

    gltf: dict
    bin_data: bytearray
    name: str
    parents: dict[int, int]
    surfaces: list[dict]


def bake_poses(gltf: dict, bin_data: bytearray, gltf_name: str, skin_joints: set[int], warn: Callable[[str], None]) -> None:
    """Write the pose of every clip into the nodes it moves. The animations stay in the document.

    Args:
        gltf: The glTF document, its nodes changed in place.
        bin_data: The document's one buffer.
        gltf_name: The file name of the glTF, which tells the A340-500 and -600 from other aircraft.
        skin_joints: The joints of the skins the source had.
        warn: Prints a conversion warning.
    """
    if 'animations' not in gltf or 'accessors' not in gltf or 'bufferViews' not in gltf:
        return
    if gltf['animations']:
        print(f"  Baking {len(gltf['animations'])} animations into static transforms")
    for clip in gltf['animations']:
        flexes = 'wingflex' in clip.get('name', '').lower()
        _pose_first_keys(gltf, bin_data, clip, skin_joints if flexes else set(), warn)
    parents = {child: index for index, node in enumerate(gltf.get('nodes', [])) for child in node.get('children', [])}
    surfaces = [clip for clip in gltf['animations'] if _is_surface(clip.get('name', ''))]
    source = _Source(gltf, bin_data, gltf_name, parents, surfaces)
    for clip in gltf['animations']:
        if NOSE_STEERING_CLIP_PATTERN.fullmatch(clip.get('name', '')):
            _pose_steering(source, clip, warn)
    _pose_surfaces(source, warn)


def _is_surface(clip_name: str) -> bool:
    """Whether the clip moves a rudder, elevator or aileron, trim tabs included; spoilers are none of them."""
    name = clip_name.lower()
    return 'spoiler' not in name and any(word in name for word in SURFACE_WORDS)


def _pose_first_keys(gltf: dict, bin_data: bytearray, clip: dict, skipped: set[int], warn: Callable[[str], None]) -> None:
    """Give each node the clip moves, the skipped ones aside, its first key, or a rotation's near-identity key.

    A key that is not finite leaves its node as it is, with one warning for the clip.
    """
    not_finite = False
    for channel in clip.get('channels', []):
        node, path = channel['target']['node'], channel['target']['path']
        if node in skipped or path not in VALUE_FORMATS:
            continue
        output = gltf['accessors'][clip['samplers'][channel['sampler']]['output']]
        if not output['count']:
            continue
        offset = gltf['bufferViews'][output['bufferView']].get('byteOffset', 0) + output.get('byteOffset', 0)
        key = _neutral_key(bin_data, offset, output['count']) if path == 'rotation' else 0
        size = struct.calcsize(VALUE_FORMATS[path])
        value = list(struct.unpack_from(VALUE_FORMATS[path], bin_data, offset + key * size))
        if all(map(math.isfinite, value)):
            gltf['nodes'][node][path] = value
        else:
            not_finite = True
    if not_finite:
        warn(f"clip {clip.get('name', '')!r} has a key that is not finite; the nodes it would give one stay as they are")


def _neutral_key(bin_data: bytearray, offset: int, count: int) -> int:
    """The rotation key nearest to no rotation, when it is near enough to be a steering clip's neutral; else the first."""
    if count < 2:
        return 0
    angles = []
    for index in range(count):
        key = struct.unpack_from('<4f', bin_data, offset + index * 16)
        finite = all(map(math.isfinite, key))
        angles.append(2 * math.acos(max(-1.0, min(1.0, key[3]))) if finite else math.inf)
    best = angles.index(min(angles))
    return best if angles[best] < NEAR_IDENTITY else 0


def _pose_steering(source: _Source, clip: dict, warn: Callable[[str], None]) -> None:
    """Pose every node of a steering clip at the one time at which the wheel is straight.

    A clip that tells no such time leaves its nodes as they are, and so does one that cannot be read,
    with a warning.
    """
    try:
        time = _straight_time(source, clip)
        if time is None:
            return
        values = []
        for channel in clip.get('channels', []):
            node, path = channel['target']['node'], channel['target']['path']
            if path in VALUE_FORMATS:
                sampler = clip['samplers'][channel['sampler']]
                values.append((node, path, _value_at(source, sampler, path, _share_at(source, sampler, time))))
    except (KeyError, IndexError, ValueError) as error:
        warn(f"steering clip {clip.get('name', '')!r} cannot be read ({type(error).__name__}: {error}); "
             "its nodes keep the pose they have")
        return
    for node, path, value in values:
        if value is not None:
            source.gltf['nodes'][node][path] = value


def _straight_time(source: _Source, clip: dict) -> float | None:
    """The clip time at which the wheel is straight, from the rotation channel that turns the widest, pistons aside.

    Returns None when no channel tells it.

    Raises:
        ValueError: When a channel's keys or times are not finite.
    """
    rotations = [channel for channel in clip.get('channels', []) if channel['target']['path'] == 'rotation']
    measured = [_measure(source, clip['samplers'][channel['sampler']]) for channel in rotations]
    candidates = [found for found in measured if found and not PISTON_TURN_DEG <= found[0] < FULL_TURN_DEG]
    if not candidates:
        return None
    span, times, angles = max(candidates, key=lambda found: found[0])
    return float(times[0]) if span >= FULL_TURN_DEG else _middle_time(times, angles)


def _measure(source: _Source, sampler: dict) -> tuple[float, np.ndarray, np.ndarray] | None:
    """How far a rotation channel turns, with its key times and angles; None when that cannot be told.

    Raises:
        ValueError: When a key or time is not finite.
    """
    times, values = _keys(source, sampler)
    if not (np.isfinite(times).all() and np.isfinite(values).all()):
        raise ValueError('a key or time of a rotation is not finite')
    angles = _turns(values)
    return None if angles is None else (float(np.ptp(angles)), times, angles)


def _turns(keys: np.ndarray) -> np.ndarray | None:
    """The angle in degrees at each rotation key against the first, added up from key to key.

    Steps about the axis of the largest one count as positive, and against it as negative. Returns None
    for fewer than two keys, and when a step is too near a half turn to have a direction.
    """
    steps = [_step(_unit(first), _unit(second)) for first, second in zip(keys, keys[1:])]
    if not steps or any(degrees >= AMBIGUOUS_STEP_DEG for degrees, _ in steps):
        return None
    reference = max(steps, key=lambda step: step[0])[1]
    return np.cumsum([0.0] + [degrees if axis @ reference >= 0 else -degrees for degrees, axis in steps])


def _step(first: np.ndarray, second: np.ndarray) -> tuple[float, np.ndarray]:
    """The shortest rotation that leads from one quaternion to another: its angle in degrees and its axis."""
    back, forth = -first[:3], second[:3]
    w = second[3] * first[3] - forth @ back
    axis = second[3] * back + first[3] * forth + np.cross(forth, back)
    degrees = math.degrees(2 * math.atan2(float(np.linalg.norm(axis)), abs(float(w))))
    return degrees, -axis if w < 0 else axis


def _widest_sweep(angles: np.ndarray) -> tuple[int, int]:
    """The first and last key of the run that turns one way the farthest, the first of even ones.

    Held keys count within a run and are left out at its ends.
    """
    widest, start, way = (0, 0), 0, 0.0
    for index in range(1, len(angles)):
        step = angles[index] - angles[index - 1]
        if abs(step) < HELD_STEP_DEG:
            continue
        if np.sign(step) != way:
            start = index - 1
        way = np.sign(step)
        if start == widest[0] or abs(angles[index] - angles[start]) > abs(angles[widest[1]] - angles[widest[0]]) + EVEN_DEG:
            widest = (start, index)
    return widest


def _middle_time(times: np.ndarray, angles: np.ndarray) -> float | None:
    """The time of the middle key of the widest sweep, or between its two middle keys when that leaves even sides.

    Returns None for a sweep too small to steer, and for one whose two middle keys leave uneven sides.
    """
    first, last = _widest_sweep(angles)
    if abs(angles[last] - angles[first]) < LEAST_STEERING_DEG:
        return None
    before, after = (first + last) // 2, (first + last + 1) // 2
    degrees = (angles[before] + angles[after]) / 2
    if before != after and abs(angles[first] + angles[last] - 2 * degrees) > EVEN_DEG:
        return None
    return float((times[before] + times[after]) / 2)


def _share_at(source: _Source, sampler: dict, time: float) -> float:
    """The share of a sampler's own time at which a clip time falls, its ends for a time outside them."""
    times, _ = _keys(source, sampler)
    if not len(times) or times[-1] == times[0]:
        return 0.0
    return float(np.clip((time - times[0]) / (times[-1] - times[0]), 0.0, 1.0))


def _pose_surfaces(source: _Source, warn: Callable[[str], None]) -> None:
    """Give each node of the surface clips its value at the time its surface is neutral.

    Nodes are settled from parent to child, so a surface is measured with what it hangs on at neutral
    and what hangs on it at its first key, whatever order the clips are listed in.
    """
    levels: dict[int, dict[int, set[int]]] = {}
    for index, clip in enumerate(source.surfaces):
        for channel in clip.get('channels', []):
            node = channel['target']['node']
            levels.setdefault(len(_ancestors(source, node)), {}).setdefault(index, set()).add(node)
    failed: set[int] = set()
    for depth in sorted(levels):
        for index, nodes in levels[depth].items():
            if index not in failed and not _settle(source, source.surfaces[index], nodes, warn):
                failed.add(index)


def _settle(source: _Source, clip: dict, nodes: set[int], warn: Callable[[str], None]) -> bool:
    """Pose these nodes of one clip; False, with a warning and the nodes as they were, when its data cannot be used."""
    try:
        shares = {node: _neutral_share(source, clip, node) for node in nodes}
        values = []
        for channel in clip.get('channels', []):
            node, path = channel['target']['node'], channel['target']['path']
            if node in nodes and path in VALUE_FORMATS:
                values.append((node, path, _value_at(source, clip['samplers'][channel['sampler']], path, shares[node])))
    except (KeyError, IndexError, ValueError, np.linalg.LinAlgError) as error:
        warn(f"surface clip {clip.get('name', '')!r} cannot be measured or read ({type(error).__name__}: {error}); "
             "its surfaces keep their first key")
        return False
    for node, path, value in values:
        if value is not None:
            source.gltf['nodes'][node][path] = value
    return True


def _neutral_share(source: _Source, clip: dict, node: int) -> float:
    """The share of the clip's time at which the surface of this node is neutral."""
    name = clip.get('name', '')
    if 'elevator' in name.lower():
        return _elevator_share(source, clip, node)
    if name == FLAPERON_CLIP:
        return 0.0
    if name in A340_AILERON_CLIPS and source.name.startswith(A340_FILE_PREFIXES):
        return 0.75
    return 0.5


def _elevator_share(source: _Source, clip: dict, node: int) -> float:
    """Many elevator clips only droop, so a node is neutral at its more level end, when that end is level.

    A clip that moves both ways is neutral in the middle, which is then far more level than either end.
    """
    start, middle, end = (_pitch_at(source, clip, node, share) for share in (0.0, 0.5, 1.0))
    if middle is None:
        return 0.5
    ends = [(pitch, share) for pitch, share in ((start, 0.0), (end, 1.0)) if pitch is not None]
    if not ends:
        return 0.5
    pitch, share = min(ends)
    return share if pitch < LEVEL_PITCH and pitch - middle <= MIDDLE_OVERRULES_END_BY else 0.5


def _pitch_at(source: _Source, clip: dict, node: int, share: float) -> float | None:
    """How far the surface under `node` is from level with the clip at `share`, what it hangs on left as it stands.

    What another surface clip moves below the node, a trim tab say, is no part of the surface, unless
    nothing that can be measured is left without it.
    """
    nodes = _nodes_at(source, clip, share, set(_ancestors(source, node)))
    others = {channel['target']['node'] for other in source.surfaces if other is not clip for channel in other.get('channels', [])}
    pitch = _pitch(_points_under(source, nodes, node, others - {node}))
    return pitch if pitch is not None else _pitch(_points_under(source, nodes, node, set()))


def _nodes_at(source: _Source, clip: dict, share: float, left_out: set[int]) -> list[dict]:
    """The nodes of the document as the clip puts them at a share of its time, those in `left_out` as they stand."""
    nodes = list(source.gltf['nodes'])
    for channel in clip.get('channels', []):
        target, path = channel['target']['node'], channel['target']['path']
        if target not in left_out and path in VALUE_FORMATS:
            value = _value_at(source, clip['samplers'][channel['sampler']], path, share)
            if value is not None:
                nodes[target] = {**nodes[target], path: value}
    return nodes


def joint_motions(gltf: dict, bin_data: bytearray, clip: dict, share: float, skin: dict) -> np.ndarray:
    """How a clip moves each joint of a skin from its start to a share of its time.

    Args:
        gltf: The glTF document.
        bin_data: The document's one buffer.
        clip: The animation.
        share: The share of the clip's time, from 0 to 1.
        skin: The skin; its vertices are in the frame of the parent of its skeleton, else of its first joint.

    Returns:
        A matrix for each joint, in the frame of the skin's vertices.

    Raises:
        KeyError, IndexError, ValueError, np.linalg.LinAlgError: When the clip or a node cannot be read or turned back.
    """
    parents = {child: index for index, node in enumerate(gltf['nodes']) for child in node.get('children', [])}
    source = _Source(gltf, bin_data, '', parents, [])
    start, end = (_nodes_at(source, clip, at, set()) for at in (0.0, share))
    placing = parents.get(skin.get('skeleton', skin['joints'][0]))
    frame = np.eye(4) if placing is None else _world_matrix(source, start, placing)
    moved = [_world_matrix(source, end, joint) @ np.linalg.inv(_world_matrix(source, start, joint)) for joint in skin['joints']]
    return np.linalg.inv(frame) @ np.stack(moved) @ frame


def _world_matrix(source: _Source, nodes: list, index: int) -> np.ndarray:
    """The matrix that takes the frame of a node to model space."""
    matrix = _local_matrix(nodes[index])
    for above in _ancestors(source, index):
        matrix = _local_matrix(nodes[above]) @ matrix
    return matrix


def read_accessor(gltf: dict, bin_data: bytearray, accessor_index: int) -> np.ndarray:
    """The elements of an accessor as rows of floats.

    Raises:
        KeyError, IndexError, ValueError: When it is sparse, of an unknown type, or reads past the buffer.
    """
    if 'sparse' in gltf['accessors'][accessor_index]:
        raise ValueError(f"accessor {accessor_index} is sparse")
    return _read(_Source(gltf, bin_data, '', {}, []), accessor_index)


def _ancestors(source: _Source, node: int) -> list[int]:
    """The nodes above `node`, nearest first, each once even where children go in a circle."""
    above: list[int] = []
    up = source.parents.get(node)
    while up is not None and up != node and up not in above:
        above.append(up)
        up = source.parents.get(up)
    return above


def _pitch(points: np.ndarray) -> float | None:
    """The chord pitch in degrees of the plane that best fits the distinct points."""
    distinct = np.unique(points, axis=0)
    if len(distinct) < FEWEST_POINTS:
        return None
    spread = distinct - distinct.mean(axis=0)
    normal = np.linalg.eigh(spread.T @ spread)[1][:, 0]
    return math.degrees(math.atan2(abs(normal[2]), abs(normal[1])))


def _points_under(source: _Source, nodes: list, root: int, left_out: set[int]) -> np.ndarray:
    """The model positions of the drawn vertices of a node and what is below it, the finite ones.

    The nodes in `left_out` and everything below them do not count.
    """
    above = np.eye(4)
    for index in reversed(_ancestors(source, root)):
        above = above @ _local_matrix(nodes[index])
    points, waiting, seen = [np.zeros((0, 3))], [(root, above)], set()
    while waiting:
        index, parent = waiting.pop()
        if index in seen or index in left_out:
            continue
        seen.add(index)
        node = nodes[index]
        world = parent @ _local_matrix(node)
        waiting += [(child, world) for child in node.get('children', [])]
        if 'mesh' in node:
            for primitive in source.gltf['meshes'][node['mesh']]['primitives']:
                local = _positions(source, primitive)
                local = local[np.isfinite(local).all(axis=1)]
                points.append(local @ world[:3, :3].T + world[:3, 3])
    return np.concatenate(points)


def _positions(source: _Source, primitive: dict) -> np.ndarray:
    """The positions of the vertices a primitive draws; none when they are not floats or cannot be read."""
    accessors = source.gltf['accessors']
    used = [primitive.get('attributes', {}).get('POSITION'), primitive.get('indices')]
    if used[0] is None or accessors[used[0]]['componentType'] != FLOAT:
        return np.zeros((0, 3))
    if any(index is not None and ('bufferView' not in accessors[index] or 'sparse' in accessors[index]) for index in used):
        return np.zeros((0, 3))
    points = _read(source, used[0])
    if used[1] is not None:
        indices = np.unique(_read(source, used[1]).astype(np.int64))
        points = points[indices[indices < len(points)]]
    return points


def _local_matrix(node: dict) -> np.ndarray:
    """A node's matrix, from its `matrix` or its translation, rotation and scale."""
    if 'matrix' in node:
        return np.array(node['matrix'], dtype=float).reshape(4, 4).T
    x, y, z, w = _unit(np.array(node.get('rotation', [0, 0, 0, 1]), dtype=float))
    turned = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])
    matrix = np.eye(4)
    matrix[:3, :3] = turned * np.array(node.get('scale', [1, 1, 1]), dtype=float)
    matrix[:3, 3] = node.get('translation', [0, 0, 0])
    return matrix


def _unit(quaternion: np.ndarray) -> np.ndarray:
    """The quaternion at length one; no rotation for a zero one."""
    length = np.linalg.norm(quaternion)
    return quaternion / length if length else np.array([0.0, 0.0, 0.0, 1.0])


def _value_at(source: _Source, sampler: dict, path: str, share: float) -> list[float] | None:
    """The sampler's value at a share of its time; None for a sampler without keys.

    Raises:
        ValueError: When the keys or times give a value that is not finite.
    """
    # Keys that are not finite are reported by the error below, not by numpy
    with np.errstate(invalid='ignore', over='ignore'):
        value = _blend(source, sampler, path, share)
    if value is not None and not all(map(math.isfinite, value)):
        raise ValueError(f"the {path} at {share:g} of the clip's time is not finite")
    return value


def _blend(source: _Source, sampler: dict, path: str, share: float) -> list[float] | None:
    """The keys of a sampler at a share of its time, as `_value_at` gives them, finite or not.

    STEP gives the earlier key; LINEAR and the value elements of CUBICSPLINE are blended, a rotation
    along the shorter way.
    """
    times, values = _keys(source, sampler)
    interpolation = sampler.get('interpolation', 'LINEAR')
    count = len(times)
    if not count:
        return None
    span = times[-1] - times[0]
    at = times[0] + share * span
    if interpolation == 'STEP':
        return values[np.searchsorted(times, at + TIME_TOLERANCE * span, side='right') - 1].tolist()
    after = int(np.clip(np.searchsorted(times, at), 1, count - 1)) if count > 1 else 0
    if after == 0 or times[after] == times[after - 1]:
        return values[after].tolist()
    part = (at - times[after - 1]) / (times[after] - times[after - 1])
    first, second = values[after - 1], values[after]
    if path != 'rotation':
        return (first * (1 - part) + second * part).tolist()
    return _slerp(_unit(first), _unit(second), part).tolist()


def _keys(source: _Source, sampler: dict) -> tuple[np.ndarray, np.ndarray]:
    """The times and values of a sampler's keys, as many as both hold; of CUBICSPLINE, the value elements."""
    times = _read(source, sampler['input'])[:, 0]
    values = _read(source, sampler['output'])
    if sampler.get('interpolation', 'LINEAR') == 'CUBICSPLINE':
        values = values[1::3]
    count = min(len(times), len(values))
    return times[:count], values[:count]


def _slerp(first: np.ndarray, second: np.ndarray, part: float) -> np.ndarray:
    """The rotation `part` of the way from one quaternion to another, along the shorter way."""
    cosine = float(first @ second)
    if cosine < 0:
        second, cosine = -second, -cosine
    # Nearly equal rotations divide by a sine near zero, and a straight blend is as close
    if cosine > 0.9995:
        return _unit(first * (1 - part) + second * part)
    angle = math.acos(cosine)
    return _unit((math.sin((1 - part) * angle) * first + math.sin(part * angle) * second) / math.sin(angle))


def _read(source: _Source, accessor_index: int) -> np.ndarray:
    """The elements of an accessor as rows of floats, interleaved and normalized data included."""
    gltf, bin_data = source.gltf, source.bin_data
    accessor = gltf['accessors'][accessor_index]
    view = gltf['bufferViews'][accessor['bufferView']]
    offset = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
    dtype = np.dtype(COMPONENT_TYPES[accessor['componentType']]).newbyteorder('<')
    width = COMPONENT_COUNTS[accessor['type']]
    size = dtype.itemsize * width
    stride = view.get('byteStride') or size
    end = offset + (accessor['count'] - 1) * stride + size
    if end > len(bin_data):
        raise ValueError(f"accessor {accessor_index} reads past buffer end at position {end} (buffer size: {len(bin_data)})")
    data = np.frombuffer(bytes(bin_data[offset:end]), dtype=np.uint8)
    rows = data[np.arange(accessor['count'])[:, None] * stride + np.arange(size)]
    values = rows.view(dtype).reshape(-1, width).astype(float)
    if accessor.get('normalized') and accessor['componentType'] in NORMALIZED_LIMITS:
        values = np.maximum(values / NORMALIZED_LIMITS[accessor['componentType']], -1.0)
    return values
