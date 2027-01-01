"""Tests that skinned parts stand where the aircraft has them, and the small glTF builder the pose tests share."""

import contextlib
import io
import json
import math
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))

import convert_fsltl_batch as converter

FLOAT, SHORT = 5126, 5123
CENTRED_AT_4_0_1 = [[2, 0, 0], [6, 0, 0], [4, 0, 3]]


def turn(axis: str, degrees: float) -> list[float]:
    """The quaternion of a turn about one axis."""
    half = math.radians(degrees) / 2
    return [math.sin(half) * (axis == name) for name in 'xyz'] + [math.cos(half)]


def times(a: list[float], b: list[float]) -> list[float]:
    """The quaternion product: first b, then a."""
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]


def rotated(q: list[float], v: list[float]) -> list[float]:
    return times(times(q, [*v, 0.0]), [-q[0], -q[1], -q[2], q[3]])[:3]


class Model:
    """A small MSFS-like glTF, built part by part."""

    def __init__(self) -> None:
        self.data = bytearray()
        self.gltf = {'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'skins': [],
                     'materials': [], 'textures': [], 'images': [], 'animations': [], 'accessors': [], 'bufferViews': []}

    def accessor(self, rows: list, kind: str, component: int = FLOAT) -> int:
        self.data += b'\0' * (-len(self.data) % 4)
        flat = [value for row in rows for value in (row if isinstance(row, (list, tuple)) else [row])]
        view = {'buffer': 0, 'byteOffset': len(self.data)}
        self.data += struct.pack(f"<{len(flat)}{'f' if component == FLOAT else 'H'}", *flat)
        view['byteLength'] = len(self.data) - view['byteOffset']
        self.gltf['bufferViews'].append(view)
        accessor = {'bufferView': len(self.gltf['bufferViews']) - 1, 'componentType': component, 'count': len(rows), 'type': kind}
        if kind == 'VEC3' and component == FLOAT:
            accessor.update(min=[min(c) for c in zip(*rows)], max=[max(c) for c in zip(*rows)])
        self.gltf['accessors'].append(accessor)
        return len(self.gltf['accessors']) - 1

    def add(self, key: str, value: dict) -> int:
        self.gltf[key].append(value)
        return len(self.gltf[key]) - 1

    def node(self, name: str, parent: int | None = None, **fields: object) -> int:
        index = self.add('nodes', {'name': name, **fields})
        siblings = self.gltf['scenes'][0]['nodes'] if parent is None else self.gltf['nodes'][parent].setdefault('children', [])
        siblings.append(index)
        return index

    def mesh(self, points: list, material: int | None = None, *, skinned: bool = False) -> int:
        corners = [i for k in range(1, len(points) - 1) for i in (0, k, k + 1)]
        attributes = {'POSITION': self.accessor(points, 'VEC3'), 'TEXCOORD_0': self.accessor([[0.5, 0.5]] * len(points), 'VEC2')}
        if skinned:
            attributes['JOINTS_0'] = self.accessor([[0, 0, 0, 0]] * len(points), 'VEC4', SHORT)
            attributes['WEIGHTS_0'] = self.accessor([[1.0, 0, 0, 0]] * len(points), 'VEC4')
        primitive = {'attributes': attributes, 'indices': self.accessor(corners, 'SCALAR', SHORT),
                     'extras': {'ASOBO_primitive': {'PrimitiveCount': len(corners) // 3}}}
        if material is not None:
            primitive['material'] = material
        return self.add('meshes', {'primitives': [primitive]})

    def material(self, name: str, image_uri: str, **fields: object) -> int:
        texture = self.add('textures', {'source': self.add('images', {'uri': image_uri})})
        return self.add('materials', {'name': name, 'pbrMetallicRoughness': {'baseColorTexture': {'index': texture}}, **fields})

    def clip(self, name: str, node: int, keys: list, path: str = 'rotation') -> None:
        times_of_keys = [100.0 * k / max(len(keys) - 1, 1) for k in range(len(keys))]
        sampler = {'input': self.accessor(times_of_keys, 'SCALAR'), 'output': self.accessor(keys, 'VEC4' if path == 'rotation' else 'VEC3')}
        self.add('animations', {'name': name, 'samplers': [sampler], 'channels': [{'sampler': 0, 'target': {'node': node, 'path': path}}]})

    def skinned_part(self, name: str, bone_at: list[float], bone_turn: list[float], points: list, *, skeleton: bool = True) -> int:
        """A part skinned to a bone two levels down; its vertices are in the frame of that bone's parent."""
        parent = self.node(name + '_bone1', translation=bone_at, rotation=bone_turn)
        bone = self.node(name + '_bone2', parent, translation=[1.0, 0.0, 0.0])
        return self.skinned_node(name, bone, points, skeleton=skeleton)

    def skinned_node(self, name: str, bone: int, points: list, *, skeleton: bool = True) -> int:
        """A node whose mesh is skinned to `bone`, with a transform of its own that must not count."""
        inverse = self.accessor([[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]], 'MAT4')
        skin = {'joints': [bone], 'inverseBindMatrices': inverse, **({'skeleton': bone} if skeleton else {})}
        mesh = self.mesh(points, skinned=True)
        self.node(name, mesh=mesh, skin=self.add('skins', skin), translation=[7.0, 0.0, -5.0], rotation=turn('y', 180))
        return mesh


class ConvertedModelTest(unittest.TestCase):
    """A made-up aircraft in a package of its own, converted by the converter."""

    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.aircraft = Path(temp.name) / 'pack' / 'SimObjects' / 'Airplanes' / 'T'
        (self.aircraft / 'model').mkdir(parents=True)
        (self.aircraft / 'TEXTURE').mkdir()
        Image.new('RGB', (4, 4), (200, 100, 50)).save(self.aircraft / 'TEXTURE' / 'ok.png')
        self.model = Model()

    def write_model(self, file_name: str) -> Path:
        gltf = {key: value for key, value in self.model.gltf.items() if value != []}
        gltf['buffers'] = [{'uri': 't.bin', 'byteLength': len(self.model.data)}]
        (self.aircraft / 'model' / 't.bin').write_bytes(self.model.data)
        (self.aircraft / 'model' / file_name).write_text(json.dumps(gltf), encoding='utf-8')
        return self.aircraft / 'model' / file_name

    def convert(self, file_name: str = 't.gltf') -> tuple[dict, bytes]:
        source = self.write_model(file_name)
        output = self.aircraft / 'out.glb'
        converter.convert_single_gltf(source, output, [self.aircraft / 'TEXTURE'])
        data = output.read_bytes()
        length = struct.unpack_from('<I', data, 12)[0]
        return json.loads(data[20:20 + length]), data[28 + length:]

    def convert_in_a_process(self) -> dict:
        """Converts in a process of its own, so that a walk without an end fails the test as hung."""
        source = self.write_model('t.gltf')
        output = self.aircraft / 'out.glb'
        code = ('import sys; from pathlib import Path; sys.path.insert(0, sys.argv[1]); import convert_fsltl_batch as c; '
                'c.convert_single_gltf(Path(sys.argv[2]), Path(sys.argv[3]), [])')
        arguments = [str(Path(__file__).resolve().parent), str(source), str(output)]
        try:
            subprocess.run([sys.executable, '-c', code, *arguments], check=True, capture_output=True, timeout=120)
        except subprocess.TimeoutExpired:
            self.fail('the conversion hung')
        data = output.read_bytes()
        return json.loads(data[20:20 + struct.unpack_from('<I', data, 12)[0]])

    def placed(self, gltf: dict, data: bytes) -> list[tuple[int, list[float]]]:
        """Every drawn mesh with its world centre."""
        found = []

        def visit(index: int, chain: list) -> None:
            node = gltf['nodes'][index]
            chain = [node, *chain]
            if 'mesh' in node:
                accessor = gltf['accessors'][gltf['meshes'][node['mesh']]['primitives'][0]['attributes']['POSITION']]
                start = gltf['bufferViews'][accessor['bufferView']].get('byteOffset', 0) + accessor.get('byteOffset', 0)
                points = [list(struct.unpack_from('<3f', data, start + 12 * k)) for k in range(accessor['count'])]
                for step in chain:
                    scale, turned, moved = step.get('scale', [1, 1, 1]), step.get('rotation', [0, 0, 0, 1]), step.get('translation', [0, 0, 0])
                    points = [[a + b for a, b in zip(rotated(turned, [x * y for x, y in zip(p, scale)]), moved)] for p in points]
                found.append((node['mesh'], [sum(axis) / len(points) for axis in zip(*points)]))
            for child in node.get('children', []):
                visit(child, chain)

        for root in gltf['scenes'][0]['nodes']:
            visit(root, [])
        return found

    def centres(self, gltf: dict, data: bytes) -> dict[int, list[float]]:
        return dict(self.placed(gltf, data))

    def assert_near(self, actual: list[float], expected: list[float]) -> None:
        for a, b in zip(actual, expected, strict=True):
            self.assertAlmostEqual(a, b, places=3, msg=f'{actual} is not {expected}')


class SkinPlacementTests(ConvertedModelTest):
    def test_skinned_part_lies_in_the_frame_of_its_skeletons_parent(self) -> None:
        left = self.model.skinned_part('wing_l', [3.0, 1.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1)  # both sides share the vertices
        right = self.model.skinned_part('wing_r', [-3.0, 1.0, 0.0], turn('y', 180), CENTRED_AT_4_0_1)
        gltf, data = self.convert()
        centres = self.centres(gltf, data)
        self.assert_near(centres[left], [7, 1, 1])
        self.assert_near(centres[right], [-7, 1, -1])
        self.assertNotIn('skins', gltf)
        self.assertFalse([n for n in gltf['nodes'] if 'skin' in n])
        attributes = {name for mesh in gltf['meshes'] for part in mesh['primitives'] for name in part['attributes']}
        self.assertFalse({name for name in attributes if name.startswith(('JOINTS_', 'WEIGHTS_'))})

    def test_part_whose_skeleton_is_a_scene_root_lies_in_model_space(self) -> None:
        bone = self.model.node('bone', translation=[9.0, 9.0, 9.0])
        leg = self.model.skinned_node('leg', bone, CENTRED_AT_4_0_1)
        self.assert_near(self.centres(*self.convert())[leg], [4, 0, 1])

    def test_skin_without_a_skeleton_takes_the_parent_of_its_first_joint(self) -> None:
        part = self.model.skinned_part('flap', [3.0, 1.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1, skeleton=False)
        self.assert_near(self.centres(*self.convert())[part], [7, 1, 1])

    def test_skinned_part_named_l_is_not_mirrored_when_it_lies_on_the_left(self) -> None:
        leg = self.model.skinned_part('L_LEG', [0.0, 0.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1)
        self.assert_near(self.centres(*self.convert())[leg], [4, 0, 1])

    def test_skinned_slat_is_drawn_like_any_part(self) -> None:
        slat = self.model.skinned_part('l_slat1', [3.0, 1.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1)
        self.assert_near(self.centres(*self.convert())[slat], [7, 1, 1])

    def test_child_of_a_skinned_node_stays_where_it_was(self) -> None:
        self.model.skinned_part('wing', [3.0, 1.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1)
        light = self.model.mesh(CENTRED_AT_4_0_1)
        self.model.node('light', len(self.model.gltf['nodes']) - 1, mesh=light)
        self.assert_near(self.centres(*self.convert())[light], [3, 0, -6])

    def test_unskinned_mesh_is_untouched(self) -> None:
        self.model.skinned_part('wing', [3.0, 1.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1)
        hull = self.model.mesh(CENTRED_AT_4_0_1)
        index = self.model.node('hull', mesh=hull, translation=[1.0, 2.0, 3.0])
        gltf, _ = self.convert()
        self.assertEqual(gltf['nodes'][index], {'name': 'hull', 'mesh': hull, 'translation': [1.0, 2.0, 3.0]})

    def test_mesh_of_two_skinned_nodes_is_drawn_twice(self) -> None:
        mesh = self.model.skinned_part('wheel_a', [3.0, 0.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1)
        other = self.model.skinned_part('wheel_b', [-9.0, 0.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1)
        self.model.gltf['nodes'][-1]['mesh'] = mesh
        del self.model.gltf['meshes'][other]
        found = sorted(centre[0] for index, centre in self.placed(*self.convert()) if index == mesh)
        self.assert_near(found, [-5, 7])

    def test_skin_without_joints_that_names_its_skeleton_takes_that_parent(self) -> None:
        part = self.model.skinned_part('flap', [3.0, 1.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1)
        del self.model.gltf['skins'][0]['joints']
        self.assert_near(self.centres(*self.convert())[part], [7, 1, 1])

    def test_skin_with_no_joint_and_no_skeleton_hangs_its_mesh_on_the_scene(self) -> None:
        part = self.model.skinned_part('flap', [3.0, 1.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1, skeleton=False)
        self.model.gltf['skins'][0]['joints'] = []
        self.assert_near(self.centres(*self.convert())[part], [4, 0, 1])

    def test_node_naming_a_skin_the_file_lacks_keeps_its_mesh(self) -> None:
        for skins in ('other skins', 'no skins'):
            with self.subTest(skins):
                self.model = Model()
                part = self.model.skinned_part('flap', [3.0, 1.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1)
                self.model.gltf['nodes'][-1]['skin'] = 5
                if skins == 'no skins':
                    self.model.gltf['skins'] = []
                with contextlib.redirect_stderr(io.StringIO()) as warnings:
                    gltf, data = self.convert()
                self.assert_near(self.centres(gltf, data)[part], [3, 0, -6])
                self.assertFalse([node for node in gltf['nodes'] if 'skin' in node])
                self.assertIn('flap', warnings.getvalue())

    def test_skinned_node_without_a_mesh_loses_its_skin(self) -> None:
        self.model.skinned_part('wing', [3.0, 1.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1)
        self.model.node('empty', skin=0)
        gltf, _ = self.convert()
        self.assertFalse([node for node in gltf['nodes'] if 'skin' in node])

    def test_morph_weights_move_with_the_mesh(self) -> None:
        self.model.skinned_part('wing', [3.0, 1.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1)
        self.model.gltf['nodes'][-1]['weights'] = [0.5]
        gltf, _ = self.convert()
        self.assertEqual([node.get('weights') for node in gltf['nodes'] if 'mesh' in node], [[0.5]])
        self.assertEqual(len([node for node in gltf['nodes'] if 'weights' in node]), 1)

    def test_skinned_part_of_a_file_without_a_scene_gets_one(self) -> None:
        for scenes in ([], [{}]):
            with self.subTest(scenes=scenes):
                self.model = Model()
                bone = self.model.node('bone')
                self.model.skinned_node('leg', bone, CENTRED_AT_4_0_1)
                hull = self.model.node('hull', mesh=self.model.mesh(CENTRED_AT_4_0_1))
                self.model.node('light', hull)
                self.model.gltf['scenes'] = scenes
                del self.model.gltf['scene']
                gltf, _ = self.convert()
                self.assertEqual(gltf['scenes'][0]['nodes'], [0, 1, hull, len(gltf['nodes']) - 1])

    def test_new_root_list_of_nodes_that_all_hang_in_a_circle_holds_the_first(self) -> None:
        self.model.skinned_part('flap', [3.0, 1.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1, skeleton=False)
        self.model.gltf['skins'][0]['joints'] = []
        nodes = self.model.gltf['nodes']
        flap = len(nodes) - 1
        nodes[0]['children'] = [1]
        nodes[1]['children'] = [flap]
        nodes[flap]['children'] = [0]
        del self.model.gltf['scene']
        self.model.gltf['scenes'] = []
        gltf = self.convert_in_a_process()
        self.assertEqual(gltf['scenes'][0]['nodes'], [0, len(gltf['nodes']) - 1])

    def test_a_model_without_skins_loses_joints_and_weights(self) -> None:
        mesh = self.model.mesh(CENTRED_AT_4_0_1)
        attributes = self.model.gltf['meshes'][mesh]['primitives'][0]['attributes']
        count = len(CENTRED_AT_4_0_1)
        attributes['JOINTS_0'] = self.model.accessor([[0, 0, 0, 0]] * count, 'VEC4', SHORT)
        attributes['WEIGHTS_0'] = self.model.accessor([1.0] * count, 'SCALAR')
        self.model.node('hull', mesh=mesh)
        gltf, _ = self.convert()
        self.assertEqual(sorted(gltf['meshes'][0]['primitives'][0]['attributes']), ['POSITION', 'TEXCOORD_0'])


if __name__ == '__main__':
    unittest.main()
