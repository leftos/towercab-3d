"""The skinned parts that stand deflected in their source, moved to where their clip has them level.

A converted model has no skins, so a clip that turns only the joints of a part no longer moves it. The
flaperons of AIG's 787 are such parts, modelled at the start of their clips, far up; the spoilers ahead
of them droop with them.
"""

from collections.abc import Callable

import numpy as np

import gltf_pose

# The share of its time at which each clip has its flaperon in line with the flaps beside it
LEVEL_SHARES = {'Flaperon_L': 0.5, 'Flaperon_R': 0.5}
FLOAT = 5126
ARRAY_BUFFER = 34962


def pose_skinned_meshes(gltf: dict, bin_data: bytearray, warn: Callable[[str], None]) -> None:
    """Move the vertices and normals of each mesh skinned to a joint of these clips, by its joints' motion.

    Must run while the document still has its skins. The moved lists are appended to `bin_data`, so a
    primitive that shares the old ones keeps them. A mesh that cannot be read stays as it is, with a warning.

    Args:
        gltf: The glTF document, changed in place.
        bin_data: The document's one buffer, changed in place.
        warn: Prints a conversion warning.
    """
    skinned = _skins_of_meshes(gltf)
    for clip in gltf.get('animations', []):
        if clip.get('name') not in LEVEL_SHARES:
            continue
        driven = {channel['target']['node'] for channel in clip.get('channels', [])}
        for mesh, skin in skinned.items():
            if driven.isdisjoint(skin.get('joints', [])):
                continue
            try:
                _move_mesh(gltf, bin_data, gltf['meshes'][mesh], gltf_pose.joint_motions(gltf, bin_data, clip, LEVEL_SHARES[clip['name']], skin))
            except (KeyError, IndexError, ValueError, np.linalg.LinAlgError) as error:
                warn(f"mesh {mesh} cannot be moved by clip {clip['name']!r} ({type(error).__name__}: {error}); it stays as it is")


def _skins_of_meshes(gltf: dict) -> dict[int, dict]:
    """The skin of each skinned mesh, those that name a skin the file lacks aside."""
    skins = gltf.get('skins', [])
    return {node['mesh']: skins[node['skin']] for node in gltf.get('nodes', [])
            if 'mesh' in node and node.get('skin', len(skins)) < len(skins)}


def _move_mesh(gltf: dict, bin_data: bytearray, mesh: dict, motions: np.ndarray) -> None:
    """Give each primitive lists of its own with the vertices it draws moved, once all of them are read."""
    moved = [_moved_lists(gltf, bin_data, primitive, motions) for primitive in mesh['primitives']]
    for primitive, lists in zip(mesh['primitives'], moved, strict=True):
        for name, rows in lists.items():
            primitive['attributes'][name] = _append(gltf, bin_data, rows, bounded=name == 'POSITION')


def _moved_lists(gltf: dict, bin_data: bytearray, primitive: dict, motions: np.ndarray) -> dict[str, np.ndarray]:
    """The positions and normals of a primitive, each vertex it draws moved by its joints as its weights blend them.

    Raises:
        KeyError, IndexError, ValueError, np.linalg.LinAlgError: When a list cannot be read or gives no finite place.
    """
    attributes = primitive['attributes']
    lists = {name: gltf_pose.read_accessor(gltf, bin_data, attributes[name])[:, :3] for name in ('POSITION', 'NORMAL') if name in attributes}
    drawn = _drawn_vertices(gltf, bin_data, primitive)
    joints = gltf_pose.read_accessor(gltf, bin_data, attributes['JOINTS_0'])[drawn].astype(np.int64)
    weights = gltf_pose.read_accessor(gltf, bin_data, attributes['WEIGHTS_0'])[drawn]
    with np.errstate(divide='ignore', invalid='ignore'):
        weights = weights / weights.sum(axis=1, keepdims=True)
    # A joint without weight may have any number
    blended = np.einsum('vj,vjab->vab', weights, motions[np.where(weights == 0, 0, joints)])
    if not (np.isfinite(blended).all() and np.isfinite(lists['POSITION'][drawn]).all()):
        raise ValueError("a vertex has no weights, or a number that is not finite")
    turns, shifts = blended[:, :3, :3], blended[:, :3, 3]
    lists['POSITION'][drawn] = np.einsum('vab,vb->va', turns, lists['POSITION'][drawn]) + shifts
    if 'NORMAL' in lists:
        # A normal turns by the inverse transpose, which keeps it square to a surface that is also stretched
        normals = np.einsum('vba,vb->va', np.linalg.inv(turns), lists['NORMAL'][drawn])
        lengths = np.linalg.norm(normals, axis=1, keepdims=True)
        lists['NORMAL'][drawn] = normals / np.where(lengths == 0, 1, lengths)
    return lists


def _drawn_vertices(gltf: dict, bin_data: bytearray, primitive: dict) -> np.ndarray:
    """The vertices of the primitive's own part of its index list, each once."""
    indices = gltf_pose.read_accessor(gltf, bin_data, primitive['indices'])[:, 0].astype(np.int64)
    part = primitive.get('extras', {}).get('ASOBO_primitive')
    if part is not None:
        start = part.get('StartIndex', 0)
        indices = indices[start:start + 3 * part['PrimitiveCount']] + part.get('BaseVertexIndex', 0)
    return np.unique(indices)


def _append(gltf: dict, bin_data: bytearray, rows: np.ndarray, *, bounded: bool) -> int:
    """Append a list of three floats a vertex behind a view and an accessor of its own; returns the accessor."""
    rows = rows.astype('<f4')
    bin_data += b'\0' * (-len(bin_data) % 4)
    gltf['bufferViews'].append({'buffer': 0, 'byteOffset': len(bin_data), 'byteLength': rows.nbytes, 'target': ARRAY_BUFFER})
    bin_data += rows.tobytes()
    bounds = {'min': rows.min(axis=0).tolist(), 'max': rows.max(axis=0).tolist()} if bounded else {}
    gltf['accessors'].append({
        'bufferView': len(gltf['bufferViews']) - 1, 'componentType': FLOAT, 'count': len(rows), 'type': 'VEC3', **bounds,
    })
    return len(gltf['accessors']) - 1
