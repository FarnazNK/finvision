import tempfile
import subprocess
import unittest
from pathlib import Path
from factory_patch import apply_edits
from factory_acceptance import commands
from factory_evidence import report, verify
from factory_diagnostics import summarize
from factory_reviewers import require_diversity
from factory_reproducibility import verify_file, verify_model_manifest
from factory_approval import digest, approved_plan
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
