# Offline tests. Docker and the HTTP health check are replaced by local stubs.
import importlib.util
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location("updater", Path(__file__).resolve().parents[1] / "deploy" / "updater.py")
worker = importlib.util.module_from_spec(spec)
with patch.dict(sys.modules, {"fcntl": Mock()}):
    spec.loader.exec_module(worker)


class UpdateTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        worker.previous = Path(temp.name) / "previous.json"
        worker.override = Path(temp.name) / "override.json"
        worker.docker = Mock(side_effect=lambda *args, **kwargs: "sha256:"+"a"*64 if args[0] == "inspect" else "app")
        worker.time.sleep = Mock()

    def test_bind_host_data(self):
        with patch.dict(worker.os.environ, {}):
            worker.docker = Mock(return_value="/srv/studio/data")
            worker.bind_host_data("app")
            self.assertEqual(worker.os.environ["LUMINA_DATA_DIR"], "/srv/studio/data")
            worker.docker.return_value = r"D:\studio\data"
            worker.bind_host_data("app")
            self.assertEqual(worker.os.environ["LUMINA_DATA_DIR"], "/run/desktop/mnt/host/d/studio/data")
            worker.docker.return_value = ""
            with self.assertRaises(ValueError):
                worker.bind_host_data("app")

    def test_install_and_rollback(self):
        worker.current = Mock(side_effect=["0.2.0", "0.3.0", "0.3.0", "0.2.0"])
        self.assertEqual(worker.execute(("install","0.2.0","0.3.0"))[0],"success")
        self.assertIn(":0.3.0", worker.override.read_text())
        self.assertEqual(worker.execute(("rollback","0.3.0","0.2.0"))[0],"success")
        self.assertIn("lumina-local:", worker.override.read_text())

    def test_pull_failed_preserves_running_app(self):
        worker.current = Mock(return_value="0.2.0")
        worker.docker.side_effect = ["app", "sha256:"+"a"*64, "", worker.subprocess.TimeoutExpired("pull", 900)]
        self.assertEqual(worker.execute(("install","0.2.0","0.3.0"))[0], "failed")
        self.assertFalse(worker.override.exists())

    def test_bad_health_restores_image(self):
        worker.current = Mock(return_value="0.2.0")
        result = worker.execute(("install","0.2.0","0.3.0"))
        self.assertEqual(result[0], "failed")
        self.assertIn("lumina-local:", worker.override.read_text())

    def test_reject_untrusted_target(self):
        with self.assertRaises(ValueError):
            worker.execute(("install","0.2.0","latest"))
        worker.docker.assert_not_called()


if __name__ == "__main__":
    unittest.main()
