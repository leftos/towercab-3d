"""Tests that the skinned flaperons of AIG's 787 stand level, on small documents built here."""

import copy
import struct
import unittest

import numpy as np
from test_gltf_skin import SHORT, ConvertedModelTest, rotated, turn

import gltf_skin_pose

INNER, OUTER = [1.0, 0.0, 0.0], [5.0, 0.0, 0.0]
POINTS = [[0, 0, 0], [2, 0, 0], [2, 0, -2], [4, 0, 0], [6, 0, -2], [3, 0, -2]]
NORMALS = [[0.0, 1.0, 0.0]] * 6
JOINTS = [[0, 9, 0, 0]] * 3 + [[1, 9, 0, 0]] * 2 + [[0, 1, 0, 0]]
WEIGHTS = [[1.0, 0, 0, 0]] * 5 + [[0.5, 0.5, 0, 0]]
# Each joint's turn at the start, the middle and the end of its clip
TURNS = ((30, 10, -20), (30, -10, -50))


def moved(point: list[float], pivot: list[float], degrees: float) -> list[float]:
    return [a + b for a, b in zip(rotated(turn('x', degrees), [a - b for a, b in zip(point, pivot)]), pivot)]


def level_points() -> list[list[float]]:
    """The points once each joint stands at the middle of its clip: turned by -20 and -40 degrees from the start."""
    inner, outer = ([moved(point, pivot, degrees) for point in POINTS] for pivot, degrees in ((INNER, -20), (OUTER, -40)))
    return inner[:3] + outer[3:5] + [[(a + b) / 2 for a, b in zip(inner[5], outer[5])]]


def level_normals() -> list[list[float]]:
    """A normal halfway between two equal turns about one axis is turned by their mean."""
    return [rotated(turn('x', degrees), [0, 1, 0]) for degrees in (-20, -20, -20, -40, -40, -30)]


class FlaperonTest(ConvertedModelTest):
    def flaperon(self, clip: str) -> dict:
        """A part skinned to two joints under a turned wing, its clip at the start; returns its primitive."""
        model = self.model
        wing = model.node('wing', translation=[3.0, 1.0, 0.0], rotation=turn('y', 25))
        bones = [model.node(f'bone{index}', wing, translation=at, rotation=turn('x', turns[0]))
                 for index, (at, turns) in enumerate(zip((INNER, OUTER), TURNS))]
        mesh = model.mesh(POINTS)
        primitive = model.gltf['meshes'][mesh]['primitives'][0]
        primitive['attributes'].update(
            NORMAL=model.accessor(NORMALS, 'VEC3'), JOINTS_0=model.accessor(JOINTS, 'VEC4', SHORT), WEIGHTS_0=model.accessor(WEIGHTS, 'VEC4'),
        )
        model.node('flaperon', mesh=mesh, skin=model.add('skins', {'joints': bones, 'skeleton': bones[0]}))
        times = model.accessor([0.0, 50.0, 100.0], 'SCALAR')
        samplers = [{'input': times, 'output': model.accessor([turn('x', degrees) for degrees in turns], 'VEC4')} for turns in TURNS]
        channels = [{'sampler': index, 'target': {'node': bone, 'path': 'rotation'}} for index, bone in enumerate(bones)]
        model.add('animations', {'name': clip, 'samplers': samplers, 'channels': channels})
        return primitive

    def rows(self, converted: tuple[dict, bytes], name: str, mesh: int = 0) -> list[list[float]]:
        """The vectors of one attribute of a mesh's first primitive."""
        gltf, data = converted
        accessor = gltf['accessors'][gltf['meshes'][mesh]['primitives'][0]['attributes'][name]]
        start = gltf['bufferViews'][accessor['bufferView']].get('byteOffset', 0) + accessor.get('byteOffset', 0)
        return [list(struct.unpack_from('<3f', data, start + 12 * index)) for index in range(accessor['count'])]

    def assert_rows(self, actual: list, expected: list) -> None:
        np.testing.assert_allclose(actual, expected, atol=1e-5)


class LevelTests(FlaperonTest):
    def test_vertices_and_normals_stand_where_the_middle_of_the_clip_puts_them(self) -> None:
        for clip in ('Flaperon_L', 'Flaperon_R'):
            with self.subTest(clip=clip):
                self.setUp()
                self.flaperon(clip)
                converted = self.convert()
                self.assert_rows(self.rows(converted, 'POSITION'), level_points())
                self.assert_rows(self.rows(converted, 'NORMAL'), level_normals())

    def test_mesh_under_a_clip_of_another_name_stays(self) -> None:
        for clip in ('Flaperon_L_2', 'flaperon_l', 'Flaps', 'l_aileron_percent_key'):
            with self.subTest(clip=clip):
                self.setUp()
                self.flaperon(clip)
                converted = self.convert()
                self.assert_rows(self.rows(converted, 'POSITION'), POINTS)
                self.assert_rows(self.rows(converted, 'NORMAL'), NORMALS)

    def test_lists_shared_with_another_part_stay_whole_for_it(self) -> None:
        shared = self.flaperon('Flaperon_L')
        attributes = {name: shared['attributes'][name] for name in ('POSITION', 'NORMAL')}
        self.model.node('tip', mesh=self.model.add('meshes', {'primitives': [{'attributes': attributes, 'indices': shared['indices']}]}))
        converted = self.convert()
        self.assert_rows(self.rows(converted, 'POSITION'), level_points())
        self.assert_rows(self.rows(converted, 'POSITION', mesh=1), POINTS)
        self.assert_rows(self.rows(converted, 'NORMAL', mesh=1), NORMALS)

    def test_only_the_primitives_own_part_of_the_lists_is_moved(self) -> None:
        part = self.flaperon('Flaperon_L')
        part['indices'] = self.model.accessor([5, 5, 5, 0, 1, 2], 'SCALAR', SHORT)
        part['extras']['ASOBO_primitive'] = {'StartIndex': 3, 'PrimitiveCount': 1, 'BaseVertexIndex': 2}
        self.assert_rows(self.rows(self.convert(), 'POSITION'), level_points()[2:5])


class UnreadableTests(FlaperonTest):
    def test_mesh_that_cannot_be_read_stays_with_one_warning(self) -> None:
        broken = {
            'sparse list': lambda gltf, lists: gltf['accessors'][lists['POSITION']].update(sparse={}),
            'unknown type': lambda gltf, lists: gltf['accessors'][lists['WEIGHTS_0']].update(type='MAT2'),
            'list past the buffer': lambda gltf, lists: gltf['accessors'][lists['NORMAL']].update(count=9999),
            'vertex past the list': lambda gltf, lists: gltf['accessors'][lists['POSITION']].update(count=4),
            'joint past the skin': lambda gltf, lists: gltf['skins'][0]['joints'].pop(),
            'no weights': lambda gltf, lists: lists.pop('WEIGHTS_0'),
        }
        for name, breaks in broken.items():
            with self.subTest(name):
                self.setUp()
                lists = self.flaperon('Flaperon_L')['attributes']
                gltf = self.model.gltf
                breaks(gltf, lists)
                before, warnings = copy.deepcopy(gltf), []
                gltf_skin_pose.pose_skinned_meshes(gltf, self.model.data, warnings.append)
                self.assertEqual(gltf, before)
                self.assertEqual(len(warnings), 1, warnings)


if __name__ == '__main__':
    unittest.main()
