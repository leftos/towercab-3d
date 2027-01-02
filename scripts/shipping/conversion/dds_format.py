"""Opens the textures of MSFS, the sRGB block formats among them.

Pillow reads BC1, BC2 and BC3 in their linear form and refuses the sRGB one. Both hold the same bytes:
only the number in the header differs, and it says how a graphics card treats the colours.
"""

import io
from pathlib import Path

from PIL import Image

# The DXGI numbers of BC1, BC2 and BC3 in sRGB, and of the same formats in linear form
LINEAR_FORMS = {72: 71, 75: 74, 78: 77}
DDS_MAGIC = b'DDS '
FOURCC = slice(84, 88)
DXGI_FORMAT = slice(128, 132)


def open_texture(path: Path) -> Image.Image:
    """Open a texture file, its colours as they are stored.

    Raises:
        NotImplementedError: When Pillow does not know the pixel format of a DDS.
    """
    data = bytearray(path.read_bytes())
    if data.startswith(DDS_MAGIC) and data[FOURCC] == b'DX10':
        linear = LINEAR_FORMS.get(int.from_bytes(data[DXGI_FORMAT], 'little'))
        if linear is not None:
            data[DXGI_FORMAT] = linear.to_bytes(4, 'little')
    return Image.open(io.BytesIO(data))
