import unittest
from datetime import datetime, timezone, timedelta
from unittest.mock import patch, MagicMock
import json
from market_lab.trades import Trade, aggregate, synthetic
from market_lab.alpaca import fetch_trades


class MarketLabTests(unittest.TestCase):
    def test_known_ohlcv_vwap(self):
        t = datetime(2025, 1, 2, tzinfo=timezone.utc)
        rows = [Trade("SPY", t+timedelta(seconds=1), 12, 3), Trade("SPY", t, 10, 1)]
        bar = aggregate(rows)[0]
        self.assertEqual((bar["open"],bar["high"],bar["low"],bar["close"],bar["volume"],bar["vwap"]), (10,12,10,12,4,11.5))

    def test_synthetic_reproducible(self):
        self.assertEqual(synthetic(), synthetic())
        self.assertEqual(sum(b["trades"] for b in aggregate(synthetic())), 120)

    def test_invalid(self):
        with self.assertRaises(ValueError):
            synthetic("SPY;bad")
        with self.assertRaises(ValueError):
            Trade("SPY", datetime.now(timezone.utc), float("nan"), 1)
        with self.assertRaises(ValueError):
            synthetic(count=10001)

    @patch.dict("os.environ", {"APCA_API_KEY_ID":"fixture", "APCA_API_SECRET_KEY":"fixture"})
    @patch("market_lab.alpaca.build_opener")
    def test_feed_is_fixed_and_page_is_marked(self, opener):
        t = datetime(2025,1,2,tzinfo=timezone.utc)
        response = MagicMock()
        response.__enter__.return_value.read.return_value = json.dumps({"trades":{"SPY":[{"t":t.isoformat(),"p":12,"s":2}]},"next_page_token":"more"}).encode()
        opener.return_value.open.return_value = response
        rows, partial = fetch_trades("SPY",t,t+timedelta(minutes=1))
        self.assertEqual(len(rows),1)
        self.assertTrue(partial)
        request = opener.return_value.open.call_args.args[0]
        self.assertIn("feed=iex", request.full_url)
        self.assertTrue(request.full_url.startswith("https://data.alpaca.markets/v2/stocks/trades?"))
