"""Tests for the scenery mod checker that ships beside the app."""

import base64
import importlib.util
import json
import math
import os
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
CHECKER = ROOT / "src-tauri" / "resources" / "check_scenery.py"
CASES = ROOT / "tests" / "fixtures" / "scenery-manifest-cases.json"
KSFO = ROOT / "scenery" / "KSFO"

COMPONENT_FORMATS = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}
COMPONENT_SIZES = {"b": 1, "B": 1, "h": 2, "H": 2, "I": 4, "f": 4}
KIND_WIDTHS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}

VALID_MANIFEST = {
    "type": "scenery",
    "name": "Test",
    "author": "Tester",
    "version": "1.0.0",
    "airport": "KJFK",
    "models": [{"id": "tower", "modelFile": "tower.glb", "position": {"lat": 0, "lon": 0}}],
}


def make_mod(root, raw_manifest=None):
    folder = Path(root) / "mod"
    folder.mkdir(parents=True)
    if raw_manifest is not None:
        if isinstance(raw_manifest, (bytes, bytearray)):
            (folder / "manifest.json").write_bytes(raw_manifest)
        else:
            (folder / "manifest.json").write_text(json.dumps(raw_manifest), encoding="utf-8")
    return folder


def run(folder, *extra):
    command = [sys.executable, str(CHECKER), *extra, str(folder)]
    return subprocess.run(command, check=False, capture_output=True, text=True, encoding="utf-8")


def write_bytes(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def mod_folder(root, data=None, manifest_updates=None, model_updates=None):
    """Writes a one-model mod under root, returning its folder and its manifest."""
    manifest = json.loads(json.dumps(VALID_MANIFEST))
    manifest.update(manifest_updates or {})
    if model_updates:
        manifest["models"][0].update(model_updates)
    folder = make_mod(root, manifest)
    if data is not None:
        write_bytes(folder / manifest["models"][0]["modelFile"], data)
    return folder, manifest


def model_line(model_id, width, depth, height, triangles, *, size_bytes):
    return f"  {model_id}: {width:.1f} x {depth:.1f} x {height:.1f} m, {triangles} triangles, {size_bytes / 1e6:.1f} MB"


def png_bytes(width, height):
    return b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + struct.pack(">II", width, height) + b"\x00" * 5


def jpeg_bytes(width, height, fill=0):
    segment = b"\x08" + struct.pack(">HH", height, width) + b"\x00" * 10
    return b"\xff\xd8" + b"\xff" * fill + b"\xff\xc0" + struct.pack(">H", len(segment) + 2) + segment + b"\xff\xd9"


class GlbBuilder:
    """Builds a small GLB tree and binary chunk in memory."""

    def __init__(self):
        self.tree = {
            "asset": {"version": "2.0"},
            "scene": 0,
            "scenes": [{"nodes": []}],
            "nodes": [],
            "meshes": [],
            "materials": [],
            "accessors": [],
            "bufferViews": [],
            "buffers": [],
        }
        self.binary = bytearray()

    def add_view(self, data, stride=None):
        while len(self.binary) % 4:
            self.binary.append(0)
        view = {"buffer": 0, "byteOffset": len(self.binary), "byteLength": len(data)}
        if stride is not None:
            view["byteStride"] = stride
        self.binary += data
        self.tree["bufferViews"].append(view)
        return len(self.tree["bufferViews"]) - 1

    def add_accessor(self, view, count, kind="VEC3", component=5126, *, byte_offset=0, normalized=False, min_max=None):
        accessor = {"bufferView": view, "componentType": component, "count": count, "type": kind}
        if byte_offset:
            accessor["byteOffset"] = byte_offset
        if normalized:
            accessor["normalized"] = True
        if min_max is not None:
            accessor["min"], accessor["max"] = list(min_max[0]), list(min_max[1])
        self.tree["accessors"].append(accessor)
        return len(self.tree["accessors"]) - 1

    def add_rows(self, rows, kind="VEC3", component=5126, *, normalized=False, min_max=None, stride=None):
        fmt = COMPONENT_FORMATS[component]
        width = KIND_WIDTHS[kind]
        chunks = []
        for row in rows:
            raw = struct.pack("<" + fmt * width, *row)
            if stride is not None:
                raw += b"\x00" * (stride - len(raw))
            chunks.append(raw)
        view = self.add_view(b"".join(chunks), stride=stride)
        return self.add_accessor(view, len(rows), kind, component, normalized=normalized, min_max=min_max)

    def add_position(self, min_pos=(0.0, 0.0, 0.0), max_pos=(10.0, 20.0, 30.0), *, count=3, kind="VEC3", component=5126, normalized=False):
        rows = [(0,) * KIND_WIDTHS[kind]] * count
        return self.add_rows(rows, kind, component, normalized=normalized, min_max=(min_pos, max_pos))

    def add_material(self, name="m", **fields):
        self.tree["materials"].append({"name": name, **fields})
        return len(self.tree["materials"]) - 1

    def add_texture(self, data=None):
        view = self.add_view(png_bytes(8, 8) if data is None else data)
        images = self.tree.setdefault("images", [])
        images.append({"bufferView": view})
        textures = self.tree.setdefault("textures", [])
        textures.append({"source": len(images) - 1})
        return len(textures) - 1

    def add_mesh(self, primitives):
        self.tree["meshes"].append({"primitives": primitives})
        return len(self.tree["meshes"]) - 1

    def add_node(self, mesh=None, **fields):
        node = {"mesh": mesh} if mesh is not None else {}
        node.update(fields)
        self.tree["nodes"].append(node)
        return len(self.tree["nodes"]) - 1

    def to_glb(self):
        binary = bytes(self.binary)
        binary += b"\x00" * (-len(binary) % 4)
        self.tree["buffers"] = [{"byteLength": len(binary)}]
        return glb_bytes(self.tree, binary)


def chunk(kind, data):
    return struct.pack("<I4s", len(data), kind) + data


def glb_file(body):
    return struct.pack("<4sII", b"glTF", 2, 12 + len(body)) + body


def glb_bytes(tree, binary):
    """A GLB of tree as it stands, with no BIN chunk when binary is None."""
    text = json.dumps(tree, separators=(",", ":")).encode("utf-8")
    text += b" " * (-len(text) % 4)
    return glb_file(chunk(b"JSON", text) + (b"" if binary is None else chunk(b"BIN\x00", binary)))


def changed_glb(change, builder=None):
    """The simple model, or builder's, with change made to its finished tree."""
    builder = builder or simple_builder()
    builder.to_glb()
    change(builder.tree)
    return glb_bytes(builder.tree, bytes(builder.binary) + b"\x00" * (-len(builder.binary) % 4))


def set_fields(key, index, **fields):
    """A change that sets fields on one entry of the tree."""
    return lambda tree: tree[key][index].update(fields)


def link_folder(link, target):
    """Makes link lead to the folder target: a junction on Windows, which needs no rights, else a symbolic link."""
    if sys.platform == "win32":
        subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)], check=True, capture_output=True)
    else:
        link.symlink_to(target, target_is_directory=True)


def remove_link(link):
    if sys.platform == "win32":
        os.rmdir(link)
    else:
        link.unlink()


def simple_builder(min_pos=(0.0, 0.0, 0.0), max_pos=(10.0, 20.0, 30.0), triangles=1, material_fields=None, name="m"):
    builder = GlbBuilder()
    material = builder.add_material(name, **(material_fields or {}))
    position = builder.add_position(min_pos, max_pos)
    indices = builder.add_rows([(0,)] * (max(1, triangles) * 3), "SCALAR", component=5125)
    builder.add_mesh([{"attributes": {"POSITION": position}, "indices": indices, "material": material}])
    builder.add_node(mesh=0)
    builder.tree["scenes"][0]["nodes"] = [0]
    return builder


def simple_glb(**kwargs):
    return simple_builder(**kwargs).to_glb()


def glass_glb(parts, children=None):
    """A GLB of one triangle on a node of its own for each (node name, material name, material fields).

    children maps the number of a part to that of the part its node holds; the others are scene roots.
    """
    builder = GlbBuilder()
    position = builder.add_position()
    indices = builder.add_rows([(0,)] * 3, "SCALAR", component=5125)
    for node_name, material_name, fields in parts:
        material = builder.add_material(material_name, **fields)
        mesh = builder.add_mesh([{"attributes": {"POSITION": position}, "indices": indices, "material": material}])
        builder.add_node(mesh=mesh, name=node_name)
    held = children or {}
    for parent, child in held.items():
        builder.tree["nodes"][parent]["children"] = [child]
    builder.tree["scenes"][0]["nodes"] = [index for index in range(len(parts)) if index not in held.values()]
    return builder.to_glb()


def gltf_tree(**extra):
    tree = {
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1, "material": 0}]}],
        "materials": [{"name": "m"}],
        "accessors": [
            {"componentType": 5126, "count": 3, "type": "VEC3", "min": [0, 0, 0], "max": [10, 20, 30]},
            {"componentType": 5125, "count": 3, "type": "SCALAR"},
        ],
    }
    tree.update(extra)
    return tree


def gltf_bytes(tree):
    return json.dumps(tree, separators=(",", ":")).encode("utf-8")


def load_checker():
    spec = importlib.util.spec_from_file_location("check_scenery", CHECKER)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ManifestCases(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.checker = load_checker()
        cls.cases = json.loads(CASES.read_text(encoding="utf-8"))

    def test_cases_match_the_manifest_rules(self):
        for case in self.cases:
            with self.subTest(case["name"]):
                self.assertEqual(self.checker.check_manifest(case["manifest"]), case["errors"])

    def test_numbers_are_shown_as_javascript_shows_them(self):
        manifest = dict(VALID_MANIFEST, removes=[1e21, 1e-7, 1.5e300, 1e20, 0.000001])
        shown = ("1e+21", "1e-7", "1.5e+300", "100000000000000000000", "0.000001")
        errors = [f"removes[{index}]: {text} is not way/<number> or relation/<number>" for index, text in enumerate(shown)]
        self.assertEqual(self.checker.check_manifest(manifest), errors)


class ModManifestFile(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)

    def assert_error(self, folder, text):
        result = run(folder)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout.splitlines(), [str(folder), f"  ERROR {text}"])

    def test_missing_manifest(self):
        folder = make_mod(self.temp.name)
        self.assert_error(folder, "manifest.json is missing, so the app will not list the mod")

    def test_manifest_not_utf8(self):
        folder = make_mod(self.temp.name, b'{"type":"scenery","name":"\xff"}')
        self.assert_error(folder, "manifest.json is not valid UTF-8, so the app will not list the mod")

    def test_manifest_with_byte_order_mark(self):
        folder = make_mod(self.temp.name, b'\xef\xbb\xbf{"type":"scenery"}')
        self.assert_error(folder, "manifest.json starts with a byte order mark, so the app will not list the mod")

    def test_manifest_not_json(self):
        folder = make_mod(self.temp.name, b'{"type": "scenery",')
        self.assert_error(folder, "manifest.json is not valid JSON, so the app will not list the mod")

    def test_manifest_nan_and_infinity_are_not_json(self):
        for literal in (b"NaN", b"Infinity", b"-Infinity"):
            with self.subTest(literal.decode()):
                path = Path(self.temp.name) / literal.decode()
                folder = make_mod(path, b'{"type":"scenery","name":' + literal + b"}")
                self.assert_error(folder, "manifest.json is not valid JSON, so the app will not list the mod")

    def test_manifest_wrong_type(self):
        folder = make_mod(self.temp.name, dict(VALID_MANIFEST, type="aircraft"))
        self.assert_error(folder, 'manifest.json has type "aircraft", not "scenery", so the app will not list the mod')

    def test_manifest_missing_type(self):
        whole = {key: value for key, value in VALID_MANIFEST.items() if key != "type"}
        folder = make_mod(self.temp.name, whole)
        self.assert_error(folder, 'manifest.json has no type "scenery", so the app will not list the mod')


OLD_TOWER_MESSAGE = (
    "This is an old tower mod. The app no longer draws tower mods. "
    "Turn it into a scenery package that holds only a tower cab: see MODDING.md"
)


class CheckerCase(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def check(self, data, model_updates=None, manifest_updates=None, extra=(), sub="case"):
        folder, _ = mod_folder(self.root / sub, data, manifest_updates, model_updates)
        return folder, run(folder, *extra)

    def assertLines(self, result, folder, lines, code=0):
        self.assertEqual(result.returncode, code, result.stdout + result.stderr)
        self.assertEqual(result.stdout.splitlines(), [str(folder), *lines])

    def assertModelError(self, result, text):
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn(f'  ERROR Model "tower": {text}', result.stdout.splitlines())


class ModelFiles(CheckerCase):
    def test_missing_model_file(self):
        folder, result = self.check(None)
        self.assertLines(result, folder, ['  ERROR Model "tower": model file "tower.glb" is missing'], 1)

    def test_model_file_spelling_must_match_case(self):
        folder = make_mod(self.root / "case", VALID_MANIFEST)
        write_bytes(folder / "Tower.glb", simple_glb())
        result = run(folder)
        self.assertLines(result, folder, ['  ERROR Model "tower": model file "tower.glb" is missing'], 1)

    def test_glb_header_errors(self):
        good = simple_glb()
        cases = [
            ("magic", b"X" + good[1:], 'Model "tower": model file "tower.glb" is not a GLB'),
            (
                "version",
                good[:4] + struct.pack("<I", 1) + good[8:],
                'Model "tower": model file "tower.glb" is GLB version 1, not 2',
            ),
            (
                "length",
                good[:-1],
                f'Model "tower": model file "tower.glb" has {len(good) - 1} bytes, but its GLB header says {len(good)}',
            ),
        ]
        for name, data, message in cases:
            with self.subTest(name):
                folder, result = self.check(data, sub=name)
                self.assertLines(result, folder, [f"  ERROR {message}"], 1)

    def test_gltf_external_files_are_read_and_counted(self):
        tree = gltf_tree(
            buffers=[{"uri": "mesh.bin", "byteLength": 1500000}],
            images=[{"uri": "tex.png", "name": "tex"}],
        )
        data = gltf_bytes(tree)
        folder, _ = mod_folder(self.root / "case", data, model_updates={"modelFile": "tower.gltf"})
        write_bytes(folder / "mesh.bin", b"\x00" * 1500000)
        write_bytes(folder / "tex.png", png_bytes(512, 256))
        result = run(folder)
        total = len(data) + 1500000 + len(png_bytes(512, 256))
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=total), "  OK"], 0)

    def test_gltf_missing_or_escaping_external_files(self):
        cases = [
            ("missing buffer", {"buffers": [{"uri": "mesh.bin", "byteLength": 4}]}, [], 'external file "mesh.bin" is missing'),
            ("missing image", {"images": [{"uri": "tex.png"}]}, [], 'external file "tex.png" is missing'),
            ("parent", {"buffers": [{"uri": "../mesh.bin", "byteLength": 4}]}, [], 'external file "../mesh.bin" leaves the mod folder'),
            ("rooted", {"buffers": [{"uri": "/mesh.bin", "byteLength": 4}]}, [], 'external file "/mesh.bin" leaves the mod folder'),
            ("drive", {"buffers": [{"uri": "C:/mesh.bin", "byteLength": 4}]}, [], 'external file "C:/mesh.bin" leaves the mod folder'),
        ]
        for name, extra, files, message in cases:
            with self.subTest(name):
                data = gltf_bytes(gltf_tree(**extra))
                folder, _ = mod_folder(self.root / name, data, model_updates={"modelFile": "tower.gltf"})
                for file_name in files:
                    write_bytes(folder / file_name, b"\x00" * 4)
                result = run(folder)
                lines = [model_line("tower", 10, 30, 20, 1, size_bytes=len(data)), f'  ERROR Model "tower": {message}']
                self.assertLines(result, folder, lines, 1)

    def test_gltf_external_file_case_must_match(self):
        data = gltf_bytes(gltf_tree(buffers=[{"uri": "Mesh.bin", "byteLength": 4}]))
        folder, _ = mod_folder(self.root / "case", data, model_updates={"modelFile": "tower.gltf"})
        write_bytes(folder / "mesh.bin", b"\x00" * 4)
        result = run(folder)
        lines = [model_line("tower", 10, 30, 20, 1, size_bytes=len(data)), '  ERROR Model "tower": external file "Mesh.bin" is missing']
        self.assertLines(result, folder, lines, 1)

    def test_gltf_data_uri_image_is_read(self):
        png = png_bytes(4096, 256)
        uri = "data:image/png;base64," + base64.b64encode(png).decode("ascii")
        data = gltf_bytes(gltf_tree(images=[{"uri": uri}]))
        folder, result = self.check(data, model_updates={"modelFile": "tower.gltf"})
        lines = [
            model_line("tower", 10, 30, 20, 1, size_bytes=len(data)),
            '  WARNING Model "tower": image "images[0]" is 4096 x 256 px, over the 2048 px limit',
        ]
        self.assertLines(result, folder, lines, 0)


class ExternalFiles(CheckerCase):
    def gltf_mod(self, sub, tree, files, model_file="models/tower.gltf"):
        folder, _ = mod_folder(self.root / sub, gltf_bytes(tree), model_updates={"modelFile": model_file})
        for name, data in files.items():
            write_bytes(folder / name, data)
        return folder

    def test_gltf_uris_start_from_its_own_folder(self):
        tree = gltf_tree(
            buffers=[{"uri": "tower.bin", "byteLength": 4}],
            images=[{"uri": "../textures/tex.png"}, {"uri": "my%20tex.png"}],
        )
        files = {
            "models/tower.bin": b"\x00" * 4,
            "textures/tex.png": png_bytes(8, 8),
            "models/my tex.png": png_bytes(8, 8),
        }
        folder = self.gltf_mod("own", tree, files)
        total = len(gltf_bytes(tree)) + sum(len(data) for data in files.values())
        self.assertLines(run(folder), folder, [model_line("tower", 10, 30, 20, 1, size_bytes=total), "  OK"], 0)
        folder = self.gltf_mod("root", gltf_tree(buffers=[{"uri": "tower.bin", "byteLength": 4}]), {"tower.bin": b"\x00" * 4})
        self.assertModelError(run(folder), 'external file "tower.bin" is missing')

    def test_uris_that_leave_the_mod_folder(self):
        uris = ("../../secret.png", "%2e%2e/%2e%2e/x", "C:x", "//host/x", "file:///x", "a\\b")
        for index, uri in enumerate(uris):
            with self.subTest(uri):
                folder = self.gltf_mod(str(index), gltf_tree(images=[{"uri": uri}]), {})
                write_bytes(folder.parent / "secret.png", png_bytes(8, 8))
                self.assertModelError(run(folder), f'external file "{uri}" leaves the mod folder')

    def test_glb_image_uris_are_checked(self):
        def image(uri):
            return changed_glb(lambda tree: tree.update(images=[{"uri": uri, "name": "tex"}]))

        _, result = self.check(image("tex.png"), sub="missing")
        self.assertModelError(result, 'external file "tex.png" is missing')
        _, result = self.check(image("../tex.png"), sub="leaves")
        self.assertModelError(result, 'external file "../tex.png" leaves the mod folder')
        glb = image("tex.png")
        folder, _ = mod_folder(self.root / "big", glb)
        png = png_bytes(4096, 8) + b"\x00" * 5000000
        write_bytes(folder / "tex.png", png)
        lines = [
            model_line("tower", 10, 30, 20, 1, size_bytes=len(glb) + len(png)),
            '  WARNING Model "tower": 5.0 MB, over the 5 MB budget',
            '  WARNING Model "tower": image "tex" is 4096 x 8 px, over the 2048 px limit',
        ]
        self.assertLines(run(folder), folder, lines, 0)

    def test_links_out_of_the_mod_folder_are_refused(self):
        outside = self.root / "outside"
        write_bytes(outside / "tower.glb", simple_glb())
        write_bytes(outside / "tex.png", png_bytes(8, 8))
        folder, _ = mod_folder(self.root / "model", model_updates={"modelFile": "linked/tower.glb"})
        link_folder(folder / "linked", outside)
        self.assertModelError(run(folder), 'model file "linked/tower.glb" leaves the mod folder')
        folder = self.gltf_mod("image", gltf_tree(images=[{"uri": "linked/tex.png"}]), {}, "tower.gltf")
        link_folder(folder / "linked", outside)
        self.assertModelError(run(folder), 'external file "linked/tex.png" leaves the mod folder')

    def test_link_to_the_mod_folder_itself_is_fine(self):
        folder, _ = mod_folder(self.root / "real", simple_glb())
        link = self.root / "link"
        link_folder(link, folder)
        self.assertLines(run(link), link, [model_line("tower", 10, 30, 20, 1, size_bytes=len(simple_glb())), "  OK"], 0)

    def test_an_unreadable_external_file_is_an_error(self):
        checker = load_checker()
        original = Path.read_bytes

        def failing(path):
            if path.name in ("mesh.bin", "tex.png"):
                raise OSError("denied")
            return original(path)

        cases = [
            ("buffer", gltf_tree(buffers=[{"uri": "mesh.bin", "byteLength": 4}]), {"mesh.bin": b"\x00" * 4}),
            ("image", gltf_tree(images=[{"uri": "tex.png"}]), {"tex.png": png_bytes(8, 8)}),
        ]
        for name, tree, files in cases:
            with self.subTest(name):
                data = gltf_bytes(tree)
                folder, _ = mod_folder(self.root / name, data, model_updates={"modelFile": "tower.gltf"})
                for file_name, content in files.items():
                    write_bytes(folder / file_name, content)
                with mock.patch.object(Path, "read_bytes", failing):
                    lines, error, _warning = checker.check_mod(folder)
                self.assertTrue(error)
                filename = next(iter(files))
                expected = [
                    str(folder),
                    model_line("tower", 10, 30, 20, 1, size_bytes=len(data)),
                    f'  ERROR Model "tower": external file "{filename}" could not be read: denied',
                ]
                self.assertEqual(lines, expected)

    def test_dots_and_empty_parts_in_model_file(self):
        glb = simple_glb()
        for index, name in enumerate(("./tower.glb", "models//tower.glb", "models/./tower.glb")):
            with self.subTest(name):
                folder, result = self.check(glb, model_updates={"modelFile": name}, sub=str(index))
                self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"], 0)


class DamagedData(CheckerCase):
    def test_damaged_trees_are_errors(self):
        def lost_buffer(tree):
            tree["buffers"].append({"byteLength": 100})
            tree["bufferViews"][0].update(buffer=1)

        def lost_image_view(tree):
            tree["images"] = [{"bufferView": 9}]

        def lost_texture_image(tree):
            tree["textures"] = [{"source": 3}]

        whole = "not a whole number of 0 or more"
        cases = [
            ("short buffer", set_fields("buffers", 0, byteLength=100), "buffer 0 holds 48 bytes, fewer than its byteLength of 100"),
            ("no data", lost_buffer, "buffer 1 has no data"),
            ("image view", lost_image_view, "image 0 names buffer view 9, which does not exist"),
            ("texture image", lost_texture_image, "texture 0 names image 3, which does not exist"),
            ("accessor view", set_fields("accessors", 0, bufferView=9), "accessor 0 names buffer view 9, which does not exist"),
            ("negative view", set_fields("accessors", 0, bufferView=-1), "accessor 0 names buffer view -1, which does not exist"),
            ("view buffer", set_fields("bufferViews", 0, buffer=2), "buffer view 0 names buffer 2, which does not exist"),
            ("view outside", set_fields("bufferViews", 1, byteLength=13), "buffer view 1 lies outside buffer 0"),
            ("view offset", set_fields("bufferViews", 0, byteOffset=-4), f"buffer view 0 has byteOffset -4, {whole}"),
            ("accessor offset", set_fields("accessors", 0, byteOffset=-4), f"accessor 0 has byteOffset -4, {whole}"),
            ("moved accessor", set_fields("accessors", 0, byteOffset=4), "accessor 0 lies outside buffer view 0"),
            ("long accessor", set_fields("accessors", 0, count=4), "accessor 0 lies outside buffer view 0"),
            ("wide stride", set_fields("bufferViews", 0, byteStride=16), "accessor 0 lies outside buffer view 0"),
            ("small stride", set_fields("bufferViews", 0, byteStride=8), "accessor 0 has a byteStride of 8, less than its element of 12 bytes"),
            ("node mesh", set_fields("nodes", 0, mesh=5), "node 0 names mesh 5, which does not exist"),
        ]
        for name, change, message in cases:
            with self.subTest(name):
                _, result = self.check(changed_glb(change), sub=name)
                self.assertModelError(result, message)

    def test_sparse_index_and_value_ranges_are_checked(self):
        def sparse_glb(indices_length, values_length):
            builder = simple_builder()
            indices = builder.add_view(b"\x00" * indices_length)
            values = builder.add_view(b"\x00" * values_length)
            sparse = {"count": 1, "indices": {"bufferView": indices, "componentType": 5123}, "values": {"bufferView": values}}
            builder.tree["accessors"][0]["sparse"] = sparse
            return builder.to_glb()

        cases = [("indices", 1, 12, 2), ("values", 2, 1, 3)]
        for name, indices_length, values_length, view in cases:
            with self.subTest(name):
                glb = sparse_glb(indices_length, values_length)
                folder, result = self.check(glb, sub=name)
                self.assertLines(result, folder, [f'  ERROR Model "tower": accessor 0 lies outside buffer view {view}'], 1)

    def test_meshopt_slice_range_is_checked(self):
        builder = simple_builder()
        view = builder.add_view(b"\x00\x00\x00\x00")
        builder.tree["bufferViews"][view]["extensions"] = {
            "EXT_meshopt_compression": {
                "buffer": 0,
                "byteOffset": 1000,
                "byteLength": 4,
                "count": 1,
                "byteStride": 4,
                "mode": "ATTRIBUTES",
            }
        }
        glb = builder.to_glb()
        folder, result = self.check(glb, sub="meshopt")
        self.assertLines(result, folder, [f'  ERROR Model "tower": buffer view {view} lies outside buffer 0'], 1)

    def test_stride_of_0_with_a_huge_count(self):
        def change(tree):
            tree["bufferViews"][0].update(byteStride=0)
            tree["accessors"][0].update(count=10**12)
            del tree["accessors"][0]["min"]

        _, result = self.check(changed_glb(change))
        self.assertModelError(result, "accessor 0 has a byteStride of 0, less than its element of 12 bytes")

    def test_glb_padding_is_allowed(self):
        builder = simple_builder()
        builder.add_view(b"\x00")
        glb = changed_glb(set_fields("buffers", 0, byteLength=49), builder)
        folder, result = self.check(glb)
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"], 0)

    def test_long_bin_chunk_is_a_warning(self):
        builder = simple_builder()
        builder.to_glb()
        extra = bytes(builder.binary) + b"\x00" * 8
        glb = glb_bytes(builder.tree, extra)
        folder, result = self.check(glb, sub="padding")
        lines = [
            model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)),
            '  WARNING Model "tower": the GLB\'s BIN chunk is 8 bytes longer than buffer 0',
        ]
        self.assertLines(result, folder, lines, 0)
        self.assertLines(run(folder, "--strict"), folder, lines, 1)

    def test_broken_glb_chunks(self):
        builder = simple_builder()
        builder.to_glb()
        text = json.dumps(builder.tree).encode("utf-8")
        binary = bytes(builder.binary)
        broken = 'model file "tower.glb" is not a valid GLB'
        past_end = struct.pack("<I4s", len(binary) + 8, b"BIN\x00") + binary
        cases = [
            ("no chunk", glb_file(b""), broken),
            ("wrong kind", glb_file(chunk(b"TEXT", text)), broken),
            ("long json", glb_file(struct.pack("<I4s", len(text) + 8, b"JSON") + text), broken),
            ("long bin", glb_file(chunk(b"JSON", text) + past_end), f"{broken}: a chunk runs past the end of the file"),
            ("no bin", glb_bytes(builder.tree, None), "buffer 0 has no data: the GLB has no BIN chunk"),
        ]
        for name, data, message in cases:
            with self.subTest(name):
                _, result = self.check(data, sub=name)
                self.assertModelError(result, message)

    def test_a_cut_chunk_header_is_an_error(self):
        builder = simple_builder()
        builder.to_glb()
        text = json.dumps(builder.tree, separators=(",", ":")).encode("utf-8")
        text += b" " * (-len(text) % 4)
        binary = bytes(builder.binary) + b"\x00" * (-len(builder.binary) % 4)
        body = chunk(b"JSON", text) + chunk(b"BIN\x00", binary) + b"\x01\x02\x03\x04"
        glb = glb_file(body)
        folder, result = self.check(glb, sub="cut")
        error = '  ERROR Model "tower": model file "tower.glb" is not a valid GLB: a chunk runs past the end of the file'
        self.assertLines(result, folder, [error], 1)

    def test_invalid_base64_data_uris(self):
        for name, key in (("buffer 0", "buffers"), ("image 0", "images")):
            for payload in ("AAAA!AAA", "AAAAA", "AA=A"):
                with self.subTest(name=name, payload=payload):
                    entry = {"uri": "data:application/octet-stream;base64," + payload, "byteLength": 3}
                    data = gltf_bytes(gltf_tree(**{key: [entry]}))
                    _, result = self.check(data, model_updates={"modelFile": "tower.gltf"}, sub=key + payload)
                    self.assertModelError(result, f"{name} has an invalid data URI")

    def test_base64_without_padding_is_read(self):
        entry = {"uri": "data:application/octet-stream;base64,AAAAAA", "byteLength": 4}
        data = gltf_bytes(gltf_tree(buffers=[entry]))
        folder, result = self.check(data, model_updates={"modelFile": "tower.gltf"})
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(data)), "  OK"], 0)


class ModelGeometry(CheckerCase):
    def test_triangles_count_modes_and_node_instances(self):
        builder = GlbBuilder()
        material = builder.add_material("m")
        position = builder.add_position()

        def primitive(mode, count):
            indices = builder.add_rows([(0,)] * count, "SCALAR", component=5125)
            entry = {"attributes": {"POSITION": position}, "indices": indices, "material": material}
            if mode is not None:
                entry["mode"] = mode
            return entry

        builder.add_mesh(
            [primitive(None, 12), primitive(4, 9), primitive(5, 5), primitive(6, 4), primitive(1, 12)]
        )
        builder.add_node(mesh=0)
        builder.tree["scenes"][0]["nodes"] = [0]
        data = builder.to_glb()
        folder, result = self.check(data)
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 12, size_bytes=len(data)), "  OK"], 0)

    def test_triangles_count_each_node_instance(self):
        builder = simple_builder()
        builder.add_node(mesh=0)
        builder.tree["scenes"][0]["nodes"] = [0, 1]
        data = builder.to_glb()
        folder, result = self.check(data)
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 2, size_bytes=len(data)), "  OK"], 0)

    def test_a_mesh_no_node_draws_is_not_measured(self):
        builder = simple_builder()
        builder.tree["scenes"][0]["nodes"] = []
        glb = builder.to_glb()
        folder, result = self.check(glb, sub="unused")
        lines = [model_line("tower", 0, 0, 0, 0, size_bytes=len(glb)), '  ERROR Model "tower": size 0.0 m is under 2 m']
        self.assertLines(result, folder, lines, 1)

    def test_more_than_100000_mesh_parts_is_an_error(self):
        builder = simple_builder()
        builder.tree["meshes"][0]["primitives"] *= 1000
        for _ in range(100):
            builder.add_node(mesh=0)
        builder.tree["scenes"][0]["nodes"] = list(range(101))
        glb = builder.to_glb()
        folder, result = self.check(glb, sub="parts")
        self.assertLines(result, folder, ['  ERROR Model "tower": draws 101000 mesh parts, more than 100000'], 1)

    def test_node_transforms_and_manifest_scale_size_the_model(self):
        half = math.sin(math.pi / 4)
        cases = [
            ("scale", {"scale": [2, 3, 4]}, {}, (20, 120, 60)),
            ("translation", {"translation": [5, 6, 7]}, {}, (10, 30, 20)),
            ("rotation", {"rotation": [0, half, 0, half]}, {}, (30, 10, 20)),
            ("matrix", {"matrix": [2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]}, {}, (20, 30, 20)),
            ("manifest scale", {}, {"scale": 2}, (20, 60, 40)),
        ]
        for name, node_fields, model_updates, (width, depth, height) in cases:
            with self.subTest(name):
                builder = simple_builder()
                builder.tree["nodes"][0].update(node_fields)
                data = builder.to_glb()
                folder, result = self.check(data, model_updates=model_updates, sub=name)
                line = model_line("tower", width, depth, height, 1, size_bytes=len(data))
                self.assertLines(result, folder, [line, "  OK"], 0)

    def assertSize(self, builder, size, sub, triangles=1):
        glb = builder.to_glb()
        folder, result = self.check(glb, sub=sub)
        self.assertLines(result, folder, [model_line("tower", *size, triangles, size_bytes=len(glb)), "  OK"], 0)

    def test_normalized_positions_are_measured_in_metres(self):
        for name, min_max in (("with", ((0, 0, 0), (32767, 32767, 32767))), ("without", None)):
            with self.subTest(name):
                builder = simple_builder()
                rows = [(0, 0, 0), (32767, 32767, 32767), (0, 0, 0)]
                position = builder.add_rows(rows, component=5122, normalized=True, min_max=min_max)
                builder.tree["meshes"][0]["primitives"][0]["attributes"]["POSITION"] = position
                builder.tree["nodes"][0]["scale"] = [30, 30, 30]
                builder.tree["extensionsRequired"] = ["KHR_mesh_quantization"]
                self.assertSize(builder, (30, 30, 30), name)

    def test_normalized_unsigned_positions_are_measured_in_metres(self):
        cases = [("8-bit", 5121, 255), ("16-bit", 5123, 65535)]
        for name, component, top in cases:
            for bounds in (True, False):
                with self.subTest(name=name, bounds=bounds):
                    builder = simple_builder()
                    rows = [(0, 0, 0), (top, top, top), (0, 0, 0)]
                    min_max = ((0, 0, 0), (top, top, top)) if bounds else None
                    position = builder.add_rows(rows, component=component, normalized=True, min_max=min_max)
                    builder.tree["meshes"][0]["primitives"][0]["attributes"]["POSITION"] = position
                    builder.tree["nodes"][0]["scale"] = [30, 30, 30]
                    builder.tree["extensionsRequired"] = ["KHR_mesh_quantization"]
                    self.assertSize(builder, (30, 30, 30), f"{name}-{bounds}")

    def test_non_finite_position_and_size_are_errors(self):
        builder = GlbBuilder()
        material = builder.add_material("m")
        position = builder.add_rows([(math.nan, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 0.0)])
        indices = builder.add_rows([(0,)] * 3, "SCALAR", component=5125)
        builder.add_mesh([{"attributes": {"POSITION": position}, "indices": indices, "material": material}])
        builder.add_node(mesh=0)
        builder.tree["scenes"][0]["nodes"] = [0]
        glb = builder.to_glb()
        folder, result = self.check(glb, sub="position")
        error = '  ERROR Model "tower": model file "tower.glb" could not be read: a position is not a finite number'
        self.assertLines(result, folder, [error], 1)
        glb = changed_glb(set_fields("nodes", 0, scale=[1e308, 1.0, 1.0]))
        folder, result = self.check(glb, sub="size")
        error = '  ERROR Model "tower": model file "tower.glb" could not be read: its size is not a finite number'
        self.assertLines(result, folder, [error], 1)

    def test_positions_without_min_and_max_are_read(self):
        builder = simple_builder()
        position = builder.add_rows([(1, 2, 3), (-4, 5, 6), (7, 8, 9)])
        builder.tree["meshes"][0]["primitives"][0]["attributes"]["POSITION"] = position
        self.assertSize(builder, (11, 6, 6), "case")

    def test_child_nodes_use_their_parents_transform(self):
        builder = simple_builder()
        builder.tree["nodes"][0].update(translation=[1, 0, 0])
        builder.add_node(mesh=0)
        builder.add_node(scale=[2, 1, 1], translation=[100, 0, 0], children=[0])
        builder.tree["scenes"][0]["nodes"] = [1, 2]
        # The child runs from 100 + 2 * 1 to 100 + 2 * 11, beside the one that starts at 0
        self.assertSize(builder, (122, 30, 20), "case", 2)

    def test_the_default_scene_is_measured(self):
        builder = simple_builder()
        builder.add_node(mesh=0, scale=[2, 2, 2])
        builder.tree["scenes"].append({"nodes": [1]})
        builder.tree["scene"] = 1
        self.assertSize(builder, (20, 60, 40), "case")

    def test_unindexed_primitive_counts_its_vertices(self):
        builder = simple_builder()
        del builder.tree["meshes"][0]["primitives"][0]["indices"]
        builder.tree["meshes"][0]["primitives"][0]["attributes"]["POSITION"] = builder.add_position(count=9)
        self.assertSize(builder, (10, 30, 20), "case", 3)

    def test_limits_are_where_they_should_be(self):
        cases = [
            ("small", (1.9, 1.9, 1.9), "  ERROR", "size 1.9 m is under 2 m"),
            ("large", (3100.0, 20.0, 10.0), "  ERROR", "size 3100.0 m is over 3000 m"),
            ("short", (10.0, 9.5, 10.0), "  WARNING", "tower height 9.5 m is under 10 m"),
        ]
        for name, corner, label, message in cases:
            with self.subTest(name):
                _, result = self.check(simple_glb(max_pos=corner), model_updates={"role": "tower"}, sub=name)
                self.assertIn(f'{label} Model "tower": {message}', result.stdout.splitlines())
        builder = simple_builder()
        builder.add_view(b"\x00" * 5100000)
        _, result = self.check(builder.to_glb(), sub="bytes")
        self.assertIn('  WARNING Model "tower": 5.1 MB, over the 5 MB budget', result.stdout.splitlines())

    def test_model_author_is_a_text_of_1_to_60_characters(self):
        for name, author in [("one", "a"), ("sixty", "a" * 60), ("padded", " DN ")]:
            with self.subTest(name):
                _, result = self.check(simple_glb(), model_updates={"author": author}, sub=name)
                self.assertNotIn("models[0].author", result.stdout)
                self.assertEqual(result.returncode, 0)
        refused = [("empty", ""), ("blank", "   "), ("long", "a" * 61), ("break", "a\nb"), ("number", 5), ("null", None)]
        for name, author in refused:
            with self.subTest(name):
                _, result = self.check(simple_glb(), model_updates={"author": author}, sub=name)
                shown = json.dumps(author)
                self.assertIn(f"models[0].author: {shown} is not a text of 1 to 60 characters", result.stdout)
                self.assertEqual(result.returncode, 1)

    def test_model_author_is_trimmed_as_javascript_trims(self):
        checker = load_checker()

        def parsed(author):
            models = [dict(VALID_MANIFEST["models"][0], author=author)]
            return checker.parse_manifest(dict(VALID_MANIFEST, models=models))

        for author, kept in [("\ufeffDN\ufeff", "DN"), ("\u0085DN", "\u0085DN")]:
            with self.subTest(author=ascii(author)):
                errors, manifest = parsed(author)
                self.assertEqual(errors, [])
                self.assertEqual(manifest["models"][0]["author"], kept)
        self.assertEqual(len(parsed("\ufeff")[0]), 1)

    def test_cab_file_budget_is_10_mb(self):
        cases = [
            ("cab-under", "cab", 7000000, None),
            ("cab-over", "cab", 10100000, "10.1 MB, over the 10 MB budget"),
            ("plain-over", None, 7000000, "7.0 MB, over the 5 MB budget"),
        ]
        for name, role, size, message in cases:
            with self.subTest(name):
                builder = simple_builder()
                builder.add_view(b"\x00" * size)
                updates = {"role": role} if role else None
                _, result = self.check(builder.to_glb(), model_updates=updates, sub=name)
                warnings = [line for line in result.stdout.splitlines() if line.startswith("  WARNING")]
                expected = [f'  WARNING Model "tower": {message}'] if message else []
                self.assertEqual(warnings, expected)
                self.assertEqual(result.returncode, 0)

    def test_size_limits_use_the_largest_dimension(self):
        small = simple_glb(min_pos=(0, 0, 0), max_pos=(1, 1, 1))
        folder, result = self.check(small, sub="small")
        lines = [model_line("tower", 1, 1, 1, 1, size_bytes=len(small)), '  ERROR Model "tower": size 1.0 m is under 2 m']
        self.assertLines(result, folder, lines, 1)
        large = simple_glb(min_pos=(0, 0, 0), max_pos=(4000, 10, 10))
        folder, result = self.check(large, sub="large")
        lines = [model_line("tower", 4000, 10, 10, 1, size_bytes=len(large)), '  ERROR Model "tower": size 4000.0 m is over 3000 m']
        self.assertLines(result, folder, lines, 1)
        flat = simple_glb(min_pos=(0, 0, 0), max_pos=(100, 0.5, 100))
        folder, result = self.check(flat, sub="flat")
        self.assertLines(result, folder, [model_line("tower", 100, 100, 0.5, 1, size_bytes=len(flat)), "  OK"], 0)

    def test_tower_height_warnings(self):
        short = simple_glb(min_pos=(0, 0, 0), max_pos=(10, 8, 10))
        folder, result = self.check(short, model_updates={"role": "tower"}, sub="short")
        lines = [model_line("tower", 10, 10, 8, 1, size_bytes=len(short)), '  WARNING Model "tower": tower height 8.0 m is under 10 m']
        self.assertLines(result, folder, lines, 0)
        self.assertLines(run(folder, "--strict"), folder, lines, 1)
        tall = simple_glb(min_pos=(0, 0, 0), max_pos=(10, 205, 10))
        folder, result = self.check(tall, model_updates={"role": "tower"}, sub="tall")
        lines = [model_line("tower", 10, 10, 205, 1, size_bytes=len(tall)), '  WARNING Model "tower": tower height 205.0 m is over 200 m']
        self.assertLines(result, folder, lines, 0)

    def test_triangle_budgets_warn(self):
        cases = [("tower", 60001, 60000), ("other", 150001, 150000)]
        for name, triangles, budget in cases:
            with self.subTest(name):
                data = simple_builder(triangles=triangles).to_glb()
                updates = {"role": "tower"} if name == "tower" else None
                folder, result = self.check(data, model_updates=updates, sub=name)
                lines = [
                    model_line("tower", 10, 30, 20, triangles, size_bytes=len(data)),
                    f'  WARNING Model "tower": {triangles} triangles, over the {budget} budget',
                ]
                self.assertLines(result, folder, lines, 0)
                self.assertLines(run(folder, "--strict"), folder, lines, 1)

    def test_file_size_budget_warns(self):
        builder = simple_builder()
        builder.add_view(b"\x00" * 5500000)
        data = builder.to_glb()
        folder, result = self.check(data)
        lines = [
            model_line("tower", 10, 30, 20, 1, size_bytes=len(data)),
            '  WARNING Model "tower": 5.5 MB, over the 5 MB budget',
        ]
        self.assertLines(result, folder, lines, 0)


class ModelImages(CheckerCase):
    def image_glb(self, data, name=None):
        builder = simple_builder()
        view = builder.add_view(data)
        image = {"bufferView": view}
        if name is not None:
            image["name"] = name
        builder.tree["images"] = [image]
        return builder.to_glb()

    def test_png_and_jpeg_sizes_are_read(self):
        for name, data in (("png", png_bytes(512, 256)), ("jpeg", jpeg_bytes(300, 200))):
            with self.subTest(name):
                glb = self.image_glb(data, name)
                folder, result = self.check(glb, sub=name)
                self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"], 0)

    def test_unknown_image_format_warns_and_strict_fails(self):
        glb = self.image_glb(b"GIF89a\x00\x00\x00\x00", "photo.gif")
        folder, result = self.check(glb, sub="named")
        lines = [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), '  WARNING Model "tower": image "photo.gif" size not read']
        self.assertLines(result, folder, lines, 0)
        self.assertLines(run(folder, "--strict"), folder, lines, 1)
        unnamed = self.image_glb(b"GIF89a\x00\x00\x00\x00")
        folder, result = self.check(unnamed, sub="unnamed")
        lines = [model_line("tower", 10, 30, 20, 1, size_bytes=len(unnamed)), '  WARNING Model "tower": image "images[0]" size not read']
        self.assertLines(result, folder, lines, 0)

    def test_webp_and_ktx2_images_give_a_note(self):
        cases = (("WebP", b"RIFF\x00\x00\x00\x00WEBP"), ("KTX2", b"\xabKTX 20\xbb\r\n\x1a\n"))
        for name, data in cases:
            with self.subTest(name):
                glb = self.image_glb(data, "photo")
                folder, result = self.check(glb, sub=name, extra=["--strict"])
                note = f'  NOTE Model "tower": image "photo" size not read: it is {name}'
                self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), note, "  OK"], 0)

    def test_jpeg_fill_bytes_are_skipped(self):
        glb = self.image_glb(jpeg_bytes(4096, 200, fill=3), "big")
        folder, result = self.check(glb)
        lines = [
            model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)),
            '  WARNING Model "tower": image "big" is 4096 x 200 px, over the 2048 px limit',
        ]
        self.assertLines(result, folder, lines, 0)

    def test_tall_image_warns(self):
        glb = self.image_glb(png_bytes(8, 4096), "tall")
        folder, result = self.check(glb)
        lines = [
            model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)),
            '  WARNING Model "tower": image "tall" is 8 x 4096 px, over the 2048 px limit',
        ]
        self.assertLines(result, folder, lines, 0)

    def test_oversized_image_warns(self):
        glb = self.image_glb(png_bytes(4096, 1024), "big")
        folder, result = self.check(glb)
        lines = [
            model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)),
            '  WARNING Model "tower": image "big" is 4096 x 1024 px, over the 2048 px limit',
        ]
        self.assertLines(result, folder, lines, 0)

    def test_an_image_view_is_parsed_once(self):
        checker = load_checker()
        builder = simple_builder()
        view = builder.add_view(png_bytes(4096, 8))
        builder.tree["images"] = [{"bufferView": view, "name": f"i{index}"} for index in range(20)]
        glb = builder.to_glb()
        folder, _ = mod_folder(self.root / "view", glb)
        calls = []
        original = checker.image_size

        def counting(data):
            calls.append(1)
            return original(data)

        with mock.patch.object(checker, "image_size", counting):
            lines, error, warning = checker.check_mod(folder)
        self.assertFalse(error)
        self.assertTrue(warning)
        self.assertEqual(len(calls), 1)
        self.assertEqual(lines[0], str(folder))
        self.assertEqual(lines[1], model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)))
        self.assertEqual(lines[2], '  WARNING Model "tower": image "i0" is 4096 x 8 px, over the 2048 px limit')
        self.assertEqual(lines[-1], '  WARNING Model "tower": image "i19" is 4096 x 8 px, over the 2048 px limit')
        self.assertEqual(len(lines), 22)

    def test_an_external_image_file_is_read_once(self):
        checker = load_checker()
        png = png_bytes(8, 8)
        tree = gltf_tree(images=[{"uri": "tex.png", "name": f"i{index}"} for index in range(20)])
        data = gltf_bytes(tree)
        folder, _ = mod_folder(self.root / "file", data, model_updates={"modelFile": "tower.gltf"})
        write_bytes(folder / "tex.png", png)
        reads = []
        original_read = Path.read_bytes

        def counting_read(path):
            if path.name == "tex.png":
                reads.append(1)
            return original_read(path)

        sizes = []
        original_size = checker.image_size

        def counting_size(data):
            sizes.append(1)
            return original_size(data)

        with mock.patch.object(Path, "read_bytes", counting_read), mock.patch.object(checker, "image_size", counting_size):
            lines, error, warning = checker.check_mod(folder)
        self.assertFalse(error)
        self.assertFalse(warning)
        self.assertEqual(len(reads), 1)
        self.assertEqual(len(sizes), 1)
        total = len(data) + len(png)
        self.assertEqual(lines, [str(folder), model_line("tower", 10, 30, 20, 1, size_bytes=total), "  OK"])


class BrokenReferences(CheckerCase):
    def test_primitives_must_name_existing_materials_and_accessors(self):
        cases = [
            (
                "material",
                lambda tree: tree["meshes"][0]["primitives"][0].update(material=99),
                'mesh 0 primitive 0 names material 99, which does not exist',
            ),
            (
                "attribute",
                lambda tree: tree["meshes"][0]["primitives"][0]["attributes"].update(TEXCOORD_0=99),
                'mesh 0 primitive 0 names accessor 99 for TEXCOORD_0, which does not exist',
            ),
            (
                "normal",
                lambda tree: tree["meshes"][0]["primitives"][0]["attributes"].update(NORMAL=99),
                'mesh 0 primitive 0 names accessor 99 for NORMAL, which does not exist',
            ),
            (
                "indices",
                lambda tree: tree["meshes"][0]["primitives"][0].update(indices=99),
                'mesh 0 primitive 0 names accessor 99 for its indices, which does not exist',
            ),
        ]
        for name, change, message in cases:
            with self.subTest(name):
                folder, result = self.check(changed_glb(change), sub=name)
                self.assertLines(result, folder, [f'  ERROR Model "tower": {message}'], 1)

    def test_materials_must_name_existing_textures(self):
        cases = [
            (
                "base colour",
                set_fields("materials", 0, pbrMetallicRoughness={"baseColorTexture": {"index": 7}}),
                "material 0 names texture 7 for baseColorTexture, which does not exist",
            ),
            (
                "normal",
                set_fields("materials", 0, normalTexture={"index": 7}),
                "material 0 names texture 7 for normalTexture, which does not exist",
            ),
            (
                "extension",
                set_fields("materials", 0, extensions={"KHR_materials_clearcoat": {"clearcoatTexture": {"index": 7}}}),
                "material 0 names texture 7 for clearcoatTexture, which does not exist",
            ),
        ]
        for name, change, message in cases:
            with self.subTest(name):
                folder, result = self.check(changed_glb(change), sub=name)
                self.assertLines(result, folder, [f'  ERROR Model "tower": {message}'], 1)

    def test_material_extras_are_not_texture_slots(self):
        def glb_with(change, texture=False):
            builder = simple_builder()
            if texture:
                builder.add_texture()
            return changed_glb(change, builder)

        cases = [
            ("material", glb_with(set_fields("materials", 0, extras={"previewTexture": {"index": 5}}))),
            (
                "texture slot",
                glb_with(
                    set_fields("materials", 0, emissiveTexture={"index": 0, "extras": {"previewTexture": {"index": 5}}}),
                    texture=True,
                ),
            ),
            (
                "extension",
                glb_with(
                    set_fields(
                        "materials",
                        0,
                        extensions={
                            "KHR_materials_clearcoat": {
                                "clearcoatTexture": {"index": 0},
                                "extras": {"previewTexture": {"index": 5}},
                            }
                        },
                    ),
                    texture=True,
                ),
            ),
        ]
        for name, glb in cases:
            with self.subTest(name):
                folder, result = self.check(glb, sub=name)
                lines = [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"]
                self.assertLines(result, folder, lines, 0)

    def test_a_real_texture_slot_beside_extras_is_still_an_error(self):
        change = set_fields("materials", 0, extras={"previewTexture": {"index": 5}}, normalTexture={"index": 7})
        folder, result = self.check(changed_glb(change), sub="missing")
        lines = ['  ERROR Model "tower": material 0 names texture 7 for normalTexture, which does not exist']
        self.assertLines(result, folder, lines, 1)

    def test_textures_must_name_existing_samplers_and_images(self):
        cases = [
            (
                "sampler",
                lambda tree: tree.update(textures=[{"sampler": 9}]),
                "texture 0 names sampler 9, which does not exist",
            ),
            (
                "image",
                lambda tree: tree.update(textures=[{"source": 3}]),
                "texture 0 names image 3, which does not exist",
            ),
            (
                "extension image",
                lambda tree: tree.update(textures=[{"extensions": {"EXT_texture_webp": {"source": 3}}}]),
                "texture 0 names image 3, which does not exist",
            ),
        ]
        for name, change, message in cases:
            with self.subTest(name):
                folder, result = self.check(changed_glb(change), sub=name)
                self.assertLines(result, folder, [f'  ERROR Model "tower": {message}'], 1)

    def test_all_broken_references_are_reported_together(self):
        def change(tree):
            tree["meshes"][0]["primitives"][0]["material"] = 9
            tree["materials"].append({"name": "bad", "pbrMetallicRoughness": {"baseColorTexture": {"index": 7}}})
            tree["textures"] = [{"sampler": 9}]

        folder, result = self.check(changed_glb(change), sub="all")
        lines = [
            '  ERROR Model "tower": mesh 0 primitive 0 names material 9, which does not exist',
            '  ERROR Model "tower": material 1 names texture 7 for baseColorTexture, which does not exist',
            '  ERROR Model "tower": texture 0 names sampler 9, which does not exist',
        ]
        self.assertLines(result, folder, lines, 1)


class InstancedModels(CheckerCase):
    def instanced(self, max_pos, scale=None):
        builder = simple_builder(max_pos=max_pos)
        translation = builder.add_rows([(0.0, 0.0, 0.0), (100.0, 0.0, 0.0), (0.0, 40.0, 0.0)])
        attributes = {"TRANSLATION": translation}
        if scale is not None:
            attributes["SCALE"] = builder.add_rows([(scale, scale, scale)] * 3)
        builder.tree["nodes"][0]["extensions"] = {"EXT_mesh_gpu_instancing": {"attributes": attributes}}
        builder.tree["extensionsRequired"] = ["EXT_mesh_gpu_instancing"]
        return builder.to_glb()

    def test_gpu_instancing_skips_under_limits_with_a_note(self):
        glb = self.instanced((1.0, 1.0, 1.0))
        folder, result = self.check(glb, sub="small")
        lines = [
            model_line("tower", 1, 1, 1, 1, size_bytes=len(glb)),
            '  NOTE Model "tower": size and triangles not checked in full: instanced copies are not counted',
            "  OK",
        ]
        self.assertLines(result, folder, lines, 0)
        self.assertLines(run(folder, "--strict"), folder, lines, 0)

    def test_gpu_instancing_keeps_over_limits(self):
        glb = self.instanced((4000.0, 10.0, 10.0))
        folder, result = self.check(glb, sub="large")
        lines = [
            model_line("tower", 4000, 10, 10, 1, size_bytes=len(glb)),
            '  ERROR Model "tower": size 4000.0 m is over 3000 m',
            '  NOTE Model "tower": size and triangles not checked in full: instanced copies are not counted',
        ]
        self.assertLines(result, folder, lines, 1)

    def test_gpu_instancing_with_scale_skips_over_limits_with_a_note(self):
        glb = self.instanced((4000.0, 10.0, 10.0), scale=0.01)
        folder, result = self.check(glb, sub="scaled")
        lines = [
            model_line("tower", 4000, 10, 10, 1, size_bytes=len(glb)),
            '  NOTE Model "tower": size and triangles not checked in full: instanced copies are not counted',
            "  OK",
        ]
        self.assertLines(result, folder, lines, 0)
        self.assertLines(run(folder, "--strict"), folder, lines, 0)

    def test_gpu_instancing_with_scale_skips_tower_height_warning(self):
        glb = self.instanced((10.0, 400.0, 10.0), scale=0.01)
        folder, result = self.check(glb, model_updates={"role": "tower"}, sub="tall")
        lines = [
            model_line("tower", 10, 10, 400, 1, size_bytes=len(glb)),
            '  NOTE Model "tower": size and triangles not checked in full: instanced copies are not counted',
            "  OK",
        ]
        self.assertLines(result, folder, lines, 0)
        self.assertLines(run(folder, "--strict"), folder, lines, 0)

    def test_gpu_instancing_with_scale_on_one_node_skips_over_limits(self):
        builder = simple_builder(max_pos=(4000.0, 10.0, 10.0))
        translation = builder.add_rows([(0.0, 0.0, 0.0), (100.0, 0.0, 0.0)])
        scale = builder.add_rows([(0.01, 0.01, 0.01)] * 2)
        builder.tree["nodes"][0]["extensions"] = {
            "EXT_mesh_gpu_instancing": {"attributes": {"TRANSLATION": translation, "SCALE": scale}}
        }
        builder.add_node(mesh=0, extensions={"EXT_mesh_gpu_instancing": {"attributes": {"TRANSLATION": translation}}})
        builder.tree["scenes"][0]["nodes"] = [0, 1]
        builder.tree["extensionsRequired"] = ["EXT_mesh_gpu_instancing"]
        glb = builder.to_glb()
        folder, result = self.check(glb, sub="mixed")
        lines = [
            model_line("tower", 4000, 10, 10, 2, size_bytes=len(glb)),
            '  NOTE Model "tower": size and triangles not checked in full: instanced copies are not counted',
            "  OK",
        ]
        self.assertLines(result, folder, lines, 0)


class BrokenModels(CheckerCase):
    def tree_glb(self, nodes, roots=(0,)):
        def change(tree):
            tree["nodes"] = nodes
            tree["scenes"] = [{"nodes": list(roots)}]
            if not roots:
                del tree["scenes"], tree["scene"]

        return changed_glb(change)

    def test_a_node_reached_twice_is_an_error(self):
        shared = [{"children": [index + 1, index + 1]} for index in range(40)] + [{"mesh": 0}]
        cases = [
            ("shared", self.tree_glb(shared)),
            ("own ancestor", self.tree_glb([{"mesh": 0, "children": [1]}, {"children": [0]}])),
            ("two parents", self.tree_glb([{"children": [2]}, {"children": [2]}, {"mesh": 0}], (0, 1))),
            ("no root", self.tree_glb([{"mesh": 0, "children": [1]}, {"children": [0]}], ())),
        ]
        for name, glb in cases:
            with self.subTest(name):
                folder, result = self.check(glb, sub=name)
                error = 'Model "tower": model file "tower.glb" could not be read: the node tree is not a tree'
                self.assertLines(result, folder, [f"  ERROR {error}"], 1)

    def test_a_deep_node_tree_is_walked(self):
        glb = self.tree_glb([{"children": [index + 1]} for index in range(5000)] + [{"mesh": 0}])
        folder, result = self.check(glb)
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"], 0)

    def test_a_broken_model_does_not_stop_the_rest(self):
        deep = b'{"nodes":' + b"[" * 100000 + b"]" * 100000 + b"}"
        cases = [
            ("recursion", glb_file(chunk(b"JSON", deep)), "RecursionError"),
            ("overflow", changed_glb(set_fields("nodes", 0, matrix=[10**400] * 16)), "OverflowError: int too large to convert to float"),
            ("attribute", changed_glb(set_fields("meshes", 0, primitives=[5])), "AttributeError: 'int' object has no attribute 'get'"),
        ]
        model = VALID_MANIFEST["models"][0]
        glb = simple_glb()
        for name, data, message in cases:
            with self.subTest(name):
                models = [dict(model, modelFile="bad.glb"), dict(model, id="other")]
                folder, _ = mod_folder(self.root / name, glb, {"models": models})
                (folder / "tower.glb").write_bytes(glb)
                (folder / "bad.glb").write_bytes(data)
                later, _ = mod_folder(self.root / name / "later", glb)
                result = run(later, str(folder))
                self.assertEqual(result.returncode, 1, result.stderr)
                lines = result.stdout.splitlines()
                error_prefix = f'  ERROR Model "tower": model file "bad.glb" could not be read: {message}'
                self.assertIn(error_prefix, result.stdout)
                self.assertIn(model_line("other", 10, 30, 20, 1, size_bytes=len(glb)), lines)
                self.assertIn(str(later), lines)
                self.assertIn("  OK", lines)
                self.assertLess(result.stdout.index(error_prefix), result.stdout.index(str(later)))

    def test_a_broken_manifest_does_not_stop_the_rest(self):
        broken = make_mod(self.root / "deep", b'{"type":' + b"[" * 100000 + b"]" * 100000 + b"}")
        good, _ = mod_folder(self.root / "good", simple_glb())
        result = run(good, str(broken))
        self.assertEqual(result.returncode, 1, result.stderr)
        lines = result.stdout.splitlines()
        error_prefix = "  ERROR manifest.json could not be read: RecursionError"
        self.assertIn(error_prefix, result.stdout)
        self.assertIn(str(good), lines)
        self.assertIn("  OK", lines)
        self.assertLess(result.stdout.index(error_prefix), result.stdout.index(str(good)))

    def test_out_of_memory_is_an_error_and_an_interrupt_is_not_caught(self):
        folder, _ = mod_folder(self.root / "case", simple_glb())

        def run_with(problem):
            checker = load_checker()

            def fail(*_args):
                raise problem

            checker.check_model = fail
            return checker.check_mod(folder)

        lines, error, _ = run_with(MemoryError())
        self.assertTrue(error)
        self.assertEqual(lines[1:], ['  ERROR Model "tower": model file "tower.glb" could not be read: MemoryError'])
        with self.assertRaises(KeyboardInterrupt):
            run_with(KeyboardInterrupt())

    def test_expected_failures_are_errors(self):
        folder, _ = mod_folder(self.root / "failures", simple_glb())
        for problem in (struct.error("bad unpack"), OSError("denied")):
            with self.subTest(type(problem).__name__):
                checker = load_checker()

                def fail(*_args, problem=problem):
                    raise problem

                checker.check_model = fail
                lines, error, _ = checker.check_mod(folder)
                self.assertTrue(error)
                text = checker._reason(problem)
                self.assertEqual(lines[1:], [f'  ERROR Model "tower": model file "tower.glb" could not be read: {text}'])

    def test_damaged_nodes_and_accessors_do_not_escape(self):
        cases = [
            (
                "missing sparse indices",
                lambda tree: tree["accessors"][0].update(sparse={"count": 1, "values": {"bufferView": 0}}),
                "KeyError: 'indices'",
            ),
            ("short matrix", lambda tree: tree["nodes"][0].update(matrix=[1.0, 0.0, 0.0]), "IndexError: list index out of range"),
            ("scalar matrix", lambda tree: tree["nodes"][0].update(matrix=5), "TypeError: 'int' object is not iterable"),
        ]
        for name, change, message in cases:
            with self.subTest(name):
                folder, result = self.check(changed_glb(change), sub=name)
                error = f'  ERROR Model "tower": model file "tower.glb" could not be read: {message}'
                self.assertLines(result, folder, [error], 1)

    def test_control_characters_cannot_break_a_line(self):
        glb = simple_glb(name="glass\n  OK\t\x1b[2K\x7f", material_fields={"doubleSided": True})
        folder, result = self.check(glb, model_updates={"role": "tower"})
        lines = [
            model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)),
            '  ERROR Model "tower": material "glass\\n  OK\\t\\x1b[2K\\x7f" is double-sided',
        ]
        self.assertLines(result, folder, lines, 1)


class ModelMaterials(CheckerCase):
    def test_tower_rejects_double_sided_material(self):
        glb = simple_glb(name="glass", material_fields={"doubleSided": True})
        folder, result = self.check(glb, model_updates={"role": "tower"}, sub="tower")
        lines = [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), '  ERROR Model "tower": material "glass" is double-sided']
        self.assertLines(result, folder, lines, 1)
        folder, result = self.check(glb, sub="other")
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"], 0)

    def test_tower_rejects_see_through_material(self):
        for mode in ("MASK", "BLEND"):
            glb = simple_glb(name="glass", material_fields={"alphaMode": mode})
            folder, result = self.check(glb, model_updates={"role": "tower"}, sub=mode)
            lines = [
                model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)),
                f'  ERROR Model "tower": material "glass" has alphaMode {mode}, not OPAQUE',
            ]
            self.assertLines(result, folder, lines, 1)
        folder, result = self.check(glb, sub="other")
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"], 0)

    def test_tower_allows_clear_glass_to_blend_on_its_own_node_beside_the_dark(self):
        data = glass_glb([("cab_glass", "cab_glass", {}), ("cab_glass_clear", "cab_glass_clear", {"alphaMode": "BLEND"})])
        folder, result = self.check(data, model_updates={"role": "tower"})
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 2, size_bytes=len(data)), "  OK"], 0)

    def test_tower_glass_errors(self):
        dark = ("cab_glass", "cab_glass", {})
        blend = {"alphaMode": "BLEND"}
        cases = [
            (
                "blend elsewhere",
                [dark, ("cab_glass_clear", "cab_glass_clear", blend), ("walls", "glass", blend)],
                'material "glass" has alphaMode BLEND, not OPAQUE',
            ),
            (
                "mask",
                [dark, ("cab_glass_clear", "cab_glass_clear", {"alphaMode": "MASK"})],
                'material "cab_glass_clear" has alphaMode MASK, not OPAQUE',
            ),
            (
                "double",
                [dark, ("cab_glass_clear", "cab_glass_clear", {**blend, "doubleSided": True})],
                'material "cab_glass_clear" is double-sided',
            ),
            (
                "other node",
                [dark, ("walls", "cab_glass_clear", blend)],
                'material "cab_glass_clear" is on a node that is not named "cab_glass_clear", so the app cannot hide it',
            ),
            (
                "clear alone",
                [("cab_glass_clear", "cab_glass_clear", blend)],
                'node "cab_glass_clear" needs a node "cab_glass" beside it',
            ),
        ]
        for name, parts, error in cases:
            with self.subTest(name):
                data = glass_glb(parts)
                folder, result = self.check(data, model_updates={"role": "tower"}, sub=name)
                lines = [model_line("tower", 10, 30, 20, len(parts), size_bytes=len(data)), f'  ERROR Model "tower": {error}']
                self.assertLines(result, folder, lines, 1)

    def test_tower_glass_node_errors(self):
        dark = ("cab_glass", "cab_glass", {})
        clear = ("cab_glass_clear", "cab_glass_clear", {"alphaMode": "BLEND"})
        nested = 'nodes "cab_glass" and "cab_glass_clear" must stand side by side, not one inside the other'
        twice = '2 nodes are named "{}", and the app can hide only one'
        cases = [
            ("clear inside dark", [dark, clear], {0: 1}, nested),
            ("dark inside clear", [clear, dark], {0: 1}, nested),
            ("clear deeper inside dark", [dark, ("frame", "frame", {}), clear], {0: 1, 1: 2}, nested),
            ("two clear", [dark, clear, clear], {}, twice.format("cab_glass_clear")),
            ("two dark beside a clear", [dark, dark, clear], {}, twice.format("cab_glass")),
        ]
        for name, parts, children, error in cases:
            with self.subTest(name):
                data = glass_glb(parts, children)
                folder, result = self.check(data, model_updates={"role": "tower"}, sub=name)
                lines = [model_line("tower", 10, 30, 20, len(parts), size_bytes=len(data)), f'  ERROR Model "tower": {error}']
                self.assertLines(result, folder, lines, 1)

    def test_tower_may_have_two_dark_glass_nodes_without_a_clear_one(self):
        data = glass_glb([("cab_glass", "cab_glass", {}), ("cab_glass", "cab_glass", {})])
        folder, result = self.check(data, model_updates={"role": "tower"})
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 2, size_bytes=len(data)), "  OK"], 0)

    def test_cab_may_be_double_sided_and_see_through(self):
        cases = [("double", {"doubleSided": True}), ("blend", {"alphaMode": "BLEND"})]
        for name, fields in cases:
            with self.subTest(name):
                glb = simple_glb(name="glass", material_fields=fields)
                folder, result = self.check(glb, model_updates={"role": "cab"}, sub=name)
                self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"], 0)

    def test_unused_tower_material_is_ignored(self):
        builder = GlbBuilder()
        opaque = builder.add_material("opaque")
        builder.add_material("glass", doubleSided=True)
        position = builder.add_position()
        indices = builder.add_rows([(0,)] * 3, "SCALAR", component=5125)
        builder.add_mesh([{"attributes": {"POSITION": position}, "indices": indices, "material": opaque}])
        builder.add_node(mesh=0)
        builder.tree["scenes"][0]["nodes"] = [0]
        data = builder.to_glb()
        folder, result = self.check(data, model_updates={"role": "tower"})
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(data)), "  OK"], 0)

    def test_flashing_light_needs_a_glowing_named_material(self):
        flashing = {"material": "lamp", "flashesPerMinute": 30}
        message = 'Model "tower": no glowing material is named "lamp", so nothing flashes'
        cases = [
            ("missing", simple_glb(name="lamp"), message),
            ("dark", simple_glb(name="lamp", material_fields={"emissiveFactor": [0, 0, 0]}), message),
            ("other name", simple_glb(name="beacon", material_fields={"emissiveFactor": [1, 0, 0]}), message),
            ("glowing", simple_glb(name="lamp", material_fields={"emissiveFactor": [0.5, 0, 0]}), None),
        ]
        for name, glb, error in cases:
            with self.subTest(name):
                folder, result = self.check(glb, model_updates={"flashingLight": flashing}, sub=name)
                line = model_line("tower", 10, 30, 20, 1, size_bytes=len(glb))
                if error is None:
                    self.assertLines(result, folder, [line, "  OK"], 0)
                else:
                    self.assertLines(result, folder, [line, f"  ERROR {error}"], 1)

    def test_unknown_required_extensions_are_errors(self):
        for extension in ("KHR_materials_emissive_strength", "KHR_materials_transmission", "KHR_materials_ior", "ACME_magic"):
            with self.subTest(extension):
                builder = simple_builder(material_fields={"doubleSided": True})
                builder.tree["extensionsRequired"] = [extension]
                data = builder.to_glb()
                folder, result = self.check(data, model_updates={"role": "tower"}, sub=extension)
                lines = [
                    model_line("tower", 10, 30, 20, 1, size_bytes=len(data)),
                    f'  ERROR Model "tower": requires the extension {extension}, which the app cannot draw',
                    '  ERROR Model "tower": material "m" is double-sided',
                ]
                self.assertLines(result, folder, lines, 1)

    def test_known_extensions_pass(self):
        builder = simple_builder()
        builder.tree["extensionsRequired"] = ["KHR_materials_specular", "KHR_texture_transform", "EXT_texture_webp", "KHR_draco_mesh_compression"]
        data = builder.to_glb()
        folder, result = self.check(data)
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(data)), "  OK"], 0)

    def test_mesh_quantization_passes_when_accessors_are_readable(self):
        builder = GlbBuilder()
        material = builder.add_material("m", normalTexture={"index": 0})
        builder.add_texture()
        position = builder.add_position()
        indices = builder.add_rows([(0,)] * 3, "SCALAR", component=5125)
        normal = builder.add_rows([(0, 32767, 0)] * 3, "VEC3", component=5122, normalized=True)
        tangent = builder.add_rows([(1, 0, 0, 1)] * 3, "VEC4", component=5126)
        builder.add_mesh([
            {"attributes": {"POSITION": position, "NORMAL": normal, "TANGENT": tangent}, "indices": indices, "material": material}
        ])
        builder.add_node(mesh=0)
        builder.tree["scenes"][0]["nodes"] = [0]
        builder.tree["extensionsRequired"] = ["KHR_mesh_quantization"]
        data = builder.to_glb()
        folder, result = self.check(data)
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(data)), "  OK"], 0)


class UncheckedParts(CheckerCase):
    def normal_mapped(self, min_max=True):
        """A model under a normal map, with its POSITION, NORMAL and TANGENT accessors at 0, 1 and 2 and its indices at 3."""
        builder = GlbBuilder()
        material = builder.add_material("m", normalTexture={"index": 0})
        builder.add_texture()
        position = builder.add_rows([(0, 0, 0), (10, 20, 30), (0, 0, 0)], min_max=((0, 0, 0), (10, 20, 30)) if min_max else None)
        normal = builder.add_rows([(0.0, 1.0, 0.0)] * 3)
        tangent = builder.add_rows([(1.0, 0.0, 0.0, 1.0)] * 3, "VEC4")
        indices = builder.add_rows([(0,)] * 3, "SCALAR", component=5125)
        attributes = {"POSITION": position, "NORMAL": normal, "TANGENT": tangent}
        builder.add_mesh([{"attributes": attributes, "indices": indices, "material": material}])
        builder.add_node(mesh=0)
        builder.tree["scenes"][0]["nodes"] = [0]
        return builder

    def assertNote(self, glb, sub, note, size=(10, 30, 20)):
        folder, result = self.check(glb, model_updates={"role": "tower"}, sub=sub, extra=["--strict"])
        lines = [model_line("tower", *size, 1, size_bytes=len(glb)), f'  NOTE Model "tower": {note}', "  OK"]
        self.assertLines(result, folder, lines, 0)

    def draco(self, builder, tree):
        view = builder.add_view(b"DRACO")
        primitives = tree["meshes"][0]["primitives"]
        primitives[0]["extensions"] = {"KHR_draco_mesh_compression": {"bufferView": view, "attributes": {}}}
        primitives.append(dict(primitives[0]))
        for accessor in tree["accessors"]:
            del accessor["bufferView"]
        tree["accessors"][3]["count"] = 6
        tree["extensionsRequired"] = ["KHR_draco_mesh_compression"]

    def test_draco_models_are_measured_from_their_accessors(self):
        builder = self.normal_mapped()
        self.draco(builder, builder.tree)
        builder.tree["materials"][0]["doubleSided"] = True
        glb = builder.to_glb()
        folder, result = self.check(glb, model_updates={"role": "tower"})
        lines = [
            model_line("tower", 10, 30, 20, 4, size_bytes=len(glb)),
            '  ERROR Model "tower": material "m" is double-sided',
            '  NOTE Model "tower": tangents not checked: the model is compressed',
        ]
        self.assertLines(result, folder, lines, 1)

    def test_meshopt_models_are_measured_from_their_accessors(self):
        for extension in ("EXT_meshopt_compression", "KHR_meshopt_compression"):
            with self.subTest(extension):
                builder = self.normal_mapped()
                packed = builder.add_view(b"packed")
                slice_ = builder.tree["bufferViews"].pop(packed)

                def change(tree, slice_=slice_, extension=extension):
                    tree["buffers"].append({"byteLength": 200, "extensions": {extension: {"fallback": True}}})
                    for view in tree["bufferViews"]:
                        view.update(buffer=1, extensions={extension: dict(slice_, count=3, byteStride=4, mode="ATTRIBUTES")})
                    tree["extensionsRequired"] = [extension]

                glb = changed_glb(change, builder)
                self.assertNote(glb, extension, "tangents not checked: the model is compressed")

    def sparse_accessor(self, builder, kind):
        indices = builder.add_view(struct.pack("<H", 1))
        values = builder.add_view(struct.pack(f"<{KIND_WIDTHS[kind]}f", *[1.0] * KIND_WIDTHS[kind]))
        sparse = {"count": 1, "indices": {"bufferView": indices, "componentType": 5123}, "values": {"bufferView": values}}
        return {"componentType": 5126, "count": 3, "type": kind, "sparse": sparse}

    def test_sparse_tangents_and_normals_give_a_note(self):
        for index, name, kind in ((1, "normals", "VEC3"), (2, "tangents", "VEC4")):
            with self.subTest(name):
                builder = self.normal_mapped()
                builder.tree["accessors"][index] = self.sparse_accessor(builder, kind)
                self.assertNote(builder.to_glb(), name, f"tangents not checked: the {name} are sparse")

    def test_sparse_positions_without_min_and_max_give_a_note(self):
        builder = self.normal_mapped()
        builder.tree["accessors"][0] = self.sparse_accessor(builder, "VEC3")
        self.assertNote(builder.to_glb(), "none", "size not checked in full: positions without min and max are sparse", (0, 0, 0))
        builder.tree["accessors"][0].update(min=[0, 0, 0], max=[10, 20, 30])
        glb = builder.to_glb()
        folder, result = self.check(glb, sub="both")
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"], 0)

    def test_skinned_node_transform_is_ignored(self):
        builder = self.normal_mapped()
        builder.tree["nodes"][0].update(skin=0, scale=[100, 100, 100])
        builder.tree["skins"] = [{"joints": [0]}]
        self.assertNote(builder.to_glb(), "case", "size is approximate: the model is skinned")

    def test_skinned_mesh_ignores_its_parent_transform(self):
        builder = self.normal_mapped()
        builder.tree["nodes"][0].update(skin=0)
        parent = builder.add_node(scale=[100, 100, 100], translation=[1000, 0, 0], children=[0])
        builder.tree["skins"] = [{"joints": [0]}]
        builder.tree["scenes"][0]["nodes"] = [parent]
        self.assertNote(builder.to_glb(), "parent", "size is approximate: the model is skinned")

    def test_skinned_size_limits_are_skipped(self):
        cases = [
            ("under", (1.0, 1.0, 1.0), None, (1, 1, 1)),
            ("over", (4000.0, 10.0, 10.0), None, (4000, 10, 10)),
            ("short tower", (10.0, 8.0, 10.0), "tower", (10, 10, 8)),
        ]
        for name, corner, role, size in cases:
            with self.subTest(name):
                builder = simple_builder(max_pos=corner)
                builder.tree["nodes"][0]["skin"] = 0
                builder.tree["skins"] = [{"joints": [0]}]
                glb = builder.to_glb()
                updates = {"role": role} if role else None
                folder, result = self.check(glb, model_updates=updates, sub=name)
                lines = [
                    model_line("tower", *size, 1, size_bytes=len(glb)),
                    '  NOTE Model "tower": size is approximate: the model is skinned',
                    "  OK",
                ]
                self.assertLines(result, folder, lines, 0)
                self.assertLines(run(folder, "--strict"), folder, lines, 0)


class ManyMessages(CheckerCase):
    def test_messages_are_kept_unique_without_scanning_the_list(self):
        checker = load_checker()

        class CountingList(list):
            comparisons = 0

            def __contains__(self, item):
                CountingList.comparisons += 1
                return super().__contains__(item)

        findings = checker.Findings("tower")
        findings.errors = CountingList()
        for index in range(200):
            findings.error(f"problem {index}")
        for index in range(200):
            findings.error(f"problem {index}")
        self.assertEqual(len(findings.errors), 200)
        self.assertEqual(CountingList.comparisons, 0)

    def test_errors_are_truncated_to_fifty_per_model(self):
        glb = changed_glb(lambda tree: tree["accessors"].extend([0] * 60))
        models = [dict(VALID_MANIFEST["models"][0], id=name) for name in ("a", "b")]
        folder, result = self.check(glb, manifest_updates={"models": models}, sub="errors")
        lines = []
        for name in ("a", "b"):
            lines += [f'  ERROR Model "{name}": accessor {index} is not an object' for index in range(2, 52)]
            lines.append("  ERROR ... and 10 more")
        self.assertLines(result, folder, lines, 1)

    def test_warnings_are_truncated_to_fifty_per_model(self):
        builder = simple_builder()
        view = builder.add_view(png_bytes(4096, 8))
        builder.tree["images"] = [{"bufferView": view, "name": f"i{index}"} for index in range(55)]
        glb = builder.to_glb()
        folder, result = self.check(glb, sub="warnings")
        lines = [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb))]
        lines += [f'  WARNING Model "tower": image "i{index}" is 4096 x 8 px, over the 2048 px limit' for index in range(50)]
        lines.append("  WARNING ... and 5 more")
        self.assertLines(result, folder, lines, 0)
        self.assertLines(run(folder, "--strict"), folder, lines, 1)


class ModelTangents(CheckerCase):
    def normal_mapped_glb(self, positions=3, normals=None, tangents=None, *, include_normal=True, include_tangent=True, normal_map=True):
        builder = GlbBuilder()
        fields = {"normalTexture": {"index": 0}} if normal_map else {}
        material = builder.add_material("m", **fields)
        if normal_map:
            builder.add_texture()
        position = builder.add_position(count=positions)
        indices = builder.add_rows([(0,)] * positions, "SCALAR", component=5125)
        attributes = {"POSITION": position}
        if include_normal:
            attributes["NORMAL"] = builder.add_rows(normals or [(0.0, 1.0, 0.0)] * positions, "VEC3")
        if include_tangent:
            attributes["TANGENT"] = builder.add_rows(tangents or [(1.0, 0.0, 0.0, 1.0)] * positions, "VEC4")
        builder.add_mesh([{"attributes": attributes, "indices": indices, "material": material}])
        builder.add_node(mesh=0)
        builder.tree["scenes"][0]["nodes"] = [0]
        return builder.to_glb()

    def test_sound_tangents_pass(self):
        glb = self.normal_mapped_glb(tangents=[(1.0, 0.0, 0.0, 1.0), (1.0, 0.0, 0.0, -1.0), (0.0, 0.0, 1.0, 1.0)])
        folder, result = self.check(glb, sub="sound")
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"], 0)
        plain = self.normal_mapped_glb(include_normal=False, include_tangent=False, normal_map=False)
        folder, result = self.check(plain, sub="plain")
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(plain)), "  OK"], 0)

    def test_many_nodes_of_one_mesh_are_measured_once(self):
        checker = load_checker()
        builder = GlbBuilder()
        material = builder.add_material("m", normalTexture={"index": 0})
        builder.add_texture()
        position = builder.add_position(count=3)
        indices = builder.add_rows([(0,)] * 3, "SCALAR", component=5125)
        normal = builder.add_rows([(0.0, 1.0, 0.0)] * 3, "VEC3")
        tangent = builder.add_rows([(2.0, 0.0, 0.0, 1.0)] * 3, "VEC4")
        attributes = {"POSITION": position, "NORMAL": normal, "TANGENT": tangent}
        builder.add_mesh([{"attributes": attributes, "indices": indices, "material": material}])
        for _ in range(20):
            builder.add_node(mesh=0)
        builder.tree["scenes"][0]["nodes"] = list(range(20))
        glb = builder.to_glb()
        folder, _ = mod_folder(self.root / "shared", glb)
        calls = []
        original = checker.read_accessor

        def counting(*args, **kwargs):
            calls.append(1)
            return original(*args, **kwargs)

        with mock.patch.object(checker, "read_accessor", counting):
            lines, error, warning = checker.check_mod(folder)
        self.assertFalse(error)
        self.assertTrue(warning)
        expected = [
            str(folder),
            model_line("tower", 10, 30, 20, 20, size_bytes=len(glb)),
            '  WARNING Model "tower": 3 vertices under a normal map lack a sound tangent',
        ]
        self.assertEqual(lines, expected)
        self.assertEqual(len(calls), 2)

    def test_a_missing_buffer_under_tangents_gives_no_tangent_warning(self):
        builder = GlbBuilder()
        material = builder.add_material("m", normalTexture={"index": 0})
        builder.add_texture()
        position = builder.add_position(count=3)
        indices = builder.add_rows([(0,)] * 3, "SCALAR", component=5125)
        normal = builder.add_rows([(0.0, 1.0, 0.0)] * 3, "VEC3")
        tangent = builder.add_rows([(1.0, 0.0, 0.0, 1.0)] * 3, "VEC4")
        attributes = {"POSITION": position, "NORMAL": normal, "TANGENT": tangent}
        builder.add_mesh([{"attributes": attributes, "indices": indices, "material": material}])
        builder.add_node(mesh=0)
        builder.tree["scenes"][0]["nodes"] = [0]

        def change(tree):
            tree["buffers"].append({"uri": "missing.bin", "byteLength": 100})
            views = tree["bufferViews"]
            normal_view = len(views)
            views.append({"buffer": 1, "byteOffset": 0, "byteLength": 36})
            tangent_view = len(views)
            views.append({"buffer": 1, "byteOffset": 0, "byteLength": 48})
            tree["accessors"][normal]["bufferView"] = normal_view
            tree["accessors"][tangent]["bufferView"] = tangent_view

        glb = changed_glb(change, builder)
        folder, result = self.check(glb, sub="missing")
        lines = [
            model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)),
            '  ERROR Model "tower": external file "missing.bin" is missing',
        ]
        self.assertLines(result, folder, lines, 1)

    def test_missing_tangents_or_normals_warn(self):
        for name, kwargs in (("tangent", {"include_tangent": False}), ("normal", {"include_normal": False})):
            with self.subTest(name):
                glb = self.normal_mapped_glb(**kwargs)
                folder, result = self.check(glb, sub=name)
                lines = [
                    model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)),
                    '  WARNING Model "tower": 3 vertices under a normal map lack a sound tangent',
                ]
                self.assertLines(result, folder, lines, 0)

    def test_unsound_tangents_are_counted(self):
        tangents = [
            (1.0, 0.0, 0.0, 1.0),
            (1.0, 0.0, 0.0, -1.0),
            (2.0, 0.0, 0.0, 1.0),
            (0.0, 1.0, 0.0, 1.0),
            (1.0, 0.0, 0.0, 0.5),
            (0.99, 0.05, 0.0, 1.0),
        ]
        glb = self.normal_mapped_glb(positions=6, tangents=tangents)
        folder, result = self.check(glb)
        lines = [
            model_line("tower", 10, 30, 20, 2, size_bytes=len(glb)),
            '  WARNING Model "tower": 4 vertices under a normal map lack a sound tangent',
        ]
        self.assertLines(result, folder, lines, 0)

    def test_tangents_and_normals_must_be_finite(self):
        sound = (1.0, 0.0, 0.0, 1.0)
        cases = [
            ("tangent", {"tangents": [(math.nan, 0.0, 0.0, 1.0), sound, sound]}),
            ("normal", {"normals": [(0.0, math.inf, 0.0), (0.0, 1.0, 0.0), (0.0, 1.0, 0.0)]}),
        ]
        for name, kwargs in cases:
            with self.subTest(name):
                glb = self.normal_mapped_glb(**kwargs)
                folder, result = self.check(glb, sub=name)
                lines = [
                    model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)),
                    '  WARNING Model "tower": 1 vertices under a normal map lack a sound tangent',
                ]
                self.assertLines(result, folder, lines, 0)

    def test_interleaved_tangent_accessor_is_read(self):
        builder = GlbBuilder()
        material = builder.add_material("m", normalTexture={"index": 0})
        builder.add_texture()
        position = builder.add_position()
        indices = builder.add_rows([(0,)] * 3, "SCALAR", component=5125)
        normal = builder.add_rows([(0.0, 1.0, 0.0)] * 3, "VEC3")
        row = b"\x00" * 16 + struct.pack("<4f", 1.0, 0.0, 0.0, 1.0)
        view = builder.add_view(row * 3, stride=32)
        tangent = builder.add_accessor(view, 3, "VEC4", 5126, byte_offset=16)
        builder.add_mesh([
            {"attributes": {"POSITION": position, "NORMAL": normal, "TANGENT": tangent}, "indices": indices, "material": material}
        ])
        builder.add_node(mesh=0)
        builder.tree["scenes"][0]["nodes"] = [0]
        data = builder.to_glb()
        folder, result = self.check(data)
        self.assertLines(result, folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(data)), "  OK"], 0)


class CommandLine(CheckerCase):
    def install_checker(self, root):
        installed = root / "resources" / "check_scenery.py"
        installed.parent.mkdir(parents=True, exist_ok=True)
        installed.write_bytes(CHECKER.read_bytes())
        return installed

    def run_installed(self, installed, *args):
        return subprocess.run(
            [sys.executable, str(installed), *args], check=False, capture_output=True, text=True, encoding="utf-8"
        )

    def test_bad_call_exits_2(self):
        folder = make_mod(self.root, VALID_MANIFEST)
        for args in (["--bogus", str(folder)], [str(self.root / "missing")]):
            with self.subTest(args):
                result = subprocess.run([sys.executable, str(CHECKER), *args], check=False, capture_output=True, text=True)
                self.assertEqual(result.returncode, 2)
                self.assertIn("usage:", result.stderr)

    def test_no_mod_found_exits_2(self):
        installed = self.install_checker(self.root)
        result = self.run_installed(installed)
        self.assertEqual(result.returncode, 2)
        self.assertIn("no scenery mod found", result.stderr)
        hidden = self.root / "mods" / ".hidden"
        hidden.mkdir(parents=True)
        (hidden / "manifest.json").write_text(json.dumps(VALID_MANIFEST), encoding="utf-8")
        write_bytes(hidden / "tower.glb", simple_glb())
        self.put_mod("plane", json.dumps({"type": "aircraft"}).encode("utf-8"))
        result = self.run_installed(installed)
        self.assertEqual(result.returncode, 2)
        self.assertIn("no scenery mod found", result.stderr)

    def test_discovers_nested_scenery_mods_without_arguments(self):
        installed = self.install_checker(self.root)
        data = simple_glb()
        nested = self.root / "mods" / "a" / "b"
        nested.mkdir(parents=True)
        (nested / "manifest.json").write_text(json.dumps(VALID_MANIFEST), encoding="utf-8")
        write_bytes(nested / "tower.glb", data)
        result = self.run_installed(installed)
        expected = [str(nested.resolve()), model_line("tower", 10, 30, 20, 1, size_bytes=len(data)), "  OK"]
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(result.stdout.splitlines(), expected)

    def test_manifest_directly_in_mods_is_reported(self):
        installed = self.install_checker(self.root)
        mods = self.root / "mods"
        write_bytes(mods / "manifest.json", json.dumps(VALID_MANIFEST).encode("utf-8"))
        write_bytes(mods / "tower.glb", simple_glb())
        result = self.run_installed(installed)
        expected = [
            str(mods.resolve()),
            "  ERROR manifest.json lies directly in the mods folder; the app looks only in its subfolders",
        ]
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertEqual(result.stdout.splitlines(), expected)

    def test_manifest_directly_in_mods_comes_before_subfolder_mods(self):
        installed = self.install_checker(self.root)
        mods = self.root / "mods"
        write_bytes(mods / "manifest.json", json.dumps(VALID_MANIFEST).encode("utf-8"))
        write_bytes(mods / "tower.glb", simple_glb())
        glb = simple_glb()
        good = self.put_mod("good", json.dumps(VALID_MANIFEST).encode("utf-8"), glb)
        result = self.run_installed(installed)
        expected = [
            str(mods.resolve()),
            "  ERROR manifest.json lies directly in the mods folder; the app looks only in its subfolders",
            str(good),
            model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)),
            "  OK",
        ]
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertEqual(result.stdout.splitlines(), expected)

    def test_linked_mod_folders_are_followed_once(self):
        installed = self.install_checker(self.root)
        glb = simple_glb()
        dev = self.root / "dev"
        write_bytes(dev / "manifest.json", json.dumps(VALID_MANIFEST).encode("utf-8"))
        write_bytes(dev / "tower.glb", glb)
        mods = self.root / "mods"
        mods.mkdir(parents=True)
        first = mods / "a-link"
        second = mods / "b-link"
        loop = dev / "loop"
        link_folder(first, dev)
        link_folder(second, dev)
        link_folder(loop, dev)
        for link in (loop, first, second):
            self.addCleanup(remove_link, link)
        result = subprocess.run(
            [sys.executable, str(installed)],
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=60,
        )
        expected = [str(mods.resolve() / "a-link"), model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"]
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(result.stdout.splitlines(), expected)

    @unittest.skipUnless(sys.platform == "win32", "Windows letter case")
    def test_manifest_name_case_is_found_without_arguments(self):
        installed = self.install_checker(self.root)
        glb = simple_glb()
        folder = self.root / "mods" / "cap"
        write_bytes(folder / "Manifest.json", json.dumps(VALID_MANIFEST).encode("utf-8"))
        write_bytes(folder / "tower.glb", glb)
        result = self.run_installed(installed)
        expected = [str(folder.resolve()), model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"]
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(result.stdout.splitlines(), expected)
        self.assertLines(run(folder), folder, [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"], 0)

    def assert_old_tower_mods_reported(self, result, *folders):
        expected = [line for folder in folders for line in (str(folder), f"  ERROR {OLD_TOWER_MESSAGE}")]
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertEqual(result.stdout.splitlines(), expected)

    def test_old_tower_mod_by_type_is_reported_without_arguments(self):
        installed = self.install_checker(self.root)
        folder = self.put_mod("old", json.dumps({"type": "tower"}).encode("utf-8"))
        self.assert_old_tower_mods_reported(self.run_installed(installed), folder)

    def test_old_tower_mod_by_airports_is_reported_without_arguments(self):
        installed = self.install_checker(self.root)
        folder = self.put_mod("old", json.dumps({"airports": ["KSFO"]}).encode("utf-8"))
        self.assert_old_tower_mods_reported(self.run_installed(installed), folder)

    def test_old_tower_mod_and_scenery_mod_are_listed_in_path_order(self):
        installed = self.install_checker(self.root)
        glb = simple_glb()
        good = self.put_mod("a-good", json.dumps(VALID_MANIFEST).encode("utf-8"), glb)
        old = self.put_mod("b-old", json.dumps({"type": "tower"}).encode("utf-8"))
        result = self.run_installed(installed)
        expected = [str(good), model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK", str(old), f"  ERROR {OLD_TOWER_MESSAGE}"]
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertEqual(result.stdout.splitlines(), expected)

    def test_old_tower_mod_named_on_the_command_line_gets_only_that_message(self):
        folder = make_mod(self.root, dict(VALID_MANIFEST, type="tower"))
        self.assert_old_tower_mods_reported(run(folder), folder)

    def test_aircraft_mod_is_passed_over_without_arguments(self):
        installed = self.install_checker(self.root)
        glb = simple_glb()
        good = self.put_mod("good", json.dumps(VALID_MANIFEST).encode("utf-8"), glb)
        self.put_mod("plane", json.dumps({"type": "aircraft"}).encode("utf-8"))
        result = self.run_installed(installed)
        expected = [str(good), model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"]
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(result.stdout.splitlines(), expected)

    def put_mod(self, name, manifest, data=None):
        folder = self.root / "mods" / name
        write_bytes(folder / "manifest.json", manifest)
        if data is not None:
            write_bytes(folder / "tower.glb", data)
        return folder.resolve()

    def test_manifests_the_app_drops_are_reported_without_arguments(self):
        text = json.dumps(VALID_MANIFEST).encode("utf-8")
        no_type = json.dumps({key: value for key, value in VALID_MANIFEST.items() if key != "type"}).encode("utf-8")
        cases = [
            (b"\xef\xbb\xbf" + text, "manifest.json starts with a byte order mark, so the app will not list the mod"),
            (text[:-1], "manifest.json is not valid JSON, so the app will not list the mod"),
            (no_type, 'manifest.json has no type "scenery", so the app will not list the mod'),
            (text.replace(b'"scenery"', b'"scenary"'), 'manifest.json has type "scenary", not "scenery", so the app will not list the mod'),
        ]
        installed = self.install_checker(self.root)
        for manifest, message in cases:
            with self.subTest(message):
                folder = self.put_mod("broken", manifest)
                result = self.run_installed(installed)
                self.assertLines(result, folder, [f"  ERROR {message}"], 1)
        glb = simple_glb()
        good = self.put_mod("good", text, glb)
        result = self.run_installed(installed)
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        line = model_line("tower", 10, 30, 20, 1, size_bytes=len(glb))
        self.assertEqual(result.stdout.splitlines(), [str(folder), f"  ERROR {message}", str(good), line, "  OK"])

    def test_other_kinds_of_mod_are_skipped_without_arguments(self):
        installed = self.install_checker(self.root)
        self.put_mod("a", b'{"type": "aircraft"}')
        self.put_mod("c", b'{"aircraftTypes": []}')
        self.put_mod("tower-positions", b"not json")
        glb = simple_glb()
        good = self.put_mod("good", json.dumps(VALID_MANIFEST).encode("utf-8"), glb)
        result = self.run_installed(installed)
        self.assertLines(result, good, [model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"], 0)

    def test_output_is_plain_ascii(self):
        manifest = json.loads(json.dumps(VALID_MANIFEST))
        manifest["airport"] = "KJ\u00c9F"
        folder = make_mod(self.root, manifest)
        result = run(folder)
        self.assertEqual(result.returncode, 1)
        result.stdout.encode("ascii")
        self.assertIn('airport: "KJ\\xc9F" is not 3 or 4 letters or digits', result.stdout)

    def test_blender_arguments_follow_double_dash(self):
        checker = load_checker()
        blender = ["--background", "--python", "check_scenery.py", "--", "--strict", "mod"]
        self.assertEqual(checker.script_args(blender), ["--strict", "mod"])
        self.assertEqual(checker.script_args(["--strict", "mod"]), ["--strict", "mod"])

    def test_an_installed_bpy_is_not_blender(self):
        installed = self.install_checker(self.root)
        write_bytes(self.root / "fake" / "bpy.py", b"")
        glb = simple_glb(max_pos=(10.0, 8.0, 10.0))
        folder, _ = mod_folder(self.root / "warn", glb, model_updates={"role": "tower"})
        result = subprocess.run(
            [sys.executable, str(installed), "--strict", str(folder)],
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            env=dict(os.environ, PYTHONPATH=str(self.root / "fake")),
        )
        lines = [
            str(folder),
            model_line("tower", 10, 10, 8, 1, size_bytes=len(glb)),
            '  WARNING Model "tower": tower height 8.0 m is under 10 m',
        ]
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertEqual(result.stdout.splitlines(), lines)

    def test_blender_without_double_dash_checks_the_mods_folder(self):
        installed = self.install_checker(self.root)
        glb = simple_glb()
        good = self.put_mod("good", json.dumps(VALID_MANIFEST).encode("utf-8"), glb)
        runner = self.root / "runner.py"
        runner.write_text(
            "import runpy, sys, types\n"
            "sys.modules['bpy'] = types.ModuleType('bpy')\n"
            f"script = {json.dumps(str(installed))}\n"
            "sys.argv = [script, '--background', '--python', 'check_scenery.py']\n"
            "runpy.run_path(script, run_name='__main__')\n",
            encoding="utf-8",
        )
        result = subprocess.run(
            [sys.executable, str(runner)], check=False, capture_output=True, text=True, encoding="utf-8"
        )
        expected = [str(good), model_line("tower", 10, 30, 20, 1, size_bytes=len(glb)), "  OK"]
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(result.stdout.splitlines(), expected)


class BundledMod(unittest.TestCase):
    def test_ksfo_passes(self):
        result = subprocess.run(
            [sys.executable, str(CHECKER), str(KSFO)], check=False, capture_output=True, text=True, encoding="utf-8"
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(result.stdout.splitlines()[-1], "  OK")


class AppBundle(unittest.TestCase):
    def test_both_app_bundles_hold_the_checker(self):
        for name in ("tauri.conf.json", "tauri.macos.conf.json"):
            with self.subTest(config=name):
                config = json.loads((ROOT / "src-tauri" / name).read_text(encoding="utf-8"))
                self.assertIn("resources/check_scenery.py", config["bundle"]["resources"])


if __name__ == "__main__":
    unittest.main()
