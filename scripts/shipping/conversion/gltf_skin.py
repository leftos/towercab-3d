"""Where the skinned parts of an MSFS model stand.

The vertices of a skinned mesh are in the frame of the parent of its skin's `skeleton` node: not in
model space, and not where standard glTF skinning would put them. A converted model has no skins, so
each skinned mesh hangs on that parent, with no transform of its own.
"""

from collections.abc import Callable


def skin_joints(gltf: dict) -> set[int]:
    """The nodes some skin of the document uses as joints."""
    return {joint for skin in gltf.get('skins', []) for joint in skin.get('joints', [])}


def place_skinned_meshes(gltf: dict, warn: Callable[[str], None]) -> None:
    """Hang each skinned mesh on the parent of its skin's skeleton, and drop the skins.

    The mesh and its morph weights move to a new node at the end of the node list, so no existing node
    changes its index. The old node keeps its transform and children. A skin that names no skeleton is
    placed by its first joint; a skeleton without a parent, and a skin that names neither, put the mesh
    at the root of the scene. A node naming a skin the file lacks keeps its mesh. No primitive keeps
    joints or weights, whether or not the model has a skin.

    Args:
        gltf: The glTF document, changed in place.
        warn: Prints a conversion warning.
    """
    skins = gltf.pop('skins', [])
    nodes = gltf.get('nodes', [])
    skinned = [node for node in nodes if 'skin' in node]
    parents = {child: index for index, node in enumerate(nodes) for child in node.get('children', [])}
    for node in skinned:
        index = node.pop('skin')
        if not 0 <= index < len(skins):
            warn(f"node {node.get('name', 'unnamed')!r} names skin {index}, which the file lacks; its mesh stays where it is")
        elif 'mesh' in node:
            _move_mesh(gltf, node, parents.get(_placing_node(skins[index])))
    _remove_skin_attributes(gltf)


def _placing_node(skin: dict) -> int | None:
    """The node whose parent's frame the skin's vertices are in: its skeleton, else its first joint."""
    joints = skin.get('joints') or [None]
    return skin.get('skeleton', joints[0])


def _move_mesh(gltf: dict, node: dict, parent: int | None) -> None:
    """Move the node's mesh to a new node under `parent`, or at the root of the scene without one."""
    nodes = gltf['nodes']
    placed = {'name': f"{node.get('name', 'unnamed')}_placed", 'mesh': node.pop('mesh')}
    if 'weights' in node:
        placed['weights'] = node.pop('weights')
    nodes.append(placed)
    if parent is None:
        _scene_roots(gltf).append(len(nodes) - 1)
    else:
        nodes[parent].setdefault('children', []).append(len(nodes) - 1)


def _scene_roots(gltf: dict) -> list:
    """The root list of the default scene, made where the file has none.

    A viewer draws every node of a file without a root list, so a new one starts with every node that
    is no other node's child: all but the last, which is the one about to be added. Where each node is
    some node's child, it starts with the first.
    """
    if not gltf.get('scenes'):
        gltf['scenes'] = [{}]
        gltf['scene'] = 0
    scene = gltf['scenes'][gltf.get('scene', 0)]
    if 'nodes' not in scene:
        nodes = gltf['nodes']
        children = {child for node in nodes for child in node.get('children', [])}
        scene['nodes'] = [index for index in range(len(nodes) - 1) if index not in children] or [0]
    return scene['nodes']


def _remove_skin_attributes(gltf: dict) -> None:
    """Remove the joints and weights of every primitive, which only a skin reads."""
    for mesh in gltf.get('meshes', []):
        for primitive in mesh.get('primitives', []):
            attributes = primitive.get('attributes', {})
            for name in [name for name in attributes if name.startswith(('JOINTS_', 'WEIGHTS_'))]:
                del attributes[name]
