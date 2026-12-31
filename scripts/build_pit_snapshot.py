"""Build and incrementally maintain the additive Point-in-Time (PIT) SQLite foundation.

Reads ONLY real data from database/{public,trials,market}.sqlite and
data/verified_asset_rights.json without modifying any legacy database.
Supports clean idempotent re-runs and explicit rollback via --rollback.
"""
from __future__ import annotations

import argparse
from datetime import date, datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
MIGRATION_UP = ROOT / "scripts" / "migrations" / "001_pit_foundation.sql"
MIGRATION_DOWN = ROOT / "scripts" / "migrations" / "001_pit_foundation_down.sql"
PARSER_VERSION = "pit-builder-1.0"

SOURCE_REGISTRY_ROWS = [
    (
        "sec_edgar",
        "SEC EDGAR Company Facts & Filings",
        "financials_filings",
        "https://data.sec.gov/",
        "daily_incremental_quarterly_10q",
        1,
        "ALLOWED_PUBLIC_DOMAIN",
        "ALLOWED_WITH_ATTRIBUTION",
        1,
        "10 req/sec max with declared User-Agent per SEC policy",
        "Filing day (EDGAR acceptance) to 24h",
        "ACTIVE",
        "Public U.S. government filings (10-K, 10-Q, 8-K, 6-K, 20-F, S-3).",
    ),
    (
        "clinicaltrials_v2",
        "ClinicalTrials.gov API v2",
        "clinical_registry",
        "https://clinicaltrials.gov/api/v2/",
        "daily_check_via_version_endpoint",
        1,
        "ALLOWED_PUBLIC_DOMAIN",
        "ALLOWED_WITH_ATTRIBUTION",
        1,
        "Respect rate limits; poll /api/v2/version dataTimestamp before full scan",
        "Daily registry refresh",
        "ACTIVE",
        "Public registry records. Primary completion date != topline readout date.",
    ),
    (
        "openfda_drugs",
        "FDA Drugs@FDA / Orange Book / Purple Book",
        "regulatory",
        "https://api.fda.gov/drug/",
        "weekly_incremental",
        1,
        "ALLOWED_PUBLIC_DOMAIN",
        "ALLOWED_WITH_ATTRIBUTION",
        1,
        "240 req/min unauthenticated, higher with key",
        "Weekly / monthly FDA updates",
        "ACTIVE",
        "NDA/ANDA/BLA approvals, orphan exclusivity, patent/exclusivity snapshots.",
    ),
    (
        "yahoo_finance",
        "Yahoo Finance Unofficial Chart API",
        "market_data",
        "https://query1.finance.yahoo.com/v8/finance/chart/",
        "daily_post_close",
        1,
        "NO_COMMERCIAL_REDISTRIBUTION",
        "PROHIBITED",
        1,
        "Throttled politely; unofficial endpoint subject to breakage",
        "End of trading day (post 17:00 ET)",
        "ACTIVE_INTERNAL_ONLY",
        "Personal/research prototype only. Paid licensed vendor required before commercial redistribution.",
    ),
    (
        "alpaca_iex",
        "Alpaca Market Data v2 (IEX Feed)",
        "market_data",
        "https://data.alpaca.markets/v2/stocks/snapshots",
        "real_time_on_demand_cached",
        1,
        "REQUIRES_COMMERCIAL_LICENSE_REVIEW",
        "NO_RAW_REDISTRIBUTION",
        1,
        "IEX-only free tier; single-exchange liquidity, not consolidated SIP",
        "Near real-time IEX snapshots (short TTL server cache)",
        "ACTIVE_REALTIME_IEX",
        "Live quotes on production Vercel only; verify commercial vendor agreement before scaling.",
    ),
    (
        "pubmed_europepmc",
        "PubMed / Europe PMC / Crossref",
        "literature",
        "https://www.ebi.ac.uk/europepmc/webservices/rest/",
        "planned_daily_incremental",
        1,
        "ALLOWED_METADATA_WITH_ATTRIBUTION",
        "METADATA_ONLY_RESPECT_EMBARGO",
        1,
        "Check API terms and journal copyright/embargo restrictions",
        "Publication / indexing delay",
        "PLANNED_ADAPTER",
        "Not yet ingested into production databases.",
    ),
    (
        "options_iv_feed",
        "Options Chain & Implied Volatility Feed (OPRA)",
        "derivatives",
        "https://www.opraplan.com/",
        "unavailable",
        0,
        "PAID_LICENSE_REQUIRED",
        "PROHIBITED_WITHOUT_LICENSE",
        1,
        "Requires paid OPRA/options data contract",
        "Real-time / delayed",
        "DISABLED_LICENSE_REQUIRED",
        "No synthetic IV data generated. Returns unavailable until licensed.",
    ),
    (
        "consensus_estimates",
        "Wall Street Consensus Analyst Estimates",
        "financial_estimates",
        "https://example.invalid/requires-paid-license",
        "unavailable",
        0,
        "PAID_LICENSE_REQUIRED",
        "PROHIBITED_WITHOUT_LICENSE",
        1,
        "Requires licensed vendor (e.g., FactSet, Capital IQ, Visible Alpha)",
        "Daily / event-driven",
        "DISABLED_LICENSE_REQUIRED",
        "Not connected; placeholder URL intentionally invalid to prevent fake requests.",
    ),
    (
        "pdufa_commercial_calendar",
        "Commercial Proprietary PDUFA Calendar",
        "regulatory_calendar",
        "https://example.invalid/requires-paid-license",
        "unavailable",
        0,
        "PAID_LICENSE_REQUIRED",
        "PROHIBITED_WITHOUT_LICENSE",
        1,
        "Official SEC/FDA disclosures only until licensed calendar is procured",
        "Event-driven",
        "DISABLED_LICENSE_REQUIRED",
        "Only verified SEC/FDA disclosures populate regulatory_decision catalysts.",
    ),
]

FINANCIAL_FIELDS = [
    ("cash_usd", "USD", "sec_cash_balance"),
    ("short_term_inv_usd", "USD", "sec_short_term_investments"),
    ("restricted_cash_usd", "USD", "sec_restricted_cash"),
    ("total_debt_usd", "USD", "sec_total_debt"),
    ("ocf_q_usd", "USD", "sec_standalone_quarterly_ocf"),
    ("shares_outstanding", "shares", "sec_share_count"),
    ("revenue_usd", "USD", "sec_annual_revenue"),
    ("rd_usd", "USD", "sec_annual_rd"),
]


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").strip().lower()).strip("-")
    return s[:96] or "unknown"


def sha256_short(*parts: object, length: int = 24) -> str:
    h = hashlib.sha256()
    for p in parts:
        h.update(str("" if p is None else p).encode("utf-8"))
        h.update(b"\x1f")
    return h.hexdigest()[:length]


def parse_iso_date(raw: str | None) -> date | None:
    if not raw:
        return None
    s = str(raw).strip()[:10]
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", s):
        return None
    try:
        return date.fromisoformat(s)
    except ValueError:
        return None


def apply_migration(db: sqlite3.Connection, now_iso: str) -> None:
    db.executescript(MIGRATION_UP.read_text(encoding="utf-8"))
    db.execute(
        "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (?, ?)",
        ("001_pit_foundation", now_iso),
    )
    mig2 = ROOT / "scripts" / "migrations" / "002_r2_expansion.sql"
    if mig2.exists():
        db.executescript(mig2.read_text(encoding="utf-8"))
        db.execute(
            "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (?, ?)",
            ("002_r2_expansion", now_iso),
        )
    pf_cols = {r[1] for r in db.execute("PRAGMA table_info(pit_facts)")}
    if "history_mode" not in pf_cols:
        db.execute("ALTER TABLE pit_facts ADD COLUMN history_mode TEXT NOT NULL DEFAULT 'LIVE_CAPTURED'")
    if "retrieved_at" not in pf_cols:
        db.execute("ALTER TABLE pit_facts ADD COLUMN retrieved_at TEXT")


def rollback_migration(db: sqlite3.Connection) -> None:
    db.executescript(MIGRATION_DOWN.read_text(encoding="utf-8"))


def compute_trial_diff(
    prev: dict[str, object],
    curr: dict[str, object],
    detected_at: str,
) -> list[dict[str, object]]:
    """Compute structured, non-causal diff records between two clinical trial snapshots."""
    nct = str(curr.get("nct_id") or prev.get("nct_id") or "")
    ticker = str(curr.get("ticker") or prev.get("ticker") or "") or None
    prev_hash = str(prev.get("version_hash") or "")
    curr_hash = str(curr.get("version_hash") or "")
    if not nct or prev_hash == curr_hash:
        return []

    diffs: list[dict[str, object]] = []

    def add(
        field: str,
        old_val: object,
        new_val: object,
        severity: str,
        relevance: str,
        shift_days: int | None = None,
        uncertainty: str = (
            "Registry updates establish factual record changes only; delays, enrollment "
            "changes, or site updates do not by themselves prove efficacy failure or success."
        ),
    ) -> None:
        old_s = None if old_val is None else str(old_val)
        new_s = None if new_val is None else str(new_val)
        if old_s == new_s:
            return
        diff_id = "diff:" + sha256_short(nct, prev_hash, curr_hash, field, old_s, new_s)
        diffs.append(
            {
                "diff_id": diff_id,
                "nct_id": nct,
                "ticker": ticker,
                "from_version_hash": prev_hash,
                "to_version_hash": curr_hash,
                "field_name": field,
                "previous_value": old_s,
                "current_value": new_s,
                "date_shift_days": shift_days,
                "severity": severity,
                "observed_fact": f"{field} changed from {old_s!r} to {new_s!r}.",
                "financial_relevance": relevance,
                "uncertainty_note": uncertainty,
                "detected_at": detected_at,
            }
        )

    old_st = str(prev.get("status") or "").upper()
    new_st = str(curr.get("status") or "").upper()
    if old_st != new_st:
        if new_st in ("SUSPENDED", "TERMINATED", "WITHDRAWN"):
            sev = "Critical"
            rel = "Potential program halt or termination; review cash burn allocation and catalyst timeline."
        elif new_st == "COMPLETED" and old_st in ("RECRUITING", "ACTIVE_NOT_RECRUITING", "ENROLLING_BY_INVITATION"):
            sev = "Material"
            rel = "Trial transitioned to completed; monitor company IR/SEC filings for topline readout (completion != positive result)."
        else:
            sev = "Moderate"
            rel = "Recruitment or operational status changed; check enrollment pace and sponsor disclosures."
        add("status", old_st or None, new_st or None, sev, rel)

    old_pcd = parse_iso_date(str(prev.get("primary_completion_date") or ""))
    new_pcd = parse_iso_date(str(curr.get("primary_completion_date") or ""))
    if prev.get("primary_completion_date") != curr.get("primary_completion_date"):
        shift = (new_pcd - old_pcd).days if (old_pcd and new_pcd) else None
        abs_shift = abs(shift) if shift is not None else 0
        if abs_shift >= 180:
            sev = "Material"
            rel = f"Primary completion shifted by {shift:+d}d; evaluate cash runway headroom and R&D cost impact."
        elif abs_shift >= 60:
            sev = "Moderate"
            rel = f"Primary completion shifted by {shift:+d}d; may move expected topline readout window."
        elif abs_shift >= 1:
            sev = "Minor"
            rel = f"Minor completion date adjustment ({shift:+d}d)."
        else:
            sev = "Requires Review"
            rel = "Completion date format or precision changed."
        add(
            "primary_completion_date",
            prev.get("primary_completion_date"),
            curr.get("primary_completion_date"),
            sev,
            rel,
            shift_days=shift,
        )

    old_enr = prev.get("enrollment")
    new_enr = curr.get("enrollment")
    if old_enr != new_enr:
        pct = None
        if isinstance(old_enr, (int, float)) and isinstance(new_enr, (int, float)) and old_enr > 0:
            pct = (new_enr - old_enr) / old_enr * 100.0
        if pct is not None and abs(pct) >= 25.0:
            sev = "Moderate"
            rel = f"Target enrollment changed by {pct:+.1f}%; may alter trial cost, duration, or statistical power."
        else:
            sev = "Minor"
            rel = "Minor enrollment count update."
        add("enrollment", old_enr, new_enr, sev, rel)

    if prev.get("phase") != curr.get("phase"):
        add("phase", prev.get("phase"), curr.get("phase"), "Material", "Clinical phase classification changed; affects PoS base rate.")
    if prev.get("sponsor") != curr.get("sponsor"):
        add("sponsor", prev.get("sponsor"), curr.get("sponsor"), "Material", "Trial sponsor changed; verify economic rights transfer or licensing amendment.")
    if prev.get("collaborators_json") != curr.get("collaborators_json"):
        add("collaborators_json", prev.get("collaborators_json"), curr.get("collaborators_json"), "Moderate", "Collaborator list changed; review potential co-development or partnering impact.")

    return diffs


def build_snapshot(
    pit_path: Path,
    public_path: Path,
    trials_path: Path,
    market_path: Path,
    rights_path: Path,
    now_iso: str | None = None,
) -> dict[str, int]:
    now_iso = now_iso or datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    pit_path.parent.mkdir(parents=True, exist_ok=True)
    pit = sqlite3.connect(str(pit_path))
    pit.execute("PRAGMA foreign_keys = ON")
    pit.execute("PRAGMA journal_mode = WAL")
    apply_migration(pit, now_iso)

    pub = sqlite3.connect(f"file:{public_path.resolve()}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    tr = sqlite3.connect(f"file:{trials_path.resolve()}?mode=ro", uri=True)
    tr.row_factory = sqlite3.Row
    mkt = sqlite3.connect(f"file:{market_path.resolve()}?mode=ro", uri=True)
    mkt.row_factory = sqlite3.Row

    as_of_row = pub.execute("SELECT max(as_of) FROM metadata").fetchone()
    as_of = str(as_of_row[0]) if as_of_row and as_of_row[0] else now_iso[:10]
    as_of_date = parse_iso_date(as_of) or date.today()

    counts = {
        "sources": 0,
        "entities_added": 0,
        "aliases_added": 0,
        "relationships_added": 0,
        "pit_facts_added": 0,
        "trial_versions_added": 0,
        "trial_diffs_added": 0,
        "quarantine_added": 0,
    }

    with pit:
        # 1. Source Registry
        for row in SOURCE_REGISTRY_ROWS:
            pit.execute(
                """
                INSERT OR REPLACE INTO source_registry(
                  source_id, name, category, base_url, refresh_cadence, free_access,
                  commercial_use_allowed, redistribution_rights, attribution_required,
                  rate_limit_note, latency_note, adapter_status, last_checked_at, notes
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (*row[:12], now_iso, row[12]),
            )
            counts["sources"] += 1

        # 2. Canonical Issuers (companies)
        fin_by_ticker = {
            str(r["ticker"]).upper(): r
            for r in pub.execute("SELECT * FROM company_financials")
        }
        companies = list(pub.execute("SELECT ticker, name, exchange, source FROM companies ORDER BY ticker"))
        known_tickers = set()
        for c in companies:
            ticker = str(c["ticker"]).upper()
            known_tickers.add(ticker)
            fin = fin_by_ticker.get(ticker)
            cik = int(fin["cik"]) if fin and fin["cik"] is not None else None
            ent_id = f"ent:issuer:{ticker}"
            cur = pit.execute(
                """
                INSERT OR IGNORE INTO canonical_entities(
                  entity_id, entity_type, canonical_name, ticker, cik, exchange, status, created_at, updated_at
                ) VALUES (?, 'issuer', ?, ?, ?, ?, 'active', ?, ?)
                """,
                (ent_id, c["name"], ticker, cik, c["exchange"], now_iso, now_iso),
            )
            counts["entities_added"] += cur.rowcount

            alias_id = "alias:" + sha256_short(ent_id, "ticker", ticker)
            cur = pit.execute(
                """
                INSERT OR IGNORE INTO entity_aliases(
                  alias_id, entity_id, alias_type, alias_value, effective_from, effective_to,
                  source_url, confidence, verification_status
                ) VALUES (?, ?, 'ticker', ?, NULL, NULL, ?, 1.0, 'VERIFIED')
                """,
                (alias_id, ent_id, ticker, c["source"]),
            )
            counts["aliases_added"] += cur.rowcount

        # 3. Canonical Drugs & FDA Applicant Relationships (NEVER asserting 100% economic ownership!)
        seen_drug_ids: set[str] = set()
        for p in pub.execute("SELECT ticker, name, applicant, application, appl_type, ingredient, regulatory_pathway, approval_date FROM products"):
            ticker = str(p["ticker"]).upper()
            drug_slug = slugify(p["name"] or p["ingredient"] or p["application"])
            drug_id = f"ent:drug:{drug_slug}"
            if drug_id not in seen_drug_ids:
                seen_drug_ids.add(drug_id)
                cur = pit.execute(
                    """
                    INSERT OR IGNORE INTO canonical_entities(
                      entity_id, entity_type, canonical_name, ticker, cik, exchange, status, created_at, updated_at
                    ) VALUES (?, 'drug', ?, NULL, NULL, NULL, 'active', ?, ?)
                    """,
                    (drug_id, str(p["name"]).strip(), now_iso, now_iso),
                )
                counts["entities_added"] += cur.rowcount

            if p["ingredient"]:
                ing_alias_id = "alias:" + sha256_short(drug_id, "ingredient", p["ingredient"])
                cur = pit.execute(
                    """
                    INSERT OR IGNORE INTO entity_aliases(
                      alias_id, entity_id, alias_type, alias_value, effective_from, effective_to,
                      source_url, confidence, verification_status
                    ) VALUES (?, ?, 'active_ingredient', ?, ?, NULL, ?, 0.95, 'REPORTED')
                    """,
                    (
                        ing_alias_id,
                        drug_id,
                        str(p["ingredient"]).strip(),
                        p["approval_date"],
                        "https://api.fda.gov/drug/",
                    ),
                )
                counts["aliases_added"] += cur.rowcount

            rel_id = "rel:" + sha256_short(f"ent:issuer:{ticker}", drug_id, "fda_applicant", p["application"])
            cur = pit.execute(
                """
                INSERT OR IGNORE INTO entity_relationships(
                  rel_id, source_entity_id, target_entity_id, relationship_type,
                  economic_share, cost_share, territory, evidence_text, source_url,
                  accession_number, effective_date, confidence, review_status, last_verified_at
                ) VALUES (?, ?, ?, 'fda_applicant', NULL, NULL, 'US', ?, ?, ?, ?, 0.9, 'VERIFIED_ASSET_ASSOCIATION', ?)
                """,
                (
                    rel_id,
                    f"ent:issuer:{ticker}",
                    drug_id,
                    f"FDA {p['regulatory_pathway'] or p['appl_type'] or 'application'} {p['application']} applicant ({p['applicant']}). Economic rights NOT inferred from applicant status.",
                    f"https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo={re.sub(r'[^0-9]', '', str(p['application'] or ''))}",
                    str(p["application"] or "") or None,
                    p["approval_date"],
                    now_iso,
                ),
            )
            counts["relationships_added"] += cur.rowcount

        # 4. Verified Economic Rights Registry (exact SEC filing evidence only)
        if rights_path.exists():
            registry = json.loads(rights_path.read_text(encoding="utf-8"))
            for item in registry.get("rights", []):
                if item.get("evidenceStatus") != "verified":
                    continue
                if item.get("rightsEvidenceTier") != "verified_economic_rights":
                    continue
                ticker = str(item.get("ticker", "")).upper()
                asset_name = str(item.get("canonicalAsset", "")).strip()
                if not ticker or not asset_name:
                    continue
                drug_id = f"ent:drug:{slugify(asset_name)}"
                cur = pit.execute(
                    """
                    INSERT OR IGNORE INTO canonical_entities(
                      entity_id, entity_type, canonical_name, ticker, cik, exchange, status, created_at, updated_at
                    ) VALUES (?, 'drug', ?, NULL, NULL, NULL, 'active', ?, ?)
                    """,
                    (drug_id, asset_name, now_iso, now_iso),
                )
                counts["entities_added"] += cur.rowcount
                for alias in item.get("aliases", []) or []:
                    aid = "alias:" + sha256_short(drug_id, "dev_code", alias)
                    cur = pit.execute(
                        """
                        INSERT OR IGNORE INTO entity_aliases(
                          alias_id, entity_id, alias_type, alias_value, effective_from, effective_to,
                          source_url, confidence, verification_status
                        ) VALUES (?, ?, 'alias', ?, ?, NULL, ?, 1.0, 'VERIFIED')
                        """,
                        (aid, drug_id, str(alias), item.get("disclosureDate"), item.get("sourceUrl")),
                    )
                    counts["aliases_added"] += cur.rowcount

                rel_id = "rel:" + sha256_short(
                    f"ent:issuer:{ticker}", drug_id, "verified_economic_rights", item.get("accessionNumber"), item.get("territory")
                )
                cur = pit.execute(
                    """
                    INSERT OR IGNORE INTO entity_relationships(
                      rel_id, source_entity_id, target_entity_id, relationship_type,
                      economic_share, cost_share, territory, evidence_text, source_url,
                      accession_number, effective_date, confidence, review_status, last_verified_at
                    ) VALUES (?, ?, ?, 'verified_economic_rights', ?, ?, ?, ?, ?, ?, ?, 1.0, 'VERIFIED', ?)
                    """,
                    (
                        rel_id,
                        f"ent:issuer:{ticker}",
                        drug_id,
                        item.get("economicShare"),
                        item.get("costShare"),
                        item.get("territory"),
                        item.get("relevantSection") or item.get("rationale"),
                        item.get("sourceUrl"),
                        item.get("accessionNumber"),
                        item.get("disclosureDate"),
                        now_iso,
                    ),
                )
                counts["relationships_added"] += cur.rowcount

        # 5. Clinical Trials -> Canonical Entities + Versions + Diffs
        for t in tr.execute("SELECT * FROM trials"):
            nct = str(t["nct"]).upper()
            ticker = str(t["ticker"]).upper() if t["ticker"] else None
            trial_id = f"ent:trial:{nct}"
            cur = pit.execute(
                """
                INSERT OR IGNORE INTO canonical_entities(
                  entity_id, entity_type, canonical_name, ticker, cik, exchange, status, created_at, updated_at
                ) VALUES (?, 'trial', ?, ?, NULL, NULL, ?, ?, ?)
                """,
                (trial_id, str(t["title"] or nct)[:240], ticker, str(t["status"] or "unknown").lower(), now_iso, now_iso),
            )
            counts["entities_added"] += cur.rowcount

            if ticker and ticker in known_tickers:
                rel_id = "rel:" + sha256_short(f"ent:issuer:{ticker}", trial_id, "trial_sponsor")
                cur = pit.execute(
                    """
                    INSERT OR IGNORE INTO entity_relationships(
                      rel_id, source_entity_id, target_entity_id, relationship_type,
                      economic_share, cost_share, territory, evidence_text, source_url,
                      accession_number, effective_date, confidence, review_status, last_verified_at
                    ) VALUES (?, ?, ?, 'trial_sponsor', NULL, NULL, NULL, ?, ?, NULL, ?, 0.9, 'INFERRED_SPONSOR_ASSOCIATION', ?)
                    """,
                    (
                        rel_id,
                        f"ent:issuer:{ticker}",
                        trial_id,
                        f"CT.gov lead sponsor: {t['sponsor']}. Sponsor status alone does NOT prove economic ownership.",
                        f"https://clinicaltrials.gov/study/{nct}",
                        t["updated"],
                        now_iso,
                    ),
                )
                counts["relationships_added"] += cur.rowcount

            compact_payload = {
                "nct_id": nct,
                "ticker": ticker,
                "status": t["status"],
                "phase": t["phase"],
                "primary_completion_date": t["completion"],
                "completion_certainty": t["certainty"],
                "sponsor": t["sponsor"],
                "collaborators_json": t["collaborators_json"],
                "conditions_json": t["conditions"],
                "interventions_json": t["interventions"],
                "source_updated_at": t["updated"],
            }
            vhash = sha256_short(*[compact_payload[k] for k in sorted(compact_payload)], length=20)
            compact_payload["version_hash"] = vhash
            prev_row = pit.execute(
                """
                SELECT version_hash, status, phase, enrollment, primary_completion_date,
                       sponsor, collaborators_json, ticker, nct_id
                FROM trial_versions WHERE nct_id = ? ORDER BY captured_at DESC, rowid DESC LIMIT 1
                """,
                (nct,),
            ).fetchone()
            cur = pit.execute(
                """
                INSERT OR IGNORE INTO trial_versions(
                  version_id, nct_id, ticker, version_hash, captured_at, source_updated_at,
                  status, phase, enrollment, primary_completion_date, completion_certainty,
                  sponsor, collaborators_json, conditions_json, interventions_json, raw_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f"tv:{nct}:{vhash}",
                    nct,
                    ticker,
                    vhash,
                    now_iso,
                    t["updated"],
                    t["status"],
                    t["phase"],
                    t["completion"],
                    t["certainty"],
                    t["sponsor"],
                    t["collaborators_json"],
                    t["conditions"],
                    t["interventions"],
                    json.dumps(compact_payload, sort_keys=True),
                ),
            )
            if cur.rowcount > 0:
                counts["trial_versions_added"] += cur.rowcount
                if prev_row is not None:
                    prev_dict = {
                        "nct_id": prev_row[8],
                        "ticker": prev_row[7],
                        "version_hash": prev_row[0],
                        "status": prev_row[1],
                        "phase": prev_row[2],
                        "enrollment": prev_row[3],
                        "primary_completion_date": prev_row[4],
                        "sponsor": prev_row[5],
                        "collaborators_json": prev_row[6],
                    }
                    for diff in compute_trial_diff(prev_dict, compact_payload, now_iso):
                        dcur = pit.execute(
                            """
                            INSERT OR IGNORE INTO trial_diffs(
                              diff_id, nct_id, ticker, from_version_hash, to_version_hash,
                              field_name, previous_value, current_value, date_shift_days,
                              severity, observed_fact, financial_relevance, uncertainty_note, detected_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                diff["diff_id"], diff["nct_id"], diff["ticker"],
                                diff["from_version_hash"], diff["to_version_hash"],
                                diff["field_name"], diff["previous_value"], diff["current_value"],
                                diff["date_shift_days"], diff["severity"], diff["observed_fact"],
                                diff["financial_relevance"], diff["uncertainty_note"], diff["detected_at"],
                            ),
                        )
                        counts["trial_diffs_added"] += dcur.rowcount

        # 6. Bitemporal PIT Facts for SEC Company Financials
        for ticker, fin in fin_by_ticker.items():
            ent_id = f"ent:issuer:{ticker}"
            discovered_at = str(fin["sec_enriched_at"] or fin["fetched_at"] or now_iso)
            for field_name, unit, method_tag in FINANCIAL_FIELDS:
                val = fin[field_name]
                if field_name == "cash_usd":
                    eff = str(fin["cash_date"] or fin["period"] or as_of)
                    pub_at = fin["cash_filed_date"]
                    doc_id = fin["cash_filing_accn"]
                    stale = (parse_iso_date(fin["cash_date"]) is not None and (as_of_date - parse_iso_date(fin["cash_date"])).days > 180)
                    ver_st = "UNKNOWN" if val is None else ("STALE" if stale else "VERIFIED")
                elif field_name == "short_term_inv_usd":
                    eff = str(fin["short_term_inv_date"] or fin["cash_date"] or fin["period"] or as_of)
                    pub_at = fin["cash_filed_date"]
                    doc_id = fin["cash_filing_accn"]
                    ver_st = "UNKNOWN" if val is None else "REPORTED"
                elif field_name == "restricted_cash_usd":
                    eff = str(fin["restricted_cash_date"] or fin["cash_date"] or fin["period"] or as_of)
                    pub_at = fin["cash_filed_date"]
                    doc_id = fin["cash_filing_accn"]
                    method_tag = str(fin["restricted_cash_method"] or method_tag)
                    ver_st = "UNKNOWN" if val is None else ("DERIVED" if "implied" in method_tag else "REPORTED")
                elif field_name == "total_debt_usd":
                    eff = str(fin["debt_date"] or fin["period"] or as_of)
                    pub_at = fin["debt_date"]
                    doc_id = fin["debt_filing_accn"]
                    method_tag = str(fin["debt_method"] or method_tag)
                    if fin["debt_is_stale"]:
                        ver_st = "STALE"
                    elif fin["debt_completeness"] == "complete" and val is not None:
                        ver_st = "VERIFIED"
                    elif str(fin["debt_completeness"] or "").startswith("partial_"):
                        ver_st = "UNKNOWN"
                    else:
                        ver_st = "UNKNOWN"
                elif field_name == "ocf_q_usd":
                    eff = str(fin["ocf_q_period"] or fin["period"] or as_of)
                    pub_at = fin["cash_filed_date"]
                    doc_id = fin["cash_filing_accn"]
                    method_tag = str(fin["ocf_method"] or method_tag)
                    if fin["ocf_is_stale"]:
                        ver_st = "STALE"
                    elif val is None:
                        ver_st = "UNKNOWN"
                    elif "ytd_diff" in method_tag:
                        ver_st = "DERIVED"
                    elif "proxy" in method_tag:
                        ver_st = "ESTIMATED"
                    else:
                        ver_st = "REPORTED"
                elif field_name == "shares_outstanding":
                    eff = str(fin["shares_date"] or fin["period"] or as_of)
                    pub_at = fin["cash_filed_date"]
                    doc_id = fin["cash_filing_accn"]
                    method_tag = str(fin["shares_kind"] or method_tag)
                    ver_st = "UNKNOWN" if val is None else "REPORTED"
                else:
                    eff = str(fin["period"] or as_of)
                    pub_at = None
                    doc_id = None
                    ver_st = "UNKNOWN" if val is None else "REPORTED"

                val_str = None if val is None else str(val)
                chash = sha256_short(ent_id, field_name, eff, doc_id, val_str, ver_st, method_tag, length=32)
                cur = pit.execute(
                    """
                    INSERT OR IGNORE INTO pit_facts(
                      fact_id, entity_id, field_name, original_value, normalized_value, previous_value,
                      unit, currency, source_id, source_url, source_document_id, source_published_at,
                      effective_at, discovered_at, ingested_at, valid_from, valid_to, superseded_at,
                      confidence, extraction_method, parser_version, model_version, verification_status,
                      content_hash
                    ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 'sec_edgar', ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, NULL, ?, ?)
                    """,
                    (
                        f"fact:{chash[:20]}",
                        ent_id,
                        field_name,
                        val_str,
                        val_str,
                        unit,
                        fin["currency"] or "USD",
                        fin["source"],
                        doc_id,
                        pub_at,
                        eff,
                        discovered_at,
                        now_iso,
                        eff,
                        0.95 if ver_st == "VERIFIED" else (0.8 if ver_st in ("REPORTED", "DERIVED") else 0.3),
                        method_tag,
                        PARSER_VERSION,
                        ver_st,
                        chash,
                    ),
                )
                counts["pit_facts_added"] += cur.rowcount

        # 7. Data Quality Quarantine Rules (reconcile against current run so fixed rules become 'resolved')
        active_qids: set[str] = set()

        def quarantine(ticker: str, rule: str, sev: str, field: str, obs: object, explanation: str) -> None:
            qid = "q:" + sha256_short(ticker, rule, field, obs)
            active_qids.add(qid)
            cur = pit.execute(
                """
                INSERT INTO data_quality_quarantine(
                  quarantine_id, entity_id, ticker, rule_code, severity, field_name,
                  observed_value, explanation, detected_at, resolved_at, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'open')
                ON CONFLICT(quarantine_id) DO UPDATE SET
                  status = 'open',
                  resolved_at = NULL
                WHERE data_quality_quarantine.status != 'open'
                """,
                (qid, f"ent:issuer:{ticker}", ticker, rule, sev, field, None if obs is None else str(obs), explanation, now_iso),
            )
            counts["quarantine_added"] += cur.rowcount

        for ticker, fin in fin_by_ticker.items():
            rev = fin["revenue_usd"]
            cash = fin["cash_usd"]
            ocf_q = fin["ocf_q_usd"]
            if cash is None and ((rev is not None and rev >= 1e9) or (ocf_q is not None and abs(ocf_q) >= 1e8)):
                quarantine(
                    ticker,
                    "MISSING_CASH_MAJOR_FILER",
                    "P1",
                    "cash_usd",
                    f"revenue={rev}, ocf_q={ocf_q}",
                    "Major filer has NULL cash_usd in SEC companyfacts extraction; requires XBRL tag review before runway or bridge calculation.",
                )
            if rev is not None and cash is not None and cash > 0 and rev >= 5e8 and (rev / cash) >= 250:
                quarantine(
                    ticker,
                    "REVENUE_CASH_SCALE_OUTLIER",
                    "P0",
                    "revenue_usd",
                    f"revenue={rev}, cash={cash}, ratio={rev/cash:.1f}x",
                    "Extreme revenue-to-cash scale ratio detected (>=250x); possible XBRL unit/filing error requiring manual SEC filing audit.",
                )
            cash_d = parse_iso_date(fin["cash_date"])
            if cash_d is not None and (as_of_date - cash_d).days > 180:
                quarantine(
                    ticker,
                    "STALE_CASH_GT_180D",
                    "P1",
                    "cash_date",
                    f"{fin['cash_date']} ({(as_of_date - cash_d).days}d)",
                    "Latest indexed SEC cash balance is older than 180 days; simulation paused unless explicitly overridden.",
                )
            if fin["debt_is_stale"] == 1:
                quarantine(
                    ticker,
                    "STALE_DEBT_GT_180D",
                    "P1",
                    "debt_date",
                    f"{fin['debt_date']} (total_debt={fin['total_debt_usd']})",
                    "SEC debt filing is older than 180 days; excluded from default valuation (never coerced to $0).",
                )
            if str(fin["debt_completeness"] or "").startswith("partial_"):
                quarantine(
                    ticker,
                    "PARTIAL_DEBT_INCOMPLETE",
                    "P2",
                    "debt_completeness",
                    f"{fin['debt_completeness']} ({fin['debt_date']})",
                    "Only partial debt components disclosed; excluded from default valuation until complete total is verified.",
                )
            if fin["cash_basis_uncertain"] == 1:
                quarantine(
                    ticker,
                    "UNCERTAIN_CASH_BASIS",
                    "P0",
                    "cash_basis",
                    fin["cash_basis_tag"],
                    "Unclear whether reported cash includes restricted cash; simulation and per-share bridge paused.",
                )

        # Market bar lagging check
        latest_mkt_row = mkt.execute("SELECT max(date) FROM daily").fetchone()
        latest_mkt = str(latest_mkt_row[0]) if latest_mkt_row and latest_mkt_row[0] else ""
        if latest_mkt:
            current_mkt = {str(r[0]).upper() for r in mkt.execute("SELECT ticker FROM daily WHERE date = ?", (latest_mkt,))}
            for ticker in sorted(known_tickers - current_mkt):
                last_row = mkt.execute("SELECT max(date) FROM daily WHERE ticker = ?", (ticker,)).fetchone()
                last_dt = str(last_row[0]) if last_row and last_row[0] else None
                quarantine(
                    ticker,
                    "MARKET_BAR_LAGGING",
                    "P2",
                    "daily.date",
                    f"last={last_dt}, market_latest={latest_mkt}",
                    "Ticker missing latest completed market bar (possible halt, delisting, or split adjustment delay).",
                )

        # Resolve previously open quarantine items whose rule no longer triggers
        if active_qids:
            open_rows = pit.execute("SELECT quarantine_id FROM data_quality_quarantine WHERE status = 'open'").fetchall()
            to_resolve = [(now_iso, r[0]) for r in open_rows if r[0] not in active_qids]
            if to_resolve:
                pit.executemany(
                    "UPDATE data_quality_quarantine SET status = 'resolved', resolved_at = ? WHERE quarantine_id = ?",
                    to_resolve,
                )
            counts["quarantine_resolved"] = len(to_resolve)
        else:
            counts["quarantine_resolved"] = 0

    pub.close()
    tr.close()
    mkt.close()
    pit.close()
    return counts


def main() -> int:
    parser = argparse.ArgumentParser(description="Build or roll back SEE BIO additive PIT SQLite database.")
    parser.add_argument("--db-path", default=str(ROOT / "database" / "pit.sqlite"))
    parser.add_argument("--public-db", default=str(ROOT / "database" / "public.sqlite"))
    parser.add_argument("--trials-db", default=str(ROOT / "database" / "trials.sqlite"))
    parser.add_argument("--market-db", default=str(ROOT / "database" / "market.sqlite"))
    parser.add_argument("--rights-json", default=str(ROOT / "data" / "verified_asset_rights.json"))
    parser.add_argument("--rollback", action="store_true")
    args = parser.parse_args()

    pit_path = Path(args.db_path)
    if args.rollback:
        if not pit_path.exists():
            print(json.dumps({"rolled_back": False, "reason": "db_missing"}))
            return 0
        db = sqlite3.connect(str(pit_path))
        rollback_migration(db)
        db.close()
        print(json.dumps({"rolled_back": True, "db_path": str(pit_path)}))
        return 0

    counts = build_snapshot(
        pit_path=pit_path,
        public_path=Path(args.public_db),
        trials_path=Path(args.trials_db),
        market_path=Path(args.market_db),
        rights_path=Path(args.rights_json),
    )
    print(json.dumps({"db_path": str(pit_path), "size_mb": round(pit_path.stat().st_size / 1e6, 2), **counts}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
