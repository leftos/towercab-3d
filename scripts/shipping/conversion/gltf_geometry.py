"""The triangles and normals of a converted model.

MSFS keeps one index list for a mesh and gives each material its part of it in
`extras.ASOBO_primitive`; it winds triangles clockwise, where glTF winds them counter-clockwise.
"""

from collections.abc import Callable

import numpy as np

import gltf_hidden
import gltf_materials

BYTE = 5120
UNSIGNED_SHORT = 5123
UNSIGNED_INT = 5125
FLOAT = 5126
INDEX_TYPES = {5121: np.uint8, UNSIGNED_SHORT: np.uint16, UNSIGNED_INT: np.uint32}
TRIANGLES = 4
ELEMENT_ARRAY_BUFFER = 34963
# 65535 is no index in an UNSIGNED_SHORT list: glTF reserves it for primitive restart
LARGEST_SHORT_INDEX = 65534
QUANTIZATION_EXTENSION = 'KHR_mesh_quantization'


def rebuild_geometry(gltf: dict, bin_data: bytearray, warn: Callable[[str], None]) -> None:
    """Give each primitive its own triangles in glTF's winding, and its normals in a form glTF knows.

    Triangles that a `MASK` material's texture hides altogether are left out. The new index lists
    are appended to `bin_data`; the source's lists stay in it.

    Args:
        gltf: The glTF document, changed in place.
        bin_data: The document's one buffer, changed in place.
        warn: Prints a conversion warning.

    Raises:
        ValueError: When a primitive's part runs past its index list, or the list past the buffer.
    """
    index_lists: dict[tuple, int | None] = {}
    hidden = gltf_hidden.HiddenTriangles(gltf, bin_data)
    emptied: set[int] = set()
    keeps_byte_normals = False
    for mesh_index, mesh in enumerate(gltf.get('meshes', [])):
        for primitive_index, primitive in enumerate(mesh.get('primitives', [])):
            name = f"mesh {mesh_index} primitive {primitive_index}"
            if 'indices' in primitive and primitive.get('mode', TRIANGLES) == TRIANGLES:
                own = _own_index_list(gltf, bin_data, primitive, name, index_lists, hidden=hidden)
                if own is None:
                    # Left out below; a mesh of such primitives alone keeps them, undrawn, with the source's own list
                    emptied.add(id(primitive))
                else:
                    primitive['indices'] = own
            else:
                warn(f"{name} is no indexed triangle list; its winding stays as it is")
            _remove_part_description(primitive)
            keeps_byte_normals |= _keep_normals(gltf, primitive, name, warn)
    gltf_materials.leave_out(gltf, lambda primitive: id(primitive) in emptied)
    if keeps_byte_normals:
        _require_extension(gltf, QUANTIZATION_EXTENSION)


def _own_index_list(
    gltf: dict, bin_data: bytearray, primitive: dict, name: str, index_lists: dict[tuple, int | None],
    *, hidden: gltf_hidden.HiddenTriangles,
) -> int | None:
    """The accessor of the primitive's own part of its index list; equal parts share one through `index_lists`.

    The triangles its material's mask hides are left out; None when no triangle is left.
    """
    source = primitive['indices']
    available = gltf['accessors'][source]['count']
    part = primitive.get('extras', {}).get('ASOBO_primitive')
    if part is None:
        start, count, base = 0, available, 0
    else:
        start, count, base = part.get('StartIndex', 0), 3 * part['PrimitiveCount'], part.get('BaseVertexIndex', 0)
    if start < 0 or count < 0 or start + count > available or count % 3:
        raise ValueError(f"{name} draws indices {start} to {start + count}, but its index accessor {source} holds {available}")

    mask = hidden.mask_of(primitive)
    key = (source, start, count, base, mask)
    if key not in index_lists:
        triangles = (_read_indices(gltf, bin_data, source, name)[start:start + count] + base).reshape(-1, 3)
        if mask is not None:
            triangles = triangles[hidden.visible(mask, triangles)]
        index_lists[key] = _append_index_list(gltf, bin_data, triangles[:, [0, 2, 1]].reshape(-1)) if len(triangles) else None
    return index_lists[key]


def _read_indices(gltf: dict, bin_data: bytearray, accessor_index: int, name: str) -> np.ndarray:
    """All indices of an accessor, as 64-bit integers."""
    accessor = gltf['accessors'][accessor_index]
    offset = gltf['bufferViews'][accessor['bufferView']].get('byteOffset', 0) + accessor.get('byteOffset', 0)
    dtype = np.dtype(INDEX_TYPES[accessor['componentType']]).newbyteorder('<')
    end = offset + accessor['count'] * dtype.itemsize
    if end > len(bin_data):
        raise ValueError(f"{name} index accessor {accessor_index} reads past buffer end at position {end} (buffer size: {len(bin_data)})")
    return np.frombuffer(bytes(bin_data[offset:end]), dtype=dtype).astype(np.int64)


def _append_index_list(gltf: dict, bin_data: bytearray, indices: np.ndarray) -> int:
    """Append `indices` to the buffer behind a view and an accessor of their own; returns the accessor."""
    fits_short = indices.max(initial=0) <= LARGEST_SHORT_INDEX
    data = indices.astype('<u2' if fits_short else '<u4').tobytes()
    bin_data += b'\x00' * (-len(bin_data) % 4)
    gltf['bufferViews'].append({
        'buffer': 0,
        'byteOffset': len(bin_data),
        'byteLength': len(data),
        'target': ELEMENT_ARRAY_BUFFER,
    })
    bin_data += data
    gltf['accessors'].append({
        'bufferView': len(gltf['bufferViews']) - 1,
        'componentType': UNSIGNED_SHORT if fits_short else UNSIGNED_INT,
        'count': len(indices),
        'type': 'SCALAR',
    })
    return len(gltf['accessors']) - 1


def _remove_part_description(primitive: dict) -> None:
    """Remove `extras.ASOBO_primitive`, which describes the source's index list and not the new one."""
    extras = primitive.get('extras', {})
    if extras.pop('ASOBO_primitive', None) is not None and not extras:
        del primitive['extras']


def _keep_normals(gltf: dict, primitive: dict, name: str, warn: Callable[[str], None]) -> bool:
    """Bring the primitive's normals into a form glTF knows, or drop them; returns whether they are bytes.

    MSFS stores a normal as four signed bytes inside an interleaved vertex. Read as three, they are
    a form `KHR_mesh_quantization` allows, with no byte moved.
    """
    attributes = primitive.get('attributes', {})
    if 'NORMAL' not in attributes:
        return False
    accessor = gltf['accessors'][attributes['NORMAL']]
    form = (accessor['componentType'], accessor['type'])
    if form == (FLOAT, 'VEC3'):
        return False
    interleaved = 'bufferView' in accessor and 'byteStride' in gltf['bufferViews'][accessor['bufferView']]
    if form not in ((BYTE, 'VEC4'), (BYTE, 'VEC3')) or not interleaved:
        warn(f"{name} has NORMAL data in an unknown form ({form[1]} of component type {form[0]}); leaving it out")
        del attributes['NORMAL']
        return False
    accessor.update(type='VEC3', normalized=True)
    accessor.pop('min', None)
    accessor.pop('max', None)
    return True


def _require_extension(gltf: dict, extension: str) -> None:
    """Name `extension` as used and required."""
    for key in ('extensionsUsed', 'extensionsRequired'):
        names = gltf.setdefault(key, [])
        if extension not in names:
            names.append(extension)
