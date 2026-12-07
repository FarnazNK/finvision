import hashlib
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
import factory_checks
import factory_model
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

    def test_local_model_transport(self):
        response = {"done": True, "done_reason": "stop",
                    "message": {"content": '{"approved": true}'},
                    "prompt_eval_count": 10, "eval_count": 4}
        with patch.object(factory_model, "urlopen") as mock:
            mock.return_value.__enter__.return_value.read.return_value = json.dumps(response)
            content, usage = factory_model.chat("review", {"x": 1}, 100)
            request = mock.call_args.args[0]
            self.assertEqual(request.full_url, "http://127.0.0.1:11434/api/chat")
            self.assertEqual(json.loads(request.data)["model"], "qwen2.5-coder:3b")
            self.assertEqual(json.loads(content), {"approved": True})
            self.assertEqual(usage["input_tokens"], 10)

    def test_graph_review_repair_and_rejection(self):
        from factory_graph import run_graph
        calls = []
        context = {"sources": {self.path: "export const x = 1;"}}
        def fake(role, payload, budget):
            calls.append(role)
            if role == "architect":
                return {"plan": "edit", "acceptance": ["change x"]}
            if role in ("developer", "repair developer"):
                return {"files": [{"path": self.path, "edits": [{"old": "x = 1", "new": "x = 2"}]}]}
            return {"approved": False, "findings": ["reject"]}
        result = run_graph({"context": context, "repair_count": 0}, fake, factory.validate)
        self.assertFalse(result["approved"])
        self.assertEqual(result["repair_count"], 1)
        self.assertEqual(calls.count("repair developer"), 1)
        self.assertEqual(calls.count("privacy and security reviewer"), 2)
        self.assertEqual(calls.count("financial correctness and QA reviewer"), 2)

    def test_approved_plan_is_not_regenerated(self):
        from factory_graph import run_graph
        calls = []
        spec = {"plan":"approved", "acceptance":[{"id":"A","description":"x changes","test":"src/utils/format.test.ts"}]}
        def fake(role, payload, budget):
            calls.append(role)
            if role == "architect":
                self.fail("An approved plan must not be regenerated")
            if role == "developer":
                self.assertEqual(payload["plan"], spec)
                return {"files":[{"path":self.path,"edits":[{"old":"x = 1","new":"x = 2"}]}]}
            return {"approved":True,"findings":[],"criteria":[{"id":"A","assessment":"pass","rationale":"candidate matches approved intent"}]}
        result = run_graph({"context":{"sources":{self.path:"export const x = 1;"}},
                            "approved_plan":spec,"repair_count":0}, fake, factory.validate)
        self.assertTrue(result["approved"])
        self.assertNotIn("architect", calls)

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

    def test_backend_allowlist(self):
        target = self.root / "ai-service/app/rag.py"
        target.parent.mkdir(parents=True)
        target.write_text("pass")
        self.assertEqual(factory.path_for("ai-service/app/rag.py"), target)
        with self.assertRaises(ValueError):
            factory.path_for("ai-service/app/billing.py")

    def test_offline_end_to_end_repair(self):
        previous = Path.cwd()
        self.addCleanup(os.chdir, previous)
        os.chdir(self.root)
        Path("CLAUDE.md").write_text("Keep tests independent.")
        env = {"FACTORY_PATHS": json.dumps([self.path]), "ISSUE_NUMBER": "1",
               "GITHUB_REPOSITORY": "example/finvision", "GH_TOKEN": "offline"}
        issue = {"state": "open", "author_association": "OWNER",
                 "title": "Change fixture", "body": "Synthetic example"}
        def fake_model(role, payload, budget):
            if role == "architect":
                return {"plan": "Change fixture", "acceptance": ["x changes"]}
            if role == "developer":
                return {"files": [{"path": self.path, "edits": [{"old": "x = 1", "new": "x = 2"}]}]}
            if role == "test failure repair developer":
                self.assertIn("frontend tests", payload["failed_checks"])
                return {"files": [{"path": self.path, "edits": [{"old": "x = 1", "new": "x = 3"}]}]}
            return {"approved": True, "findings": []}
        with patch.dict(os.environ, env), patch.object(factory, "request_json", return_value=issue), patch.object(factory, "model_call", side_effect=fake_model):
            with patch.object(factory.sys, "argv", ["factory"]):
                factory.generate(strict=False)
            original = json.loads(Path("factory-bundle.json").read_text())
            self.assertEqual(original["files"][0]["content"], "export const x = 2;")
            Path("factory-checks.json").write_text(json.dumps({"passed": False, "failed_checks": ["frontend tests"]}))
            with patch.object(factory.sys, "argv", ["factory", "repair"]):
                factory.generate(strict=False)
            repaired = json.loads(Path("factory-bundle.json").read_text())
            factory.apply_bundle(repaired)
            self.assertEqual((self.root / self.path).read_text(), "export const x = 3;")

    def test_fixed_checks_report_failure(self):
        with patch.object(factory_checks.subprocess, "run", side_effect=[SimpleNamespace(returncode=1, stdout="", stderr="AssertionError")] + [SimpleNamespace(returncode=0)] * (len(factory_checks.CHECKS) - 1)):
            self.assertEqual(factory_checks.run_checks(), {"passed": False, "failed_checks": ["typecheck"], "diagnostics": [{"check": "typecheck", "exit_code": 1, "categories": ["assertion"], "codes": []}]})

    def test_symlink(self):
        (self.root / "src/utils/alias.ts").symlink_to(self.root / self.path)
        with self.assertRaises(ValueError):
            factory.path_for("src/utils/alias.ts")


if __name__ == "__main__":
    unittest.main()
