"""Tests that control surfaces stand neutral and that wing flex leaves the parts on the stripped wing."""

import contextlib
import io
import random
import unittest

from test_gltf_skin import CENTRED_AT_4_0_1, SHORT, ConvertedModelTest, Model, converter, times, turn

FLAT_SURFACE = [[0, 0, 0], [4, 0, 0], [4, 0, -1], [2, 0, -1], [1, 0, -1], [0, 0, -1]]
# A flat surface with one point above its trailing edge: weighted by repetition, that point would tilt the fitted plane
RIDGED_SURFACE = [[0, 0, 0], [4, 0, 0], [4, 0, -4], [2, 0, -4], [1, 0, -4], [0, 0, -4], [2, 1.0, -4]]
# Four times as deep as the flat surface, so that as a tab it outweighs the surface it hangs on
DEEP_SURFACE = [[x, y, 4 * z] for x, y, z in FLAT_SURFACE]
HINGE = turn('y', 25)


def deflected(degrees: float) -> list[float]:
    return times(HINGE, turn('x', degrees))


class SurfaceTest(ConvertedModelTest):
    def surface(
        self, clip: str, keys: list, *, points: list = FLAT_SURFACE, file_name: str = 't.gltf', path: str = 'rotation'
    ) -> list[float]:
        """The baked value of a surface that lies behind its hinge and rests at its clip's first key."""
        self.model = Model()
        mesh = self.model.mesh(points)
        rest = {'rotation' if path == 'rotation' else 'translation': keys[0]}
        node = self.model.node('surface', mesh=mesh, **rest)
        self.model.clip(clip, node, keys, path)
        gltf, _ = self.convert(file_name)
        return gltf['nodes'][node][path]

    def assert_turned(self, actual: list[float], expected: list[float]) -> None:
        dot = abs(sum(a * b for a, b in zip(actual, expected, strict=True)))
        self.assertAlmostEqual(dot, 1.0, places=6, msg=f'{actual} is not {expected}')


class RudderAndAileronTests(SurfaceTest):
    def test_rudder_stands_at_the_middle_of_its_clip(self) -> None:
        hinge = turn('x', -30)  # a swept hinge: no key is near identity
        keys = [times(hinge, turn('y', degrees)) for degrees in (20, 10, 0, -10, -20)]
        self.assert_turned(self.surface('AI_Rudder_wind_deflect', keys), hinge)

    def test_aileron_stands_at_the_middle_of_its_clip(self) -> None:
        keys = [deflected(20), deflected(0), deflected(-20)]
        self.assert_turned(self.surface('l_aileron_percent_key', keys), HINGE)

    def test_777_flaperon_stands_at_the_start(self) -> None:
        keys = [deflected(20), deflected(0), deflected(-20)]
        self.assert_turned(self.surface('inner_aileron', keys), keys[0])

    def test_middle_between_two_keys_is_turned_the_shorter_way(self) -> None:
        keys = [deflected(0), [-value for value in deflected(40)]]
        self.assert_turned(self.surface('rudder', keys), deflected(20))

    def test_clip_with_one_key_takes_it(self) -> None:
        self.assert_turned(self.surface('rudder', [deflected(15)]), deflected(15))

    def test_translation_of_a_surface_clip_is_taken_at_the_middle(self) -> None:
        self.assert_near(self.surface('rudder', [[0, 0, 0], [0, 4, 0]], path='translation'), [0, 2, 0])

    def test_spoiler_aileron_clip_keeps_its_first_key(self) -> None:
        keys = [deflected(20), deflected(40), deflected(60)]
        self.assert_turned(self.surface('spoiler_UTT787_aileron', keys), keys[0])

    def test_a340_500_and_600_ailerons_stand_at_three_quarters(self) -> None:
        keys = [deflected(degrees) for degrees in (0, 10, 20, 30, 40)]
        for file_name in ('TFS_Airbus_A340-500.gltf', 'TFS_Airbus_A340-600_LOD0.gltf'):
            for clip in ('l_aileron_key', 'r_aileron_key'):
                with self.subTest(file_name=file_name, clip=clip):
                    self.assert_turned(self.surface(clip, keys, file_name=file_name), deflected(30))

    def test_same_aileron_clip_of_another_aircraft_stands_at_the_middle(self) -> None:
        keys = [deflected(degrees) for degrees in (0, 10, 20, 30, 40)]
        self.assert_turned(self.surface('l_aileron_key', keys, file_name='Phenom300.gltf'), deflected(20))


class ElevatorTests(SurfaceTest):
    def assert_level_end(self, points: list) -> None:
        level, down = HINGE, deflected(20)
        for name, keys in {'level at the end': [down, level], 'level at the start': [level, down]}.items():
            with self.subTest(name):
                self.assert_turned(self.surface('elevator', keys, points=points), level)

    def test_elevator_level_at_an_end_stands_there(self) -> None:
        self.assert_level_end(FLAT_SURFACE)

    def test_elevator_level_at_neither_end_stands_at_the_middle(self) -> None:
        self.assert_turned(self.surface('elevator_trim', [deflected(10), deflected(30)]), deflected(20))

    def test_pitch_does_not_depend_on_the_order_of_the_vertices(self) -> None:
        points = list(RIDGED_SURFACE)
        random.Random(855).shuffle(points)
        self.assert_level_end(points)

    def test_pitch_does_not_depend_on_repeated_vertices(self) -> None:
        self.assert_level_end(RIDGED_SURFACE + [RIDGED_SURFACE[-1]] * 200)

    def test_pitch_does_not_depend_on_the_size_of_the_part(self) -> None:
        for size in (0.01, 100.0):
            with self.subTest(size=size):
                self.assert_level_end([[size * value for value in point] for point in RIDGED_SURFACE])

    def test_part_of_five_distinct_points_takes_the_middle(self) -> None:
        points = FLAT_SURFACE[:5] * 2
        self.assert_turned(self.surface('elevator', [deflected(20), deflected(0)], points=points), deflected(10))

    def test_pitch_does_not_depend_on_the_order_of_the_clips(self) -> None:
        baked = []
        for order in ((0, 1), (1, 0)):
            self.model = Model()
            elevator = self.model.node('elevator', mesh=self.model.mesh(FLAT_SURFACE), rotation=deflected(20))
            tab = self.model.node('tab', elevator, mesh=self.model.mesh(DEEP_SURFACE), rotation=turn('x', 60), translation=[0, 0, -1])
            clips = [('elevator', elevator, [deflected(20), deflected(0)]), ('elevator_trim', tab, [turn('x', 60), turn('x', -60)])]
            for index in order:
                self.model.clip(*clips[index])
            gltf, _ = self.convert()
            baked.append([gltf['nodes'][node]['rotation'] for node in (elevator, tab)])
        for rotations in baked:
            for rotation, expected in zip(rotations, (HINGE, turn('x', 0)), strict=True):
                self.assert_turned(rotation, expected)

    def test_tab_under_a_tab_is_left_out_of_the_elevator(self) -> None:
        elevator = self.model.node('elevator', mesh=self.model.mesh(FLAT_SURFACE), rotation=deflected(20))
        tab = self.model.node('tab', elevator, mesh=self.model.mesh(DEEP_SURFACE), rotation=turn('x', 60), translation=[0, 0, -1])
        small = self.model.node('small_tab', tab, mesh=self.model.mesh(DEEP_SURFACE), rotation=turn('x', 60), translation=[0, 0, -4])
        self.model.clip('elevator', elevator, [deflected(20), deflected(0)])
        for node in (tab, small):
            self.model.clip('elevator_trim', node, [turn('x', 60), turn('x', -60)])
        gltf, _ = self.convert()
        for node, expected in ((elevator, HINGE), (tab, turn('x', 0)), (small, turn('x', 0))):
            self.assert_turned(gltf['nodes'][node]['rotation'], expected)

    def test_elevator_that_is_only_its_tabs_is_measured_with_them(self) -> None:
        elevator = self.model.node('elevator', rotation=deflected(20))
        tab = self.model.node('tab', elevator, mesh=self.model.mesh(FLAT_SURFACE))
        self.model.clip('elevator', elevator, [deflected(20), deflected(0)])
        self.model.clip('elevator_trim', tab, [turn('x', 0), turn('x', 0)])
        self.assert_turned(self.convert()[0]['nodes'][elevator]['rotation'], HINGE)

    def test_each_node_of_a_clip_has_its_own_level_end(self) -> None:
        nodes = [self.model.node(name, mesh=self.model.mesh(FLAT_SURFACE)) for name in ('left', 'right')]
        for node, keys in zip(nodes, ([deflected(0), deflected(20)], [deflected(20), deflected(0)])):
            self.model.clip('elevator', node, keys)
        animations = self.model.gltf['animations']
        second = animations.pop()
        animations[0]['samplers'] += second['samplers']
        animations[0]['channels'] += [{**second['channels'][0], 'sampler': 1}]
        gltf, _ = self.convert()
        for node in nodes:
            self.assert_turned(gltf['nodes'][node]['rotation'], HINGE)


class ElevatorMiddleTests(SurfaceTest):
    def assert_stands(self, first: float, last: float, expected: float) -> None:
        self.assert_turned(self.surface('elevator', [deflected(first), deflected(last)]), deflected(expected))

    def test_elevator_level_in_the_middle_stands_there(self) -> None:
        self.assert_stands(-7, 7, 0)

    def test_end_more_level_than_the_middle_is_taken(self) -> None:
        self.assert_stands(-6, 20, -6)

    def test_end_a_little_less_level_than_the_middle_is_taken(self) -> None:
        keys = [turn('x', -4), turn('x', 7.8)]  # 4 degrees at the start, 1.9 in the middle
        self.assert_turned(self.surface('elevator', keys), keys[0])

    def test_middle_far_more_level_than_the_better_end_is_taken(self) -> None:
        keys = [turn('x', -7.5), turn('x', 8.5)]  # 7.5 degrees at the start, 0.5 in the middle
        self.assert_turned(self.surface('elevator', keys), turn('x', 0.5))

    def test_droop_from_level_stands_at_the_start(self) -> None:
        self.assert_stands(0, 20, 0)

    def test_droop_to_level_stands_at_the_end(self) -> None:
        self.assert_stands(20, 0, 0)

    def test_elevator_with_no_level_time_stands_at_the_middle(self) -> None:
        self.assert_stands(9.7, 30, 19.85)

    def test_tab_is_measured_on_its_elevator_at_neutral(self) -> None:
        shallow = [[x, y, z / 4] for x, y, z in FLAT_SURFACE]
        for order in ((0, 1), (1, 0)):
            with self.subTest(order=order):
                self.model = Model()
                elevator = self.model.node('elevator', mesh=self.model.mesh(FLAT_SURFACE), rotation=deflected(20))
                tab = self.model.node('tab', elevator, mesh=self.model.mesh(shallow), translation=[0, 0, -1])
                clips = [('elevator', elevator, [deflected(20), deflected(0)]), ('elevator_trim', tab, [turn('x', -20), turn('x', 20)])]
                for index in order:
                    self.model.clip(*clips[index])
                gltf, _ = self.convert()
                self.assert_turned(gltf['nodes'][elevator]['rotation'], HINGE)
                self.assert_turned(gltf['nodes'][tab]['rotation'], turn('x', 0))


class InterpolationTests(SurfaceTest):
    def rudder(self, keys: list, interpolation: str, output: list | None = None) -> list[float]:
        node = self.model.node('surface', mesh=self.model.mesh(FLAT_SURFACE), rotation=keys[0])
        self.model.clip('rudder', node, keys)
        sampler = self.model.gltf['animations'][0]['samplers'][0]
        sampler['interpolation'] = interpolation
        if output is not None:
            sampler['output'] = self.model.accessor(output, 'VEC4')
        return self.convert()[0]['nodes'][node]['rotation']

    def test_cubic_spline_blends_between_its_value_elements(self) -> None:
        keys = [deflected(20), deflected(0), deflected(-20)]
        output = [element for key in keys for element in (deflected(70), key, deflected(80))]
        self.assert_turned(self.rudder(keys, 'CUBICSPLINE', output), HINGE)

    def test_step_gives_the_earlier_key(self) -> None:
        keys = [deflected(20), deflected(-20)]
        self.assert_turned(self.rudder(keys, 'STEP'), keys[0])


class UnreadableClipTests(SurfaceTest):
    """Data the surface rules cannot use never fails the model."""

    def elevator(self, points: list = FLAT_SURFACE) -> int:
        """An elevator that droops from level at its end; returns its node."""
        node = self.model.node('surface', mesh=self.model.mesh(points), rotation=deflected(20))
        self.model.clip('elevator', node, [deflected(20), deflected(0)])
        return node

    def baked(self, node: int) -> list[float]:
        return self.convert()[0]['nodes'][node]['rotation']

    def test_clip_that_cannot_be_read_keeps_its_first_key_with_one_warning(self) -> None:
        for fault in ('no buffer view', 'past the buffer'):
            with self.subTest(fault):
                self.model = Model()
                parent = self.elevator()
                child = self.model.node('child', parent, mesh=self.model.mesh(FLAT_SURFACE))
                animation = self.model.gltf['animations'][0]
                animation['samplers'].append(dict(animation['samplers'][0]))
                animation['channels'].append({'sampler': 1, 'target': {'node': child, 'path': 'rotation'}})
                times_of_keys = self.model.gltf['accessors'][animation['samplers'][0]['input']]
                if fault == 'no buffer view':
                    del times_of_keys['bufferView']
                else:
                    times_of_keys['count'] = 100000
                with contextlib.redirect_stderr(io.StringIO()) as warnings:
                    gltf, _ = self.convert()
                for node in (parent, child):
                    self.assert_turned(gltf['nodes'][node]['rotation'], deflected(20))
                self.assertEqual(warnings.getvalue().count("'elevator'"), 1, warnings.getvalue())

    def test_children_that_go_in_a_circle_end(self) -> None:
        node = self.elevator()
        child = self.model.node('child', node)
        self.model.gltf['nodes'][child]['children'] = [node]
        self.convert_in_a_process()

    def test_elevator_of_a_file_without_a_scene_is_measured(self) -> None:
        for scenes in ([], [{}]):
            with self.subTest(scenes=scenes):
                self.model = Model()
                node = self.elevator()
                self.model.gltf['scenes'] = scenes
                del self.model.gltf['scene']
                self.assert_turned(self.baked(node), HINGE)

    def test_index_past_the_vertices_is_left_out_of_the_pitch(self) -> None:
        node = self.elevator()
        primitive = self.model.gltf['meshes'][0]['primitives'][0]
        corners = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 1, 99]
        primitive['indices'] = self.model.accessor(corners, 'SCALAR', SHORT)
        primitive['extras']['ASOBO_primitive']['PrimitiveCount'] = len(corners) // 3
        self.assert_turned(self.baked(node), HINGE)

    def test_point_that_is_not_finite_is_left_out_of_the_pitch(self) -> None:
        node = self.elevator(FLAT_SURFACE + [[float('nan'), 0, 0]])
        self.assert_turned(self.baked(node), HINGE)

    def test_vertices_that_cannot_be_read_give_no_pitch(self) -> None:
        for fault in ('no buffer view', 'sparse'):
            with self.subTest(fault):
                self.model = Model()
                node = self.elevator()
                positions = self.model.gltf['accessors'][self.model.gltf['meshes'][0]['primitives'][0]['attributes']['POSITION']]
                if fault == 'sparse':
                    positions['sparse'] = {'count': 0}
                else:
                    del positions['bufferView']
                self.assert_turned(self.baked(node), deflected(10))

    def test_clip_without_keys_leaves_the_node_alone(self) -> None:
        for name in ('rudder', 'Flaps'):
            with self.subTest(name):
                self.model = Model()
                node = self.model.node('surface', mesh=self.model.mesh(FLAT_SURFACE), rotation=deflected(5))
                self.model.clip(name, node, [])
                self.assert_turned(self.baked(node), deflected(5))

    def test_clip_with_fewer_values_than_times_counts_the_common_keys(self) -> None:
        node = self.model.node('surface', mesh=self.model.mesh(FLAT_SURFACE))
        self.model.clip('rudder', node, [deflected(20), deflected(-20), deflected(-20)])
        self.model.gltf['animations'][0]['samplers'][0]['output'] = self.model.accessor([deflected(20), deflected(-20)], 'VEC4')
        self.assert_turned(self.baked(node), HINGE)


class NotFiniteTests(SurfaceTest):
    def pose(self, clip: str, keys: list, *, times_of_keys: list | None = None) -> tuple[list[float], str]:
        """The baked rotation of a surface that rests at 5 degrees, and what the converter warned."""
        node = self.model.node('surface', mesh=self.model.mesh(FLAT_SURFACE), rotation=deflected(5))
        self.model.clip(clip, node, keys)
        if times_of_keys is not None:
            self.model.gltf['animations'][0]['samplers'][0]['input'] = self.model.accessor(times_of_keys, 'SCALAR')
        with contextlib.redirect_stderr(io.StringIO()) as warnings:
            gltf, _ = self.convert()
        return gltf['nodes'][node]['rotation'], warnings.getvalue()

    def test_surface_clip_with_a_key_or_time_that_is_not_finite_keeps_its_first_key(self) -> None:
        keys = [deflected(20), deflected(0), deflected(-20)]
        faults = {'nan key': ([keys[0], [float('nan')] * 4, keys[2]], None), 'infinite key': ([keys[0], [float('inf')] * 4, keys[2]], None),
                  'nan time': (keys, [0.0, 50.0, float('nan')]), 'infinite time': (keys, [0.0, 50.0, float('inf')])}
        for name, (values, times_of_keys) in faults.items():
            with self.subTest(name):
                self.model = Model()
                rotation, warnings = self.pose('rudder', values, times_of_keys=times_of_keys)
                self.assert_turned(rotation, keys[0])
                self.assertEqual(warnings.count("'rudder'"), 1, warnings)

    def test_first_key_that_is_not_finite_leaves_the_node_alone(self) -> None:
        rotation, warnings = self.pose('Flaps', [[float('nan')] * 4, deflected(20)])
        self.assert_turned(rotation, deflected(5))
        self.assertEqual(warnings.count("'Flaps'"), 1, warnings)

    def test_later_key_that_is_not_finite_is_no_neutral_key(self) -> None:
        keys = [turn('y', -40), [0.0, 0.0, 0.0, float('nan')], turn('y', 40)]
        rotation, _ = self.pose('front_wheel_steering', keys)
        self.assert_turned(rotation, keys[0])

    def test_number_that_is_not_finite_elsewhere_fails_the_livery_by_name(self) -> None:
        self.model.node('hull', mesh=self.model.mesh(FLAT_SURFACE), translation=[float('nan'), 0, 0])
        source = self.write_model('t.gltf')
        output = self.aircraft / 'out.glb'
        with self.assertRaisesRegex(ValueError, 'Test Livery.*not finite'):
            converter.convert_single_gltf(source, output, [], source_metadata={'livery_title': 'Test Livery'})
        self.assertFalse(output.exists())


# A leg whose own rest turn hides where straight is: no key of a clip on it need be near identity there
LEG = turn('z', -41)
# The names the app's steering pattern is tested with, so that the two cannot part unseen
STEERING_NAMES = (
    'custom_anim_C_WHEEL_LR c_wheel c_wheel_key GEAR_STEER GEAR_Steering center_gear_steer front_gear_steer nose_steer '
    'nose_steering custom_anim_GEAR_CENTER_STEER_ANGLE_03 GEAR_STEER_1 custom_anim_C_WHEEL_LR_0_12 Steering'
).split()
OTHER_NAMES = ['STEER_GEAR_L', 'STEER_GEAR_R', 'c_tire_key', 'c_wheel_spin', 'l_gear_steer', 'GEAR_STEER_L', 'c_gear', 'Steering_L']


def steered(degrees: float) -> list[float]:
    return times(LEG, turn('z', degrees))


class SteeringTests(SurfaceTest):
    def test_full_turn_stands_where_it_starts(self) -> None:
        keys = [steered(3.6 * step) for step in range(100)]  # the FSLTL 737-800: its key at 39.6 degrees is near identity
        self.assert_turned(self.surface('GEAR_STEER', keys), keys[0])

    def test_sweep_from_side_to_side_stands_at_its_middle_key(self) -> None:
        sweeps = {
            'rests at full lock': ([0, 40, 40, 80], 40),  # the AIG 737-800
            'holds full lock first': ([0, 0, 90, 180], 90),  # the Falcon 7X
            'has uneven sides': ([0, 71, 162], 71),  # the AIG Piper Arrow
        }
        for name, (degrees, straight) in sweeps.items():
            with self.subTest(name):
                self.assert_turned(self.surface('custom_anim_C_WHEEL_LR', [turn('y', d) for d in degrees]), turn('y', straight))

    def test_rest_pose_ahead_of_the_sweep_is_left_out(self) -> None:
        keys = [turn('y', d) for d in (0, 50, 0, -50)]
        self.assert_turned(self.surface('custom_anim_C_WHEEL_LR', keys), turn('y', 0))

    def test_neutral_key_may_have_the_other_sign(self) -> None:
        keys = [turn('y', -90), [0.0, 0.0, 0.0, -1.0], turn('y', 90)]  # the AIG CRJ-1000
        self.assert_turned(self.surface('custom_anim_C_WHEEL_LR', keys), turn('y', 0))

    def test_piston_that_turns_farther_than_the_wheel_does_not_give_the_time(self) -> None:
        wheel, piston = (self.model.node(name, mesh=self.model.mesh(FLAT_SURFACE)) for name in ('wheel', 'piston'))
        for node, degrees in ((wheel, (0, 40, 80, 80)), (piston, (0, 0, 125, 250))):
            self.model.clip('GEAR_STEER', node, [turn('y', d) for d in degrees])
        animations = self.model.gltf['animations']
        second = animations.pop()
        animations[0]['samplers'] += second['samplers']
        animations[0]['channels'] += [{**second['channels'][0], 'sampler': 1}]
        gltf, _ = self.convert()
        self.assert_turned(gltf['nodes'][wheel]['rotation'], turn('y', 40))

    def test_sweep_without_a_neutral_keeps_its_key_nearest_none(self) -> None:
        keys = [turn('y', d) for d in (-46, -30, 2, 26)]
        self.assert_turned(self.surface('GEAR_STEER', keys), keys[2])

    def test_steering_clips_are_told_by_their_whole_names(self) -> None:
        keys = [steered(3.6 * step) for step in range(100)]
        for names, straight in ((STEERING_NAMES, keys[0]), (OTHER_NAMES, keys[11])):
            for name in names:
                with self.subTest(name):
                    self.model = Model()
                    self.assert_turned(self.surface(name, keys), straight)


class OtherClipTests(SurfaceTest):
    def test_flap_clip_still_stands_at_its_first_key(self) -> None:
        keys = [turn('x', 30), turn('x', 60)]
        self.assert_turned(self.surface('Flaps', keys), keys[0])

    def test_steering_clip_still_stands_at_its_identity_key(self) -> None:
        keys = [turn('y', -40), turn('y', 0), turn('y', 40)]
        self.assert_turned(self.surface('front_wheel_steering', keys), keys[1])


class WingFlexTests(ConvertedModelTest):
    def test_parts_on_wing_bones_stay_with_the_stripped_wing(self) -> None:
        self.model.skinned_part('wing_l', [3.0, 0.0, 0.0], [0, 0, 0, 1], CENTRED_AT_4_0_1)
        bone = next(i for i, node in enumerate(self.model.gltf['nodes']) if node['name'] == 'wing_l_bone2')
        aileron = self.model.mesh([[4, 0, 0], [5, 0, 0], [5, 0, 1]])
        self.model.node('aileron_part', bone, mesh=aileron)
        self.model.clip('Wingflex_L', bone, [turn('z', -10), turn('z', 10)])
        self.assertAlmostEqual(self.centres(*self.convert())[aileron][1], 0.0, places=3)

    def test_wing_flex_on_a_node_that_is_no_joint_keeps_its_first_key(self) -> None:
        node = self.model.node('tip', mesh=self.model.mesh(CENTRED_AT_4_0_1))
        self.model.clip('Wingflex_L', node, [turn('z', -10), turn('z', 10)])
        gltf, _ = self.convert()
        for a, b in zip(gltf['nodes'][node]['rotation'], turn('z', -10), strict=True):
            self.assertAlmostEqual(a, b, places=6)


if __name__ == '__main__':
    unittest.main()
