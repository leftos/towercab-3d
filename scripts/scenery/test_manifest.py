"""Tests for the manifest writer the model scripts share."""

import json
import tempfile
import unittest
from pathlib import Path

from common import manifest

ENTRY = {"id": "hangar", "modelFile": "hangar.glb", "position": {"lat": 0, "lon": 0}}


class InstalledVersion(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.folder = self.root / "KJFK"
        self.glb = self.root / "made.glb"
        self.glb.write_bytes(b"glTF")

    def installed(self, before, **settings):
        """The version after an install over a manifest of version before, or over none."""
        if before is not None:
            self.folder.mkdir()
            (self.folder / "manifest.json").write_text(json.dumps({"version": before, "models": []}), encoding="utf-8")
        manifest.install(self.folder, "KJFK", self.glb, ENTRY, **settings)
        return json.loads((self.folder / "manifest.json").read_text(encoding="utf-8"))["version"]

    def test_a_lower_script_version_leaves_the_manifest_version(self):
        self.assertEqual(self.installed("1.1.1", version="1.1.0"), "1.1.1")

    def test_a_higher_script_version_raises_the_manifest_version(self):
        self.assertEqual(self.installed("1.0.0", version="1.1.0"), "1.1.0")

    def test_versions_compare_as_numbers(self):
        self.assertEqual(self.installed("1.9.0", version="1.10.0"), "1.10.0")

    def test_a_new_manifest_takes_the_script_version(self):
        self.assertEqual(self.installed(None, version="0.9.0"), "0.9.0")

    def test_a_script_without_a_version_leaves_the_manifest_version(self):
        self.assertEqual(self.installed("1.1.1"), "1.1.1")


class ModelOrder(unittest.TestCase):
    def test_the_tower_comes_first_then_the_cab_then_the_rest_by_id(self):
        entries = [ENTRY | {"id": "annex"}, ENTRY | {"id": "room", "role": "cab"}, ENTRY | {"id": "spire", "role": "tower"}]
        for order in (entries, entries[::-1]):
            with self.subTest([entry["id"] for entry in order]), tempfile.TemporaryDirectory() as temp:
                folder = Path(temp) / "KJFK"
                glb = Path(temp) / "made.glb"
                glb.write_bytes(b"glTF")
                for entry in order:
                    manifest.install(folder, "KJFK", glb, entry)
                models = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))["models"]
                self.assertEqual([model["id"] for model in models], ["spire", "room", "annex"])


if __name__ == "__main__":
    unittest.main()
