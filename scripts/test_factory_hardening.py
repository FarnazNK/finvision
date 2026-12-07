import tempfile
import os
import sys
from unittest.mock import patch
import subprocess
import unittest
from pathlib import Path
from factory_patch import apply_edits
from factory_acceptance import commands
from factory_evidence import report, verify
from factory_diagnostics import summarize
from factory_reviewers import require_diversity, require_family_diversity
from factory_reproducibility import verify_file, verify_model_manifest, require_hash_lock, pinned_image
from factory_approval import digest, approved_plan, base_fingerprint
from factory_sandbox import bounded_process, run as sandbox_run
from factory_runtime import model_config
from factory_acceptance import verify_test_paths
import json


class HardeningTests(unittest.TestCase):
    def test_exact_edits(self):
        self.assertEqual(apply_edits("a b", [{"old":"b","new":"c"}]), "a c")
        with self.assertRaises(ValueError):
            apply_edits("b b", [{"old":"b","new":"c"}])

    def test_acceptance(self):
        spec = {"acceptance":[{"id":"A","test":"src/utils/format.test.ts"}]}
        self.assertIn("A", commands(spec["acceptance"]))
        bundle = {"files":[]}
        ev = report(bundle, spec, {"A":True})
        verify(bundle, spec, ev)
        with self.assertRaises(ValueError):
            verify({"files":[1]}, spec, ev)
        with self.assertRaises(ValueError):
            commands([{"id":"A","test":"../../evil.py"}])

    def test_diagnostics(self):
        result = summarize("tests", "secret=abc AssertionError", 1)
        self.assertEqual(result["categories"], ["assertion"])
        self.assertNotIn("abc", str(result))

    def test_models(self):
        with self.assertRaises(ValueError):
            require_diversity(dict(developer="a"*64, security="a"*64, qa="b"*64))
        verify_model_manifest({"model":"a"*64}, {"models":[{"name":"model","digest":"a"*64}]})

    def test_approval(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(["git", "init", "-q", str(root)], check=True)
            (root/"factory-specs").mkdir()
            issue = {"title":"example","body":"synthetic"}
            spec = {"issue":1,"revision":"base","paths":["a"],"issue_digest":digest(issue),"plan":"edit","acceptance":[{"id":"A","description":"works"}]}
            (root/"factory-specs/1.json").write_text(json.dumps(spec))
            subprocess.run(["git", "add", "factory-specs/1.json"], cwd=root, check=True)
            self.assertEqual(approved_plan(root,1,"base",["a"],issue),spec)
            with self.assertRaises(ValueError):
                approved_plan(root,1,"changed",["a"],issue)


    def test_output_limit(self):
        result = bounded_process([sys.executable, "-c", "print('x' * 20000)"], timeout=5, output_limit=1024)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stderr, "OutputLimitExceeded")

    def test_sandbox_flags(self):
        with tempfile.TemporaryDirectory() as tmp, patch("factory_sandbox.bounded_process") as execute, patch("factory_sandbox.subprocess.run"):
            sandbox_run("sha256:" + "a" * 64, tmp, ["python", "-m", "pytest"])
            args = execute.call_args.args[0]
            for flag in ("--network=none", "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--user=1000:1000"):
                self.assertIn(flag, args)
            self.assertIn("python", args)
            (Path(tmp) / ".git").mkdir()
            with self.assertRaises(ValueError):
                sandbox_run("sha256:" + "a" * 64, tmp, ["python"])

    def test_hash_lock_and_image(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "requirements.lock"
            p.write_text("example==1.2.3 --hash=sha256:" + "a" * 64 + "\n")
            require_hash_lock(p)
            p.write_text("example>=1.2.3\n")
            with self.assertRaises(ValueError):
                require_hash_lock(p)
        self.assertEqual(pinned_image("python@sha256:" + "a" * 64), "python@sha256:" + "a" * 64)
        with self.assertRaises(ValueError):
            pinned_image("python:latest")

    def test_model_config_and_families(self):
        env = {"FACTORY_DEVELOPER_MODEL":"d:1", "FACTORY_SECURITY_MODEL":"s:1", "FACTORY_QA_MODEL":"q:1",
               "FACTORY_MODEL_MANIFEST":json.dumps({"d:1":"a"*64, "s:1":"b"*64, "q:1":"c"*64})}
        with patch.dict(os.environ, env, clear=True):
            models, _ = model_config()
        tags = {"models":[{"name":name,"details":{"family":family}} for name, family in zip(models.values(), ["one","two","three"])]}
        require_family_diversity(tags, models.values())
        tags["models"][1]["details"]["family"] = "one"
        with self.assertRaises(ValueError):
            require_family_diversity(tags, models.values())

    def test_base_fingerprint_and_trusted_tests(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(["git", "init", "-q", str(root)], check=True)
            def git(*args):
                subprocess.run(["git", "-c", "user.name=Test", "-c", "user.email=test@example.invalid", *args],
                               cwd=root, check=True, stdout=subprocess.DEVNULL)
            test = root / "src/utils/format.test.ts"
            test.parent.mkdir(parents=True)
            test.write_text("test('fixture', () => {});")
            git("add", ".")
            git("commit", "-m", "base")
            first = base_fingerprint(root)
            (root/"factory-specs").mkdir()
            (root/"factory-specs/1.json").write_text("{}")
            git("add", ".")
            git("commit", "-m", "spec")
            self.assertEqual(first, base_fingerprint(root))
            self.assertIn("A", verify_test_paths(root, [{"id":"A","test":"src/utils/format.test.ts"}]))
            test.write_text("changed")
            with self.assertRaises(subprocess.CalledProcessError):
                base_fingerprint(root)
            git("add", ".")
            git("commit", "-m", "changed source")
            self.assertNotEqual(first, base_fingerprint(root))
