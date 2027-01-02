"""Tests of the scale given to the models AIG draws too large, on small documents built here."""

import copy
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from gltf_scale import apply_model_scale

LEARJET_45 = "JBAI Learjet 45 MSFS_LOD0.gltf"
CORNER = np.array([1.0, 2.0, 3.0, 1.0])


def moved(offset: list[float]) -> np.ndarray:
    matrix = np.eye(4)
    matrix[:3, 3] = offset
    return matrix


def worlds(gltf: dict, scene: int) -> dict[int, np.ndarray]:
    """The world matrix of each node under a scene's roots; the nodes here have translation and scale only."""
    out = {}
    todo = [(index, np.eye(4)) for index in gltf["scenes"][scene]["nodes"]]
    while todo:
        index, above = todo.pop()
        node = gltf["nodes"][index]
        own = moved(node.get("translation", [0, 0, 0])) @ np.diag([*node.get("scale", [1, 1, 1]), 1])
        out[index] = above @ own
        todo += [(child, out[index]) for child in node.get("children", [])]
    return out


def two_roots() -> dict:
    return {
        "scenes": [{"nodes": [0, 2]}],
        "nodes": [{"children": [1], "translation": [0, 1, 0]}, {"mesh": 0, "translation": [2, 0, 0]}, {"mesh": 0, "translation": [0, 0, -4]}],
        "animations": [{"channels": [{"target": {"node": 1, "path": "translation"}}]}],
    }


class ModelScaleTests(unittest.TestCase):
    """A model in the table hangs under one scaled root; any other is untouched."""

    def test_every_drawn_vertex_is_the_old_one_times_the_factor(self) -> None:
        before = two_roots()
        gltf = copy.deepcopy(before)
        apply_model_scale(gltf, LEARJET_45)
        self.assertEqual(gltf["nodes"][:3], before["nodes"])
        self.assertEqual(gltf["animations"], before["animations"])
        self.assertEqual(gltf["scenes"], [{"nodes": [3]}])
        self.assertEqual(gltf["nodes"][3]["children"], [0, 2])
        old, new = worlds(before, 0), worlds(gltf, 0)
        for index in (1, 2):
            np.testing.assert_allclose((new[index] @ CORNER)[:3], 0.82 * (old[index] @ CORNER)[:3])

    def test_every_scene_has_the_scaled_root_alone(self) -> None:
        gltf = {"scenes": [{"nodes": [0]}, {"nodes": [0, 1]}], "nodes": [{"mesh": 0}, {"mesh": 0}]}
        apply_model_scale(gltf, LEARJET_45)
        self.assertEqual(gltf["scenes"], [{"nodes": [2]}, {"nodes": [2]}])
        self.assertEqual(gltf["nodes"][2]["children"], [0, 1])

    def test_a_skinned_mesh_with_joints_under_a_root_is_scaled(self) -> None:
        before = {
            "scenes": [{"nodes": [0, 2]}],
            "nodes": [{"children": [1], "translation": [0, 1, 0]}, {"translation": [3, 0, 0]}, {"mesh": 0, "skin": 0}],
            "skins": [{"joints": [1], "inverseBindMatrices": 0}],
        }
        gltf = copy.deepcopy(before)
        apply_model_scale(gltf, LEARJET_45)
        self.assertEqual(gltf["skins"], before["skins"])
        self.assertEqual(gltf["nodes"][:3], before["nodes"])
        # glTF draws a skinned vertex where its joint's world matrix and inverse bind matrix put it
        inverse_bind = moved([-1, 0, 0])
        np.testing.assert_allclose(
            (worlds(gltf, 0)[1] @ inverse_bind @ CORNER)[:3], 0.82 * (worlds(before, 0)[1] @ inverse_bind @ CORNER)[:3]
        )

    def test_a_model_not_in_the_table_is_the_very_same_document(self) -> None:
        before = two_roots()
        gltf = copy.deepcopy(before)
        apply_model_scale(gltf, "FSLTL_B738.gltf")
        self.assertEqual(gltf, before)


if __name__ == "__main__":
    unittest.main()
