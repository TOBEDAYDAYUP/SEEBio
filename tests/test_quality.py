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
