import unittest
from pathlib import Path

from ops.release_review import missing, risk

FULL = "\n".join(["Risk: high", *(f"- {q}: a real answer here" for q in ("AI", "Privacy", "Security", "Architecture", "Undo", "Tested"))])


class ReleaseReviewTests(unittest.TestCase):
    def test_risk_comes_from_the_files(self):
        for files, level in ((["README.md", "src/a.test.tsx", "ai-service/tests/test_x.py"], "low"),
                             (["README.md", "src/pages/A.tsx"], "medium"), (["src/a.ts", "ai-service/app/privacy.py"], "high"),
                             ([".github/workflows/ci.yml"], "high"), (["package.json"], "high"), ([], "medium")):
            self.assertEqual(risk(files), level, files)

    def test_low_risk_needs_only_the_risk_line(self):
        self.assertEqual(missing("Risk: low", ["README.md"]), [])
        self.assertEqual(len(missing("", ["README.md"])), 1)
        self.assertEqual(len(missing(None, ["README.md"])), 1)

    def test_risk_cannot_be_understated(self):
        self.assertIn("make this 'high' risk", missing(FULL.replace("high", "low"), ["ai-service/app/privacy.py"])[0])

    def test_short_or_missing_answers_fail(self):
        self.assertEqual(missing(FULL, ["ai-service/app/privacy.py"]), [])
        self.assertEqual(len(missing(FULL.replace("- Undo: a real answer here", "- Undo: n/a"), ["src/a.ts"])), 1)
        self.assertEqual(len(missing("Risk: medium", ["src/a.ts"])), 5)

    def test_the_empty_template_does_not_pass_for_code(self):
        template = Path(".github/pull_request_template.md").read_text()
        self.assertEqual(missing(template, ["README.md"]), [])
        self.assertEqual(len(missing(template, ["src/a.ts"])), 6)


if __name__ == "__main__":
    unittest.main()
