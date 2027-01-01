"""The last step of a conversion: what nothing in the document names is dropped, and the buffer is written anew."""

from collections.abc import Iterator

import gltf_images

# A place that holds an index: the object and its key
Reference = tuple[dict, str]


def compact(gltf: dict, bin_data: bytearray) -> None:
    """Drop the meshes, materials, textures, samplers, images, accessors and buffer views nothing names.

    What stays is renumbered. An array left empty is removed, as glTF allows none. Attributes inside a
    buffer view that several accessors share are not taken apart.

    Args:
        gltf: The glTF document, changed in place.
        bin_data: The document's one buffer, changed in place.
    """
    # Each step reads only what the steps before it left
    _prune(gltf, "meshes", _mesh_references(gltf))
    _prune(gltf, "materials", _material_references(gltf))
    _prune(gltf, "textures", _texture_references(gltf))
    _prune(gltf, "samplers", _keys(gltf.get("textures", []), "sampler"))
    _prune(gltf, "images", _image_references(gltf))
    _prune(gltf, "accessors", _accessor_references(gltf))
    references = list(_view_references(gltf))
    _rewrite_buffer(gltf, bin_data, {holder[key] for holder, key in references})
    _prune(gltf, "bufferViews", iter(references))


def _prune(gltf: dict, name: str, references: Iterator[Reference]) -> None:
    """Keep the entries of `gltf[name]` that `references` name, and renumber the references."""
    places = {(id(holder), key): (holder, key) for holder, key in references}
    if name not in gltf:
        return
    used = sorted({holder[key] for holder, key in places.values()})
    entries = gltf[name]
    gltf[name] = [entries[index] for index in used]
    numbers = {old: new for new, old in enumerate(used)}
    for holder, key in places.values():
        holder[key] = numbers[holder[key]]
    if not gltf[name]:
        del gltf[name]


def _keys(holders: list[dict], key: str) -> Iterator[Reference]:
    """A reference for each holder that has `key`."""
    return ((holder, key) for holder in holders if key in holder)


def _primitives(gltf: dict) -> list[dict]:
    return [primitive for mesh in gltf.get("meshes", []) for primitive in mesh["primitives"]]


def _mesh_references(gltf: dict) -> Iterator[Reference]:
    return _keys(gltf.get("nodes", []), "mesh")


def _material_references(gltf: dict) -> Iterator[Reference]:
    return _keys(_primitives(gltf), "material")


def _texture_references(gltf: dict) -> Iterator[Reference]:
    """The texture infos of the materials and of the document's extensions."""
    for holder, key in gltf_images.texture_infos([gltf.get("materials", []), gltf.get("extensions", {})]):
        yield holder[key], "index"


def _image_references(gltf: dict) -> Iterator[Reference]:
    """The source of each texture, its own and that of each of its extensions."""
    textures = gltf.get("textures", [])
    return _keys([holder for texture in textures for holder in (texture, *texture.get("extensions", {}).values())], "source")


def _accessor_references(gltf: dict) -> Iterator[Reference]:
    """What primitives, morph targets, animation samplers and skins read."""
    for primitive in _primitives(gltf):
        for attributes in (primitive.get("attributes", {}), *primitive.get("targets", [])):
            yield from ((attributes, name) for name in attributes)
        yield from _keys([primitive], "indices")
    for animation in gltf.get("animations", []):
        yield from _keys(animation.get("samplers", []), "input")
        yield from _keys(animation.get("samplers", []), "output")
    yield from _keys(gltf.get("skins", []), "inverseBindMatrices")


def _view_references(value: object) -> Iterator[Reference]:
    """Every `bufferView` key anywhere under `value`."""
    if isinstance(value, list):
        for item in value:
            yield from _view_references(item)
    elif isinstance(value, dict):
        for key, item in value.items():
            if key == "bufferView":
                yield value, key
            else:
                yield from _view_references(item)


def _rewrite_buffer(gltf: dict, bin_data: bytearray, used: set[int]) -> None:
    """Write the buffer from the used views alone, each at the same remainder of 4 as before."""
    data = bytearray()
    for index in sorted(used):
        view = gltf["bufferViews"][index]
        start = view.get("byteOffset", 0)
        data += b"\0" * ((start - len(data)) % 4)
        view["byteOffset"] = len(data)
        data += bin_data[start : start + view["byteLength"]]
    bin_data[:] = data
