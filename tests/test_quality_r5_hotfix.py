"""Regression tests for Round 5 urgent Research data refresh reliability hotfix."""
from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import quality


def _base() -> dict:
    today = date.today().isoformat()
    return dict(
        companies=670,
        products=5000,
        applicants=320,
        catalog=today,
        financials=670,
        revenue=650,
        trials=2052,
        sponsors=369,
        registry=today,
        latest=today,
        current=669,
        bars=332614,
        filings=12000,
        filed=today,
    )


def test_natural_sponsor_369_to_368_turnover_tolerated_with_warning():
    before = _base()
    after = dict(before, sponsors=368, trials=2049)
    warns = quality.check(before, after, job="trials")
    assert any("sponsors" in w for w in warns)


def test_catastrophic_sponsor_drop_still_blocked():
    before = _base()
    after = dict(before, sponsors=300)
    try:
        quality.check(before, after, job="trials")
        assert False, "Expected ValueError on catastrophic sponsor drop"
    except ValueError as exc:
        assert "sponsors" in str(exc)


def test_current_count_669_to_666_tolerated_when_latest_advances_above_99pct():
    today = date.today()
    before = _base()
    before["latest"] = (today - timedelta(days=1)).isoformat()
    after = dict(before, latest=today.isoformat(), current=666)
    warns = quality.check(before, after, job="prices")
    assert any("669 -> 666" in w for w in warns)


def test_current_count_below_99pct_always_blocked():
    today = date.today()
    before = _base()
    before["latest"] = (today - timedelta(days=1)).isoformat()
    after = dict(before, latest=today.isoformat(), current=660)  # 98.5% < 99%
    try:
        quality.check(before, after, job="prices")
        assert False, "Expected ValueError below 99% daily coverage"
    except ValueError as exc:
        assert "99%" in str(exc)


def test_non_prices_job_warns_on_stale_bars_while_prices_job_blocks():
    stale = (date.today() - timedelta(days=9)).isoformat()
    rec = _base()
    rec["latest"] = stale
    warns = quality.check(rec, rec, job="filings")
    assert any("stale" in w.lower() for w in warns)
    try:
        quality.check(rec, rec, job="prices")
        assert False, "Expected ValueError on stale bars for prices job"
    except ValueError as exc:
        assert "Stale" in str(exc)
