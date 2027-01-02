"""The materials of a converted model: what of MSFS's materials is kept, and which textures need their alpha."""

from collections.abc import Callable

MSFS_EXTENSION_PREFIX = 'ASOBO_'
DDS_EXTENSION = 'MSFT_texture_dds'
INVISIBLE_EXTENSION = 'ASOBO_material_invisible'


def is_frost(material: dict) -> bool:
    """Whether a material is a layer of ice (`FROST`, `FROST_LOW`, `FROST_BLAST`), which MSFS shows only in icing."""
    return material.get('name', '').upper().startswith('FROST')


def is_undrawn(material: dict) -> bool:
    """Whether a parked aircraft in MSFS shows nothing of the material: frost, and what MSFS marks as invisible."""
    return is_frost(material) or INVISIBLE_EXTENSION in material.get('extensions', {})


def images_keeping_alpha(gltf: dict) -> set[int]:
    """The images whose alpha is transparency: the base colour of a BLEND or MASK material that is drawn.

    In OPAQUE paint MSFS uses alpha to switch between day and night, so an image only such paint
    uses is not among them. Call it before the images are converted and the materials cleaned.
    """
    images = set()
    for material in gltf.get('materials', []):
        if material.get('alphaMode', 'OPAQUE') == 'OPAQUE' or is_undrawn(material):
            continue
        texture = material.get('pbrMetallicRoughness', {}).get('baseColorTexture', {}).get('index')
        if texture is not None:
            images.add(image_of_texture(gltf, texture))
    return images - {None}


def image_of_texture(gltf: dict, texture_index: int) -> int | None:
    """The image a texture draws, named directly or by the DDS extension."""
    texture = gltf['textures'][texture_index]
    if 'source' in texture:
        return texture['source']
    return texture.get('extensions', {}).get(DDS_EXTENSION, {}).get('source')


def convert_materials(gltf: dict) -> None:
    """Leave out the frost layers and invisible parts, and reduce every material to what the app draws.

    `alphaMode`, `alphaCutoff` and `doubleSided` stay as the source has them.
    """
    _leave_out_undrawn(gltf)
    for material in gltf.get('materials', []):
        _simplify(material)


def _leave_out_undrawn(gltf: dict) -> None:
    """Remove the primitives of undrawn materials from their meshes."""
    undrawn = {index for index, material in enumerate(gltf.get('materials', [])) if is_undrawn(material)}
    leave_out(gltf, lambda primitive: primitive.get('material') in undrawn)


def leave_out(gltf: dict, is_left_out: Callable[[dict], bool]) -> None:
    """Remove the primitives `is_left_out` names from their meshes.

    glTF allows no mesh without primitives, so a mesh that would lose all of its own keeps them,
    drawn by no node.
    """
    emptied = set()
    for mesh_index, mesh in enumerate(gltf.get('meshes', [])):
        kept = [primitive for primitive in mesh['primitives'] if not is_left_out(primitive)]
        if kept:
            mesh['primitives'] = kept
        else:
            emptied.add(mesh_index)
    for node in gltf.get('nodes', []):
        if node.get('mesh') in emptied:
            del node['mesh']
            node.pop('weights', None)


def _simplify(material: dict) -> None:
    """Remove the MSFS extensions and the maps the app does not draw; the surface becomes matt and gives no light."""
    extensions = material.get('extensions', {})
    for name in [name for name in extensions if name == DDS_EXTENSION or name.startswith(MSFS_EXTENSION_PREFIX)]:
        del extensions[name]
    if not extensions:
        material.pop('extensions', None)

    pbr = material.setdefault('pbrMetallicRoughness', {})
    pbr.pop('metallicRoughnessTexture', None)
    pbr['metallicFactor'] = 0.0
    pbr['roughnessFactor'] = 1.0

    # MSFS lights its _L textures at night only; glTF has no such switch, so by day the paint would be too bright
    material.pop('emissiveTexture', None)
    material['emissiveFactor'] = [0, 0, 0]

    # MSFS's normal maps have their green channel the other way round from glTF's
    material.pop('normalTexture', None)
    material.pop('occlusionTexture', None)
