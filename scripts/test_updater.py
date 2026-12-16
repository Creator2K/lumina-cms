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

    def test_install_and_rollback(self):
        worker.current = Mock(side_effect=["0.2.0", "0.3.0", "0.3.0", "0.2.0"])
        self.assertEqual(worker.execute(("install","0.2.0","0.3.0"))[0],"success")
        self.assertIn(":0.3.0", worker.override.read_text())
        self.assertEqual(worker.execute(("rollback","0.3.0","0.2.0"))[0],"success")
        self.assertIn("lumina-local:", worker.override.read_text())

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
