"""Tests for build_converter's virtual environment setup.

Each case drives setup_venv in a temporary folder with creation and installation
replaced; no real environment is made and nothing outside the temporary folder is removed.

Run:
    uv run --no-project --python 3.12 python -m unittest discover -s scripts/shipping/build -p "test_*.py" -v
"""

import contextlib
import importlib.util
import io
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).parent / "build_converter.py"
_spec = importlib.util.spec_from_file_location("build_converter", SCRIPT)
bc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bc)

UV_COMMAND = ["uv", "venv", "--seed", "--python", "3.12"]


class BuildConverterVenvTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.tmp = Path(self._tmp.name)
        self.venv_dir = self.tmp / "converter-venv"
        self.requirements = self.tmp / "requirements.txt"
        self.requirements.write_text("", encoding="utf-8")
        self.python_exe = bc.get_venv_python(self.venv_dir)

    def make_venv(self, cfg_text: str | None) -> None:
        self.venv_dir.mkdir(parents=True, exist_ok=True)
        if cfg_text is not None:
            (self.venv_dir / "pyvenv.cfg").write_text(cfg_text, encoding="utf-8")
        self.python_exe.parent.mkdir(parents=True, exist_ok=True)
        self.python_exe.write_text("", encoding="utf-8")

    def run_setup(self, running=(3, 12), uv_path=None, on_create=None):
        out = io.StringIO()
        err = io.StringIO()
        with (
            mock.patch.object(bc, "running_version", return_value=running),
            mock.patch.object(bc.shutil, "which", return_value=uv_path),
            mock.patch.object(bc.venv, "create", side_effect=on_create) as create,
            mock.patch.object(bc.subprocess, "check_call") as check_call,
            contextlib.redirect_stdout(out),
            contextlib.redirect_stderr(err),
        ):
            try:
                result = bc.setup_venv(self.venv_dir, self.requirements)
                code = None
            except SystemExit as exc:
                result = None
                code = exc.code
        return result, code, create, check_call, out.getvalue(), err.getvalue()

    def test_312_environment_is_kept(self):
        spellings = ("version = 3.12.4\n", "version_info = 3.12.4.final.0\n")
        self.make_venv(spellings[0])
        sentinel = self.venv_dir / "keep.txt"
        sentinel.write_text("keep", encoding="utf-8")
        for spelling in spellings:
            with self.subTest(cfg=spelling.strip()):
                (self.venv_dir / "pyvenv.cfg").write_text(spelling, encoding="utf-8")
                result, code, create, check_call, out, err = self.run_setup(running=(3, 14), uv_path="/fake/uv")
                self.assertIsNone(code)
                self.assertEqual(result, self.python_exe)
                create.assert_not_called()
                self.assertEqual(check_call.call_count, 1)
                self.assertEqual(check_call.call_args.args[0][:2], [str(self.python_exe), "-m"])
                self.assertTrue(sentinel.exists())
                self.assertEqual(err, "")
                self.assertNotIn("making it again", out)

    def test_other_version_environment_is_replaced(self):
        cases = [("version = 3.14.0\n", "3.14"), (None, "an unknown version")]
        for cfg_text, shown in cases:
            with self.subTest(made_by=shown):
                self.make_venv(cfg_text)
                sentinel = self.venv_dir / "old.txt"
                sentinel.write_text("old", encoding="utf-8")
                existed_at_create = []
                result, code, create, check_call, out, err = self.run_setup(
                    running=(3, 12),
                    on_create=lambda *args, **kwargs: existed_at_create.append(self.venv_dir.exists()),
                )
                self.assertIsNone(code)
                self.assertEqual(result, self.python_exe)
                create.assert_called_once_with(self.venv_dir, with_pip=True)
                self.assertEqual(existed_at_create, [False])
                self.assertFalse(self.venv_dir.exists())
                self.assertFalse(sentinel.exists())
                expected = f"[build_converter] {self.venv_dir} was made by Python {shown}; making it again with 3.12"
                self.assertIn(expected, out)
                self.assertEqual(err, "")

    def test_running_312_uses_venv_create_not_uv(self):
        result, code, create, check_call, out, err = self.run_setup(running=(3, 12), uv_path="C:/fake/uv.exe")
        self.assertIsNone(code)
        self.assertEqual(result, self.python_exe)
        create.assert_called_once_with(self.venv_dir, with_pip=True)
        self.assertEqual(check_call.call_count, 1)
        self.assertNotEqual(check_call.call_args.args[0][0], "uv")
        self.assertEqual(err, "")

    def test_running_314_with_uv_uses_uv(self):
        result, code, create, check_call, out, err = self.run_setup(running=(3, 14), uv_path="C:/fake/uv.exe")
        self.assertIsNone(code)
        self.assertEqual(result, self.python_exe)
        create.assert_not_called()
        self.assertEqual(check_call.call_count, 2)
        self.assertEqual(check_call.call_args_list[0], mock.call(UV_COMMAND + [str(self.venv_dir)]))
        self.assertEqual(check_call.call_args_list[1].args[0][0], str(self.python_exe))
        self.assertEqual(err, "")

    def test_running_314_without_uv_fails_and_keeps_existing_environment(self):
        self.make_venv("version = 3.13.2\n")
        sentinel = self.venv_dir / "old.txt"
        sentinel.write_text("old", encoding="utf-8")
        result, code, create, check_call, out, err = self.run_setup(running=(3, 14), uv_path=None)
        expected = (
            "[build_converter] ERROR: the converter needs Python 3.12, and this is 3.14. "
            "Install uv (https://docs.astral.sh/uv/) or run this script with Python 3.12.\n"
        )
        self.assertEqual(code, 1)
        self.assertIsNone(result)
        self.assertEqual(err, expected)
        self.assertNotIn("making it again", out)
        self.assertTrue(sentinel.exists())
        self.assertEqual((self.venv_dir / "pyvenv.cfg").read_text(encoding="utf-8"), "version = 3.13.2\n")
        create.assert_not_called()
        check_call.assert_not_called()


if __name__ == "__main__":
    unittest.main()
