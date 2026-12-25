import unittest
from market_lab.fx_exercise import answer
from market_lab.kdb_report import build

DATES = ["2026-01-01", "2026-01-02", "2026-01-05", "2026-01-06"]
COLUMNS = {"usd": [1.4, 1.5, 1.3, 1.35], "eur": [1.6, 1.5, 1.4, 1.45], "gbp": [1.8, 1.9, 1.85, 1.8]}


def q_result(**changes):
    result = {"rows": 4, "start": "2026-01-01", "end": "2026-01-06", "version": 5}
    for name in ("maxDrop", "annualVol"):
        result[name] = {c: answer(DATES, prices)[name] for c, prices in COLUMNS.items()}
    return {**result, **changes}


class KdbReportTests(unittest.TestCase):
    def test_matching_results_are_kept(self):
        report = build(q_result(), DATES, COLUMNS, "2026-01-06")
        self.assertEqual((report["version"], report["rows"]), ("5.0", 4))
        self.assertEqual(report["q"]["maxDrop"], report["python"]["maxDrop"])

    def test_disagreement_is_never_saved(self):
        wrong = q_result()
        wrong["maxDrop"]["eur"] += 0.001
        for bad in (wrong, q_result(rows=3), q_result(end="2026-01-05")):
            with self.assertRaises(SystemExit):
                build(bad, DATES, COLUMNS, "2026-01-06")


if __name__ == "__main__":
    unittest.main()
