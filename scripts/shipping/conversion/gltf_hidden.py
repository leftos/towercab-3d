"""The triangles a model's texture hides altogether.

A livery switches a part off with alpha 0 under a `MASK` material. Nothing of it is drawn, but its
shadow still is, so its triangles are left out. A triangle in doubt stays.
"""

import io
from typing import NamedTuple

import numpy as np
from PIL import Image

import gltf_materials

FLOAT = 5126
CLAMP_TO_EDGE = 33071
MIRRORED_REPEAT = 33648
DEFAULT_CUTOFF = 0.5
# The GPU compares in float32 and draws alpha == cutoff, so an alpha this far under the cutoff, in 8-bit steps, shows too
ALPHA_TIE_MARGIN = 0.01
# A triangle's window of texels is examined this many rows at a time
STRIP_ROWS = 64
# A texture coordinate past this many texels, or a triangle over this many times the texture's own, is not examined
LARGEST_TEXEL_COORDINATE = 1e6
MOST_TEXTURES_OF_AREA = 4


class Mask(NamedTuple):
    """What decides where a `MASK` material shows: its texture, how that wraps, and the alpha needed there."""

    uv_accessor: int
    image: int
    wrap: tuple[int | None, int | None]
    alpha_needed: float


class HiddenTriangles:
    """Finds the hidden triangles of a model whose images are already in its buffer; each image is decoded once."""

    def __init__(self, gltf: dict, bin_data: bytearray) -> None:
        self._gltf = gltf
        self._bin_data = bin_data
        self._alpha: dict[int, np.ndarray | None] = {}

    def mask_of(self, primitive: dict) -> Mask | None:
        """The mask that may hide triangles of `primitive`; None when all of them have to stay."""
        materials = self._gltf.get('materials', [])
        material = materials[primitive['material']] if 'material' in primitive else {}
        pbr = material.get('pbrMetallicRoughness', {})
        info = pbr.get('baseColorTexture')
        uv_accessor = primitive.get('attributes', {}).get('TEXCOORD_0')
        if material.get('alphaMode') != 'MASK' or info is None or uv_accessor is None or info.get('texCoord', 0) or info.get('extensions'):
            return None
        return self._mask_of_texture(material, info, uv_accessor)

    def _mask_of_texture(self, material: dict, info: dict, uv_accessor: int) -> Mask | None:
        """The mask of a material's base colour texture; None when it cannot hide anything."""
        pbr = material['pbrMetallicRoughness']
        texture = self._gltf['textures'][info['index']]
        image = gltf_materials.image_of_texture(self._gltf, info['index'])
        factor = pbr.get('baseColorFactor', [1, 1, 1, 1])[3]
        cutoff = material.get('alphaCutoff', DEFAULT_CUTOFF)
        if image is None or (factor <= 0 and cutoff > 0):
            return None
        sampler = self._gltf['samplers'][texture['sampler']] if 'sampler' in texture else {}
        alpha_needed = cutoff * 255 / factor - ALPHA_TIE_MARGIN if cutoff > 0 else 0.0
        return Mask(uv_accessor, image, (sampler.get('wrapS'), sampler.get('wrapT')), alpha_needed)

    def visible(self, mask: Mask, triangles: np.ndarray) -> np.ndarray:
        """Which of `triangles` (vertex indices, one row each) cover at least one texel that shows."""
        keep = np.ones(len(triangles), dtype=bool)
        alpha = self._alpha_of(mask.image)
        uvs = self._uvs(mask.uv_accessor)
        if alpha is None or uvs is None or triangles.max(initial=0) >= len(uvs):
            return keep
        shows = alpha >= mask.alpha_needed
        anything_shows = bool(shows.any())
        height, width = shows.shape
        corners = uvs[triangles] * (width, height)
        examined = np.isfinite(corners).all(axis=(1, 2)) & (np.abs(np.nan_to_num(corners)) <= LARGEST_TEXEL_COORDINATE).all(axis=(1, 2))
        # A corner or the middle on a showing texel settles most triangles without looking at the rest of theirs
        points = np.concatenate([corners[examined], corners[examined].mean(axis=1, keepdims=True)], axis=1)
        texels = np.floor(points).astype(np.int64)
        on_one = shows[_wrapped(texels[..., 1], height, mask.wrap[1]), _wrapped(texels[..., 0], width, mask.wrap[0])].any(axis=1)
        for index in np.flatnonzero(examined)[~on_one]:
            keep[index] = _covers_a_showing_texel(corners[index], shows, mask.wrap, anything_shows)
        return keep

    def _alpha_of(self, image: int) -> np.ndarray | None:
        """The alpha of an image as written into the buffer; None when it has none."""
        if image not in self._alpha:
            self._alpha[image] = None
            view_index = self._gltf['images'][image].get('bufferView')
            if view_index is not None:
                view = self._gltf['bufferViews'][view_index]
                start = view.get('byteOffset', 0)
                with Image.open(io.BytesIO(bytes(self._bin_data[start:start + view['byteLength']]))) as picture:
                    if picture.mode == 'RGBA':
                        self._alpha[image] = np.asarray(picture.getchannel('A'))
        return self._alpha[image]

    def _uvs(self, accessor_index: int) -> np.ndarray | None:
        """The texture coordinates of a FLOAT accessor, one row a vertex; None for another form."""
        accessor = self._gltf['accessors'][accessor_index]
        if accessor['componentType'] != FLOAT or accessor['type'] != 'VEC2' or 'bufferView' not in accessor:
            return None
        view = self._gltf['bufferViews'][accessor['bufferView']]
        offset = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        stride = view.get('byteStride', 8)
        length = (accessor['count'] - 1) * stride + 8
        if offset + length > len(self._bin_data):
            return None
        data = np.frombuffer(bytes(self._bin_data[offset:offset + length]), dtype=np.uint8)
        rows = data[np.arange(accessor['count'])[:, None] * stride + np.arange(8)]
        return rows.view('<f4').astype(np.float64)


def _wrapped(texels: np.ndarray, size: int, wrap: int | None) -> np.ndarray:
    """The texels of a row or column of `size` that texel numbers outside it stand for; repeating unless said otherwise."""
    if wrap == CLAMP_TO_EDGE:
        return np.clip(texels, 0, size - 1)
    if wrap == MIRRORED_REPEAT:
        within = texels % (2 * size)
        return np.minimum(within, 2 * size - 1 - within)
    return texels % size


def _covers_a_showing_texel(
    corners: np.ndarray, shows: np.ndarray, wrap: tuple[int | None, int | None], anything_shows: bool,
) -> bool:
    """Whether a triangle (in texels) reaches a showing texel; one too large to examine counts as reaching one.

    `anything_shows` is whether the picture has a showing texel at all.
    """
    first = np.ceil(corners.min(axis=0) - 1.5)
    last = np.floor(corners.max(axis=0) + 0.5)
    if np.prod(last - first + 1) > MOST_TEXTURES_OF_AREA * shows.size:
        return True
    if not anything_shows:
        return False
    columns, rows = (np.arange(int(low), int(high) + 1) for low, high in zip(first, last))
    height, width = shows.shape
    for start in range(0, len(rows), STRIP_ROWS):
        strip = rows[start:start + STRIP_ROWS]
        window = shows[np.ix_(_wrapped(strip, height, wrap[1]), _wrapped(columns, width, wrap[0]))]
        if window.any() and window[_reached(corners, columns, strip)].any():
            return True
    return False


def _reached(corners: np.ndarray, columns: np.ndarray, rows: np.ndarray) -> np.ndarray:
    """Which texels of these columns and rows, all within the triangle's bounds, the triangle reaches.

    Filtering blends a texel into everything less than a texel from its centre, so each texel counts
    as a square two wide around that centre, which takes in the texels along the triangle's edges.
    """
    x, y = np.meshgrid(columns + 0.5, rows + 0.5)
    reached = np.ones(x.shape, dtype=bool)
    # The range of centres already bounds the square's own axes; the triangle's three edge normals are what is left
    for edge in corners - np.roll(corners, 1, axis=0):
        normal = np.array((-edge[1], edge[0]))
        along = corners @ normal
        centre = x * normal[0] + y * normal[1]
        half = np.abs(normal).sum()
        reached &= (centre + half >= along.min()) & (centre - half <= along.max())
    return reached
