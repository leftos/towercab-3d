"""The images of a converted model: only what a drawn part shows is read, decoded and written into the buffer.

A part whose base colour texture has no file is grey when solid and left out when see-through.
"""

from collections.abc import Callable, Iterator
from pathlib import Path

import gltf_materials

# Linear light; 128 of 255 on screen
MISSING_GREY = [0.216, 0.216, 0.216, 1.0]

SEE_THROUGH_MODES = ("BLEND", "MASK")

LINEAR = 9729
LINEAR_MIPMAP_LINEAR = 9987


def embed_images(
    gltf: dict,
    bin_data: bytearray,
    *,
    find: Callable[[str], Path | None],
    decode: Callable[[Path, bool], bytes],
    keep_alpha: set[int],
    warn: Callable[[str], None],
) -> None:
    """Write the pictures the drawn parts show into the buffer, and deal with the ones that have no file.

    An image nothing drawn shows keeps its URI, for the clean-up to remove with what names it.

    Args:
        gltf: The glTF document, its materials already converted; changed in place.
        bin_data: The document's one buffer, changed in place.
        find: The file of an image URI, or None when there is none.
        decode: The PNG bytes of a texture file; the flag says whether its alpha stays.
        keep_alpha: The images whose alpha is transparency.
        warn: Prints a conversion warning.
    """
    files = _find_files(gltf, find)
    missing = {image for image, path in files.items() if path is None}
    for image in sorted(missing):
        warn(f"texture {gltf['images'][image]['uri']!r} was not found; solid parts using it are grey, see-through parts are left out")
    _replace_missing(gltf, missing)
    for image in sorted(_drawn_images(gltf) & files.keys()):
        _append(gltf, bin_data, image, decode(files[image], image in keep_alpha))
    _give_mipmaps(gltf, warn)


def texture_infos(value: object) -> Iterator[tuple[dict, str]]:
    """Every texture info under `value`, as the object holding it and its key (`baseColorTexture`)."""
    if isinstance(value, list):
        for item in value:
            yield from texture_infos(item)
    elif isinstance(value, dict):
        for key, item in value.items():
            if key.endswith("Texture") and isinstance(item, dict) and "index" in item:
                yield value, key
            else:
                yield from texture_infos(item)


def _drawn_materials(gltf: dict) -> list[dict]:
    """The materials of the primitives of every mesh some node names."""
    meshes = {node["mesh"] for node in gltf.get("nodes", []) if "mesh" in node}
    used = {part["material"] for mesh in meshes for part in gltf["meshes"][mesh]["primitives"] if "material" in part}
    return [gltf["materials"][index] for index in sorted(used)]


def _drawn_images(gltf: dict) -> set[int]:
    """The images the drawn parts show."""
    images = {
        gltf_materials.image_of_texture(gltf, holder[key]["index"])
        for material in _drawn_materials(gltf)
        for holder, key in texture_infos(material)
    }
    return images - {None}


def _find_files(gltf: dict, find: Callable[[str], Path | None]) -> dict[int, Path | None]:
    """The file of each drawn image that is still named by a URI."""
    uris = {image: gltf["images"][image].get("uri") for image in _drawn_images(gltf)}
    return {image: find(uri) for image, uri in uris.items() if uri}


def _replace_missing(gltf: dict, missing: set[int]) -> None:
    """Take the missing pictures out of the drawn materials: grey where solid, no part where see-through."""
    see_through = []
    for material in _drawn_materials(gltf):
        for holder, key in list(texture_infos(material)):
            if gltf_materials.image_of_texture(gltf, holder[key]["index"]) not in missing:
                continue
            del holder[key]
            if key != "baseColorTexture":
                continue
            if material.get("alphaMode") in SEE_THROUGH_MODES:
                see_through.append(material)
            else:
                holder["baseColorFactor"] = list(MISSING_GREY)
    left_out = {index for index, material in enumerate(gltf.get("materials", [])) if any(material is other for other in see_through)}
    gltf_materials.leave_out(gltf, lambda primitive: primitive.get("material") in left_out)


def _give_mipmaps(gltf: dict, warn: Callable[[str], None]) -> None:
    """Let every texture be drawn with mipmaps; the textures without a sampler of the file share a new one."""
    own_count = len(gltf.get("samplers", []))
    shared = None
    for index, texture in enumerate(gltf.get("textures", [])):
        if "sampler" in texture:
            if 0 <= texture["sampler"] < own_count:
                gltf["samplers"][texture["sampler"]]["minFilter"] = LINEAR_MIPMAP_LINEAR
                continue
            warn(f"texture {index} names sampler {texture['sampler']}, which the file lacks; it is drawn with the default one")
        if shared is None:
            samplers = gltf.setdefault("samplers", [])
            shared = len(samplers)
            samplers.append({"magFilter": LINEAR, "minFilter": LINEAR_MIPMAP_LINEAR})
        texture["sampler"] = shared


def _append(gltf: dict, bin_data: bytearray, image: int, png: bytes) -> None:
    """Put one PNG at the end of the buffer, 4-byte aligned, and let the image name its view."""
    bin_data += b"\0" * (-len(bin_data) % 4)
    views = gltf.setdefault("bufferViews", [])
    gltf["images"][image] = {"bufferView": len(views), "mimeType": "image/png"}
    views.append({"buffer": 0, "byteOffset": len(bin_data), "byteLength": len(png)})
    bin_data += png
    bin_data += b"\0" * (-len(bin_data) % 4)
