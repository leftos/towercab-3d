"""Tests of leaving out the parts MSFS shows only on a parked aircraft, on small documents built here."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from gltf_ground_parts import leave_out_ground_parts


class GroundPartsTests(unittest.TestCase):
    """Chocks, stairs, ropes, covers, the fuel hose and the power cable are drawn by no node; everything else stays."""

    def test_a_node_of_each_name_loses_its_mesh(self) -> None:
        names = ["custom_part_vis_blocks_VC", "Custom_Part_Vis_Blocks_vc_3", "custom_part_vis_covers_VC", "CUSTOM_PART_VIS_COVERS"]
        gltf = {"nodes": [{"name": name, "mesh": 0, "translation": [1, 2, 3]} for name in names]}
        leave_out_ground_parts(gltf)
        self.assertEqual(gltf["nodes"], [{"name": name, "translation": [1, 2, 3]} for name in names])

    def test_the_fuel_hose_and_the_power_cable_lose_their_meshes(self) -> None:
        gltf = {"nodes": [{"name": name, "mesh": 0} for name in ("GROUND_FuelPipe", "GROUND_GPUPipe", "GROUND_Shadow")]}
        leave_out_ground_parts(gltf)
        self.assertEqual(gltf["nodes"], [{"name": "GROUND_FuelPipe"}, {"name": "GROUND_GPUPipe"}, {"name": "GROUND_Shadow", "mesh": 0}])

    def test_every_node_under_one_loses_its_mesh_and_morph_weights(self) -> None:
        gltf = {
            "nodes": [
                {"name": "custom_part_vis_blocks_VC", "children": [1], "mesh": 0, "weights": [1.0]},
                {"name": "stairs", "children": [2], "mesh": 1},
                {"name": "step", "mesh": 2, "weights": [0.5]},
                {"name": "wing", "mesh": 3},
            ]
        }
        leave_out_ground_parts(gltf)
        self.assertEqual(
            gltf["nodes"],
            [
                {"name": "custom_part_vis_blocks_VC", "children": [1]},
                {"name": "stairs", "children": [2]},
                {"name": "step"},
                {"name": "wing", "mesh": 3},
            ],
        )

    def test_a_mesh_another_node_draws_stays_with_that_node(self) -> None:
        gltf = {"meshes": [{"primitives": [{}]}], "nodes": [{"name": "custom_part_vis_blocks_VC_0", "mesh": 0}, {"name": "door", "mesh": 0}]}
        leave_out_ground_parts(gltf)
        self.assertEqual(gltf["nodes"], [{"name": "custom_part_vis_blocks_VC_0"}, {"name": "door", "mesh": 0}])
        self.assertEqual(gltf["meshes"], [{"primitives": [{}]}])

    def test_a_node_with_a_like_name_stays(self) -> None:
        names = ["custom_part_vis_door", "custom_part_vis_blocks", "x_custom_part_vis_covers", "rear_light_covering"]
        nodes = [{"name": name, "mesh": 0} for name in names] + [{"mesh": 1}]
        gltf = {"nodes": [dict(node) for node in nodes]}
        leave_out_ground_parts(gltf)
        self.assertEqual(gltf["nodes"], nodes)


if __name__ == "__main__":
    unittest.main()
