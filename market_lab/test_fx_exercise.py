import unittest
from market_lab.fx_exercise import align, answer


class FxExerciseTests(unittest.TestCase):
    def test_answer_finds_the_largest_drop_and_its_dates(self):
        a = answer(list("abcdef"), [100, 110, 99, 120, 90, 100])
        self.assertAlmostEqual(a["maxDrop"], 0.25)
        self.assertEqual((a["peak"], a["trough"]), ("d", "e"))
        self.assertAlmostEqual(a["loss"], 1250)
        self.assertAlmostEqual(a["change"], 0)

    def test_rising_prices_have_no_drop(self):
        self.assertEqual(answer(list("abc"), [1, 2, 3])["maxDrop"], 0)

    def test_align_drops_unshared_dates(self):
        days = [f"2026-01-{d:02d}" for d in range(1, 26)]
        dates, columns = align({"usd": dict.fromkeys(days, 1.4), "eur": dict.fromkeys(days[1:], 1.5)})
        self.assertEqual(dates, days[1:])
        self.assertEqual(len(columns["usd"]), 24)
        with self.assertRaises(ValueError):
            align({"usd": {"a": 1.0}})


if __name__ == "__main__":
    unittest.main()
