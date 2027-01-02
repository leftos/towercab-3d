"""The vertices of a converted model: those its triangles use, and no others.

In MSFS the parts of a mesh share one vertex list, so a part that is left out leaves its vertices in it,
and the list's `min` and `max` stay as wide as that part was. The app takes an aircraft's height from
those bounds, and CesiumJS decides by them whether a model is in view.
"""

from collections.abc import Callable, Iterator
from dataclasses import dataclass, field

import numpy as np

ARRAY_BUFFER = 34962
ELEMENT_ARRAY_BUFFER = 34963
COMPONENT_TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
COMPONENT_COUNTS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
# glTF puts each vertex element on a multiple of this many bytes
ALIGNMENT = 4


class _UnreadableError(Exception):
    """An accessor, or a primitive, whose vertices cannot be told."""


@dataclass
class _Document:
    """A glTF, its one buffer, and the accessors already written for a list and the vertices kept of it."""

    gltf: dict
    bin_data: bytearray
    written: dict[tuple, int] = field(default_factory=dict)


def drop_unused_vertices(gltf: dict, bin_data: bytearray, warn: Callable[[str], None]) -> None:
    """Give each mesh vertex lists that hold only what its triangles use, with bounds of their own.

    The primitives of a mesh that share their vertex lists go on sharing them. A list used in full stays
    as it is, and so do those of a primitive that has no indices or whose data cannot be read. New lists
    are appended to `bin_data`; the old ones stay in it.

    Args:
        gltf: The glTF document, changed in place.
        bin_data: The document's one buffer, changed in place.
        warn: Prints a conversion warning.
    """
    document = _Document(gltf, bin_data)
    reasons = []
    for index, mesh in enumerate(gltf.get('meshes', [])):
        groups: dict[tuple, list[dict]] = {}
        for primitive in mesh['primitives']:
            groups.setdefault(tuple(tuple(sorted(lists.items())) for lists in _vertex_lists(primitive)), []).append(primitive)
        for primitives in groups.values():
            try:
                _trim(document, primitives)
            except _UnreadableError as reason:
                reasons.append(f"mesh {index}: {reason}")
    if reasons:
        warn(f"the unused vertices of {len(reasons)} vertex lists stay, and the model may stand too high or low ({reasons[0]})")


def _vertex_lists(primitive: dict) -> Iterator[dict[str, int]]:
    """The attributes of a primitive, then those of each of its morph targets."""
    yield primitive.get('attributes', {})
    yield from primitive.get('targets', [])


def _trim(document: _Document, primitives: list[dict]) -> None:
    """Give primitives that share their vertex lists new ones without the vertices none of them uses.

    Raises:
        _UnreadableError: When something cannot be read; the primitives are then as they were.
    """
    index_lists = [_indices(document, primitive) for primitive in primitives]
    used = np.unique(np.concatenate(index_lists))
    shared = list(_vertex_lists(primitives[0]))
    counts = {document.gltf['accessors'][accessor]['count'] for lists in shared for accessor in lists.values()}
    if not len(used) or counts <= {len(used)}:
        return
    if used[-1] >= min(counts):
        raise _UnreadableError(f"vertex {used[-1]} is drawn, but a vertex list holds {min(counts)}")
    trimmed = [{name: _kept_vertices(document, name, accessor, used) for name, accessor in lists.items()} for lists in shared]
    for primitive, indices in zip(primitives, index_lists, strict=True):
        primitive['indices'] = _renumbered(document, primitive['indices'], indices, used)
        primitive['attributes'] = dict(trimmed[0])
        if 'targets' in primitive:
            primitive['targets'] = [dict(lists) for lists in trimmed[1:]]


def _indices(document: _Document, primitive: dict) -> np.ndarray:
    """The vertices a primitive draws, in order."""
    if 'indices' not in primitive:
        raise _UnreadableError("a primitive has no indices")
    return _rows(document, primitive['indices'])[:, 0].astype(np.int64)


def _rows(document: _Document, accessor_index: int) -> np.ndarray:
    """The elements of an accessor as they are stored, one row each, interleaved data included."""
    accessor = document.gltf['accessors'][accessor_index]
    dtype, width = COMPONENT_TYPES.get(accessor['componentType']), COMPONENT_COUNTS.get(accessor['type'])
    if 'sparse' in accessor or 'bufferView' not in accessor or dtype is None or width is None:
        raise _UnreadableError(f"accessor {accessor_index} is sparse or of an unknown form")
    view = document.gltf['bufferViews'][accessor['bufferView']]
    dtype = np.dtype(dtype).newbyteorder('<')
    offset = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
    stride = view.get('byteStride') or dtype.itemsize * width
    end = offset + (accessor['count'] - 1) * stride + dtype.itemsize * width
    if end > len(document.bin_data):
        raise _UnreadableError(f"accessor {accessor_index} reads past the buffer's end")
    # A copy, since a buffer that numpy still looks into cannot grow
    data = bytes(document.bin_data[offset:end])
    return np.ndarray((accessor['count'], width), dtype, data, strides=(stride, dtype.itemsize))


def _kept_vertices(document: _Document, name: str, accessor_index: int, used: np.ndarray) -> int:
    """The accessor of the used elements of a vertex list, in their old order."""
    key = (name, accessor_index, used.tobytes())
    if key not in document.written:
        rows = _rows(document, accessor_index)[used]
        bounds = {}
        if name == 'POSITION':
            if not np.isfinite(rows).all():
                raise _UnreadableError(f"accessor {accessor_index} holds a position that is not finite")
            bounds = {'min': rows.min(axis=0).tolist(), 'max': rows.max(axis=0).tolist()}
        document.written[key] = _append(document, accessor_index, rows, ARRAY_BUFFER, bounds)
    return document.written[key]


def _renumbered(document: _Document, accessor_index: int, indices: np.ndarray, used: np.ndarray) -> int:
    """The accessor of an index list that names the same vertices by their places among the used ones."""
    key = ('indices', accessor_index, used.tobytes())
    if key not in document.written:
        dtype = COMPONENT_TYPES[document.gltf['accessors'][accessor_index]['componentType']]
        rows = np.searchsorted(used, indices).astype(np.dtype(dtype).newbyteorder('<'))[:, None]
        document.written[key] = _append(document, accessor_index, rows, ELEMENT_ARRAY_BUFFER, {})
    return document.written[key]


def _append(document: _Document, source: int, rows: np.ndarray, target: int, bounds: dict[str, list]) -> int:
    """Append `rows` to the buffer behind a view and an accessor of their own, which is otherwise as its source."""
    gltf, bin_data = document.gltf, document.bin_data
    view = {'buffer': 0, 'byteOffset': len(bin_data) + -len(bin_data) % ALIGNMENT, 'target': target}
    data = np.ascontiguousarray(rows).view(np.uint8).reshape(len(rows), -1)
    if target == ARRAY_BUFFER and data.shape[1] % ALIGNMENT:
        data = np.pad(data, ((0, 0), (0, -data.shape[1] % ALIGNMENT)))
        view['byteStride'] = data.shape[1]
    view['byteLength'] = data.size
    bin_data += b'\0' * (-len(bin_data) % ALIGNMENT) + data.tobytes()
    gltf['bufferViews'].append(view)
    kept = {key: value for key, value in gltf['accessors'][source].items() if key not in ('byteOffset', 'min', 'max')}
    gltf['accessors'].append({**kept, 'bufferView': len(gltf['bufferViews']) - 1, 'count': len(rows), **bounds})
    return len(gltf['accessors']) - 1
