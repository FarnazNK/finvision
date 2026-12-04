import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import factory_orchestrator as factory


class FactoryBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.path = "src/utils/format.ts"
        target = self.root / self.path
        target.parent.mkdir(parents=True)
        target.write_text("export const x = 1;")
        override = patch.object(factory, "ROOT", self.root)
        override.start()
        self.addCleanup(override.stop)
        self.item = {"path": self.path,
                     "before": hashlib.sha256(target.read_bytes()).hexdigest(),
                     "content": "export const x = 2;"}

    def test_valid_bundle(self):
        factory.apply_bundle({"files": [self.item]})
        self.assertEqual((self.root / self.path).read_text(), self.item["content"])

    def test_forbidden_paths(self):
        for name in [".github/workflows/ci.yml", "src/utils/../app/store.ts",
                     "src/utils/format.test.ts", "ai-service/app/privacy.py",
                     "/src/utils/format.ts"]:
            with self.subTest(name=name), self.assertRaises(ValueError):
                factory.path_for(name)

    def test_reject_stale_or_duplicate(self):
        for files in [[{**self.item, "before": "bad"}], [self.item, self.item]]:
            with self.assertRaises(ValueError):
                factory.validate({"files": files})

    def test_reject_noop_and_oversized(self):
        for content in ["export const x = 1;", "x" * (factory.MAX_SIZE + 1), ""]:
            with self.assertRaises(ValueError):
                factory.validate({"files": [{**self.item, "content": content}]})

    def test_symlink(self):
        (self.root / "src/utils/alias.ts").symlink_to(self.root / self.path)
        with self.assertRaises(ValueError):
            factory.path_for("src/utils/alias.ts")


if __name__ == "__main__":
    unittest.main()
