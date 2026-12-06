"""Real Git integration tests, using only temporary local repositories."""
import subprocess
import tempfile
import unittest
from pathlib import Path
from factory_worktree import candidate_worktree


class WorktreeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name) / "repo"
        self.root.mkdir()
        self.git("init", "-b", "main")
        (self.root / "example.txt").write_text("original")
        self.git("add", "example.txt")
        self.git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", "fixture")

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, text=True).strip()

    def test_isolation_and_cleanup(self):
        with candidate_worktree(self.root) as first:
            with candidate_worktree(self.root) as second:
                (first / "example.txt").write_text("changed")
                self.assertEqual((second / "example.txt").read_text(), "original")
                self.assertEqual((self.root / "example.txt").read_text(), "original")
                self.assertIn(str(first), self.git("worktree", "list"))
        self.assertFalse(first.exists())
        self.assertFalse(second.exists())
        self.assertEqual(self.git("status", "--porcelain"), "")
        self.assertEqual(len(self.git("worktree", "list").splitlines()), 1)

    def test_cleanup_on_failure(self):
        with self.assertRaisesRegex(RuntimeError, "test failure"):
            with candidate_worktree(self.root) as candidate:
                (candidate / "example.txt").write_text("changed")
                raise RuntimeError("test failure")
        self.assertFalse(candidate.exists())
        self.assertEqual(self.git("status", "--porcelain"), "")

    def test_branch_isolation(self):
        branch = "factory/issue-88-123-1"
        with candidate_worktree(self.root, branch) as candidate:
            self.assertEqual(subprocess.check_output(["git", "branch", "--show-current"], cwd=candidate, text=True).strip(), branch)
            self.assertEqual(self.git("branch", "--show-current"), "main")
        self.assertIn(branch, self.git("branch", "--list"))

    def test_invalid_branch(self):
        with self.assertRaises(ValueError):
            with candidate_worktree(self.root, "main"):
                self.fail("Must not create worktree")
