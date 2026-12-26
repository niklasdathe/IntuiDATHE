"""Film setup follows video/README.md and the SolidCraft v0.72.0 release assets."""
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from video import make


class FilmSetup(unittest.TestCase):
    def test_incomplete_custom_installations_are_preserved(self):
        for key in ("LINUXCNC_DIR", "SOLIDCRAFT_CLI"):
            with self.subTest(key=key), tempfile.TemporaryDirectory() as root:
                marker = Path(root) / "local-work"
                marker.write_text("keep")
                with patch.dict(os.environ, {key: root}, clear=True), patch.object(make, "run") as run:
                    with self.assertRaisesRegex(SystemExit, key):
                        make.build()
                    run.assert_not_called()
                    self.assertEqual(marker.read_text(), "keep")

    def test_missing_python_package_stops_before_the_first_step(self):
        # Regression, no outside reference: IntuiSCAN's simulation needs matplotlib, and without
        # it the film stopped only after everything had been built.
        steps = []

        def fetch():
            steps.append("fetch")

        with patch.object(make, "MODULES", {"json": "json", "no_such_module_": "the-package"}), \
                patch.object(make, "STEPS", (fetch,)), patch.object(make.shutil, "which", return_value="/bin/true"), \
                patch.object(make.sys, "argv", ["make.py"]):
            with self.assertRaisesRegex(SystemExit, "the-package"):
                make.main()
        self.assertEqual(steps, [])

    def test_release_name_and_rejection_before_execution(self):
        with tempfile.TemporaryDirectory() as root, patch.dict(os.environ, {}, clear=True):
            def download(*cmd, **kwargs):
                self.assertEqual(cmd[-1], "https://github.com/tangency-labs/solidcraft/releases/"
                                 "download/v0.72.0/solidcraft-0.72.0-linux-x86_64.AppImage")
                cmd[-2].write_bytes(b"truncated")

            with patch.object(make, "TOOLS", Path(root)), patch.object(make, "run", side_effect=download) as run:
                with self.assertRaisesRegex(SystemExit, "SHA-256"):
                    make.build()
                run.assert_called_once()
