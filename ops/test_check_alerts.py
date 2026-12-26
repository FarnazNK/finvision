import unittest
from unittest import mock

from ops import check_alerts as c

MET = [{"key": k, "name": k, "target": "t", "now": "n", "status": "met"} for k in ("success", "speed", "data_age")]


class AlertTests(unittest.TestCase):
    def test_healthy_site_is_quiet(self):
        self.assertEqual(c.problems(True, True, MET, "success"), {})
        self.assertEqual(c.problems(True, True, [{**MET[0], "status": "no_data"}], None), {})

    def test_each_problem_points_to_a_runbook_section(self):
        missed = [{**goal, "status": "missed"} for goal in MET]
        found = {**c.problems(False, False, None, "failure"), **c.problems(True, True, missed, None),
                 **c.problems(True, True, None, None)}
        self.assertEqual(len(found), 7)
        headings = {line[3:].strip().lower().replace(" ", "-") for line in open("docs/on-call.md") if line.startswith("## ")}
        self.assertLessEqual(set(found), headings)

    def test_one_issue_is_opened_updated_and_closed(self):
        one, two = {"slow": "x"}, {"slow": "x", "errors": "y"}
        issue = {"number": 1, "body": c.body(one)}
        self.assertEqual([c.plan(one, None), c.plan({"slow": "new number"}, issue), c.plan(two, issue), c.plan({}, issue), c.plan({}, None)],
                         ["open", "nothing", "update", "close", "nothing"])

    def test_finds_its_own_alert_only(self):
        def issue(number, login, title=c.TITLE):
            return {"number": number, "title": title, "user": {"login": login}, "body": ""}
        bot = "github-actions[bot]"
        listed = [issue(4, bot), issue(3, bot), issue(2, "stranger"), issue(1, bot, "Other")]
        self.assertEqual(c.current(listed)["number"], 3)
        self.assertIsNone(c.current(listed[2:]))

    def test_one_failed_try_is_not_an_outage(self):
        with mock.patch.object(c, "get", side_effect=[OSError(), b"ok"]):
            self.assertTrue(c.up("https://x", wait=0))
        with mock.patch.object(c, "get", side_effect=OSError()):
            self.assertFalse(c.up("https://x", wait=0))


if __name__ == "__main__":
    unittest.main()
