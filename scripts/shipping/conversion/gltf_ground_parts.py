"""The parts MSFS shows only on a parked aircraft: chocks, open doors with stairs, tie-down ropes, covers, a fuel hose and a power cable.

A package's behaviour file shows them while the aircraft stands still with its lights off, and the app draws none of them.
"""

# The starts of the names of such nodes, lower case
GROUND_PART_PREFIXES = ("custom_part_vis_blocks_vc", "custom_part_vis_covers", "ground_fuelpipe", "ground_gpupipe")


def leave_out_ground_parts(gltf: dict) -> None:
    """Take the mesh and morph weights from every ground part node and its descendants.

    The nodes themselves stay, so indices and clips stay valid.

    Args:
        gltf: The glTF document, changed in place.
    """
    nodes = gltf.get("nodes", [])
    todo = [index for index, node in enumerate(nodes) if node.get("name", "").lower().startswith(GROUND_PART_PREFIXES)]
    while todo:
        node = nodes[todo.pop()]
        node.pop("mesh", None)
        node.pop("weights", None)
        todo += node.get("children", [])
