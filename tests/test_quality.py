from datetime import date, datetime, timedelta
import unittest
from scripts.quality import check
from scripts.daily import bars, NY


class QualityTest(unittest.TestCase):
    def test_regression(self):
        baseline = dict(companies=670, current=669, latest=date.today().isoformat(), products=3931)
        check(baseline, baseline)
        with self.assertRaises(ValueError):
            check(baseline, dict(baseline, products=1))

    def test_stale_or_incomplete(self):
        for age, current in ((7,670),(0,500)):
            record = dict(companies=670,current=current,latest=(date.today()-timedelta(days=age)).isoformat())
            with self.assertRaises(ValueError):
                check(record,record)

    def test_reject_partial_session_bad_bar_and_mismatch(self):
        now = datetime(2026,12,18,15,tzinfo=NY)
        quote = dict(open=[2],close=[3],high=[4],low=[1],volume=[100])
        result = dict(meta=dict(symbol="TEST",currency="USD"),timestamp=[now.timestamp()],
                      indicators=dict(quote=[quote]))
        payload = dict(chart=dict(result=[result]))
        self.assertEqual(bars("TEST",payload,now),[])
        with self.assertRaises(ValueError):
            bars("OTHER",payload,now)
        self.assertEqual(len(bars("TEST",payload,now.replace(hour=18))),1)
        quote["high"] = [1]
        self.assertEqual(bars("TEST",payload,now.replace(hour=18)),[])

    def test_new_session_allows_delist_above_99_percent(self):
        before = dict(
            companies=670,
            current=669,
            latest=(date.today() - timedelta(days=2)).isoformat(),
            bars=328625,
            products=3931,
        )
        after = dict(
            before,
            current=666,
            latest=date.today().isoformat(),
            bars=332600,
        )
        check(before, after)

    def test_new_session_still_rejects_under_99_percent(self):
        before = dict(
            companies=670,
            current=669,
            latest=(date.today() - timedelta(days=2)).isoformat(),
            bars=328625,
        )
        after = dict(
            before,
            current=662,
            latest=date.today().isoformat(),
            bars=332600,
        )
        with self.assertRaises(ValueError) as ctx:
            check(before, after)
        self.assertIn("Under 99%", str(ctx.exception))

    def test_same_session_still_rejects_current_regression(self):
        today = date.today().isoformat()
        before = dict(companies=670, current=669, latest=today, bars=328625)
        after = dict(before, current=666)
        with self.assertRaises(ValueError) as ctx:
            check(before, after)
        self.assertIn("Coverage regression: current", str(ctx.exception))

    def test_new_session_still_rejects_bars_regression(self):
        before = dict(
            companies=670,
            current=669,
            latest=(date.today() - timedelta(days=2)).isoformat(),
            bars=328625,
        )
        after = dict(
            before,
            current=666,
            latest=date.today().isoformat(),
            bars=328000,
        )
        with self.assertRaises(ValueError) as ctx:
            check(before, after)
        self.assertIn("Coverage regression: bars", str(ctx.exception))
