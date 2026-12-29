"""Pre-compute deep offline MCTS (4,096 tree rollouts + 1,000 CRN Monte Carlo paths) per company & stress scenario."""
import argparse
from concurrent.futures import ProcessPoolExecutor
import datetime
import json
import math
import os
from pathlib import Path
import random
import re
import sqlite3
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
PUB_DB = ROOT / "database" / "public.sqlite"
TRI_DB = ROOT / "database" / "trials.sqlite"
OUT_DB = ROOT / "database" / "mcts.sqlite"

ARCHETYPES = {
    "Oncology": dict(
        name="Oncology", eligiblePatients=165_000, treatedSharePct=14.0, annualPriceUsd=135_000.0,
        marginPct=36.0, decayAfterCliff=0.42,
        stagePos=(0.58, 0.31, 0.56, 0.88), stageCostUsd=(28e6, 75e6, 210e6, 25e6), stageDurationQ=(4, 6, 9, 4),
    ),
    "Immunology": dict(
        name="Immunology", eligiblePatients=420_000, treatedSharePct=11.0, annualPriceUsd=58_000.0,
        marginPct=38.0, decayAfterCliff=0.35,
        stagePos=(0.68, 0.38, 0.64, 0.90), stageCostUsd=(24e6, 62e6, 175e6, 24e6), stageDurationQ=(4, 6, 8, 4),
    ),
    "Rare / Orphan": dict(
        name="Rare / Orphan", eligiblePatients=18_000, treatedSharePct=28.0, annualPriceUsd=245_000.0,
        marginPct=42.0, decayAfterCliff=0.25,
        stagePos=(0.72, 0.44, 0.68, 0.91), stageCostUsd=(22e6, 48e6, 115e6, 22e6), stageDurationQ=(4, 5, 8, 4),
    ),
    "Cardiometabolic": dict(
        name="Cardiometabolic", eligiblePatients=2_400_000, treatedSharePct=7.5, annualPriceUsd=8_400.0,
        marginPct=32.0, decayAfterCliff=0.45,
        stagePos=(0.64, 0.34, 0.61, 0.87), stageCostUsd=(30e6, 85e6, 260e6, 28e6), stageDurationQ=(4, 6, 10, 4),
    ),
    "Neurology / CNS": dict(
        name="Neurology / CNS", eligiblePatients=540_000, treatedSharePct=9.0, annualPriceUsd=24_000.0,
        marginPct=30.0, decayAfterCliff=0.45,
        stagePos=(0.55, 0.28, 0.52, 0.84), stageCostUsd=(26e6, 70e6, 200e6, 25e6), stageDurationQ=(4, 7, 9, 4),
    ),
    "Infectious / Vaccines": dict(
        name="Infectious / Vaccines", eligiblePatients=3_200_000, treatedSharePct=16.0, annualPriceUsd=1_900.0,
        marginPct=27.0, decayAfterCliff=0.32,
        stagePos=(0.72, 0.45, 0.70, 0.92), stageCostUsd=(20e6, 55e6, 165e6, 22e6), stageDurationQ=(3, 5, 7, 3),
    ),
    "Generic (ANDA)": dict(
        name="Generic (ANDA)", eligiblePatients=1_400_000, treatedSharePct=20.0, annualPriceUsd=420.0,
        marginPct=18.0, decayAfterCliff=0.15,
        stagePos=(0.92, 0.90, 0.88, 0.95), stageCostUsd=(2e6, 4e6, 8e6, 3e6), stageDurationQ=(2, 2, 3, 2),
    ),
    "Specialty Pharma": dict(
        name="Specialty Pharma", eligiblePatients=320_000, treatedSharePct=11.0, annualPriceUsd=16_500.0,
        marginPct=29.0, decayAfterCliff=0.40,
        stagePos=(0.65, 0.36, 0.60, 0.88), stageCostUsd=(22e6, 58e6, 160e6, 22e6), stageDurationQ=(4, 6, 8, 4),
    ),
}

STAGE_NAMES = ("Phase 1", "Phase 2", "Phase 3", "Registration")
ACTIVE_STATUSES = {"RECRUITING", "NOT_YET_RECRUITING", "ACTIVE_NOT_RECRUITING", "ENROLLING_BY_INVITATION"}
BACKBONE_COMPARATORS = (
    "cyclophosphamide", "doxorubicin", "cisplatin", "carboplatin", "paclitaxel",
    "docetaxel", "gemcitabine", "oxaliplatin", "prednisone", "dexamethasone",
    "methotrexate", "fluorouracil", "5-fluorouracil", "leucovorin", "etoposide",
    "vincristine", "rituximab", "pembrolizumab", "nivolumab", "atezolizumab",
    "durvalumab", "ipilimumab", "bevacizumab", "trastuzumab", "lenalidomide",
    "chemotherapy", "placebo", "saline", "standard of care", "methylprednisolone",
    "albuterol", "fluticasone", "budesonide", "formoterol",
)
SPONSOR_CODE_RE = re.compile(r"\b[A-Z]{2,6}-\d{3,6}\b")


def is_healthy_volunteer(t: dict) -> bool:
    conds = t.get("conditions") or []
    return bool(conds) and all("healthy" in c.lower() for c in conds)


def normalize_program_stem(name: str) -> str:
    s = name.lower().replace("®", " ")
    s = re.sub(
        r"\b(dose\s*regimen\s*[a-z0-9]+|dose\s*[a-z0-9]+|low\s*dose|high\s*dose|regimen\s*[a-z0-9]+|cohort\s*[a-z0-9]+|monotherapy|combination|oral|iv|subcutaneous|injection|tablet|capsule|powder|solution|suspension)\b",
        " ",
        s,
    )
    s = re.sub(r"\b\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|units?)\b", " ", s)
    s = re.sub(r"[^a-z0-9-]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def select_lead_intervention(t: dict) -> str:
    ivs = t.get("interventions") or []
    for x in ivs:
        m = SPONSOR_CODE_RE.search(x)
        if m:
            return m.group(0).upper()
    tm = SPONSOR_CODE_RE.search(t.get("title") or "")
    if tm:
        return tm.group(0).upper()
    return next((x for x in ivs if not any(b in x.lower() for b in BACKBONE_COMPARATORS)), ivs[0] if ivs else t["nct"])


def classify_archetype(text: str, appl_type: str | None = None) -> dict:
    s = text.lower()
    if re.search(r"carcinoma|leukemia|lymphoma|myeloma|sarcoma|melanoma|tumor|oncolog|neoplasm|cancer|chemo|tinib\b|ciclib\b|platin\b|taxel\b", s):
        return ARCHETYPES["Oncology"]
    if re.search(r"arthritis|psoriasis|colitis|crohn|lupus|autoimmune|eczema|atopic|asthma|inflammatory|immun|interleukin|tnf", s):
        return ARCHETYPES["Immunology"]
    if re.search(r"rare|orphan|dystrophy|fibrosis|cystic|amyloid|hemophilia|sickle|sma|gaucher|fabry|pompe|huntington", s):
        return ARCHETYPES["Rare / Orphan"]
    if re.search(r"diabetes|obesity|cardio|heart|hypertension|lipid|cholesterol|thromb|stroke|renal|kidney|mash|nash|glp-1|semaglutide|tirzepatide", s):
        return ARCHETYPES["Cardiometabolic"]
    if re.search(r"alzheimer|parkinson|schizo|depress|epilep|seizure|migraine|neuro|brain|dementia|multiple sclerosis|bipolar", s):
        return ARCHETYPES["Neurology / CNS"]
    if re.search(r"vaccine|covid|sars|influenza|rsv|hiv|hepatitis|viral|antibiotic|infect|bacter|fungal|malaria", s):
        return ARCHETYPES["Infectious / Vaccines"]
    if appl_type and appl_type.upper() == "ANDA":
        return ARCHETYPES["Generic (ANDA)"]
    return ARCHETYPES["Specialty Pharma"]


def remaining_years(expiry_iso: str | None, as_of_iso: str | None) -> float | None:
    if not expiry_iso or not as_of_iso:
        return None
    try:
        exp = datetime.date.fromisoformat(expiry_iso)
        ref = datetime.date.fromisoformat(as_of_iso)
    except ValueError:
        return None
    return (exp - ref).days / 365.25


def ten_year_dcf(sales: float, margin_pct: float, runway_y: float, decay: float, rate: float) -> float:
    if sales <= 0 or margin_pct <= 0:
        return 0.0
    pv = 0.0
    for yr in range(1, 11):
        past = max(0.0, yr - max(0.0, runway_y))
        pv += (sales * ((1.0 - decay) ** past) * (margin_pct / 100.0)) / ((1.0 + rate) ** yr)
    return pv


def model_commercial(drugs: list[dict], fin: dict | None, as_of: str, rate: float = 0.10):
    sec_rev = fin.get("revenue_usd") if fin else None
    sec_op = fin.get("operating_income_usd") if fin else None
    sec_margin = max(12.0, min(55.0, (sec_op / sec_rev) * 100.0)) if (sec_rev and sec_rev > 0 and sec_op is not None) else None

    meta = []
    for d in drugs:
        arch = classify_archetype(f"{d['name']} {d.get('ingredient') or ''} {d.get('form') or ''}", d.get("appl_type"))
        rem = remaining_years(d.get("protection_expiry"), as_of)
        disc = d.get("marketing_status") == "Discontinued"
        pathway = d.get("regulatory_pathway") or d.get("appl_type") or "Unknown"
        is_biosim = "351(k)" in pathway
        is_ref_bio = pathway == "BLA 351(a)"
        is_gen = d.get("appl_type") == "ANDA"
        age_y = remaining_years(as_of, d.get("approval_date"))
        too_new = age_y is not None and age_y < 0.5
        ramp = 1.0 if age_y is None else (0.0 if too_new else (0.35 if age_y < 1.5 else (0.7 if age_y < 2.5 else 1.0)))

        w = 0.0
        if not disc and not too_new:
            if is_gen:
                w = 0.35 * ramp
            elif is_biosim:
                w = 0.55 * ramp
            elif rem is not None and rem > 0:
                w = (3.4 + min(2.5, (d.get("patent_count") or 0) * 0.25) + (1.2 if is_ref_bio else 0.0)) * ramp
            elif is_ref_bio:
                w = 2.4 * ramp
            else:
                w = 1.15 * ramp
        meta.append((d, arch, rem, disc, too_new, is_biosim, is_ref_bio, is_gen, age_y, w))

    total_w = sum(x[9] for x in meta)
    use_sec = bool(sec_rev and sec_rev > 0 and total_w > 0)
    total_dcf = 0.0
    cliff_5y_sales = 0.0
    if not use_sec:
        return 0.0, 0.0
    for d, arch, rem, disc, too_new, is_biosim, is_ref_bio, is_gen, age_y, w in meta:
        if disc or too_new:
            continue
        if sec_margin is not None:
            margin = min(sec_margin, 22.0) if is_gen else (min(sec_margin, 24.0) if is_biosim else sec_margin)
        else:
            margin = min(arch["marginPct"], 24.0) if is_biosim else arch["marginPct"]
        decay = 0.30 if is_biosim else (min(arch["decayAfterCliff"], 0.28) if is_ref_bio else arch["decayAfterCliff"])
        sales = sec_rev * (w / total_w)
        if rem is not None:
            runway = max(0.0, rem)
        elif is_gen or is_biosim:
            runway = 0.0
        elif is_ref_bio:
            runway = 5.0 if (age_y is not None and age_y < 7.0) else 2.0
        else:
            runway = 0.0
        total_dcf += ten_year_dcf(sales, margin, runway, decay, rate)
        if rem is not None and 0.0 <= rem <= 5.0:
            cliff_5y_sales += sales
    return total_dcf, cliff_5y_sales


def parse_stage(phase: str, status: str) -> int:
    if re.search(r"PHASE\s*4|APPROVED", phase, re.I):
        return 3
    if re.search(r"PHASE\s*3\b", phase, re.I):
        return 2
    if re.search(r"PHASE\s*2\b", phase, re.I):
        return 1
    if re.search(r"PHASE\s*1\b|EARLY", phase, re.I):
        return 0
    return 2 if "COMPLETED" in status.upper() else 1


MODEL_VERSION = "p0-v4"
DEFAULT_RD_ALLOCATION_RATIO = 0.45
CASH_STALE_THRESHOLD_DAYS = 180
VERIFIED_OWNERSHIP_STATUSES = {
    "co_developed_verified",
    "co_commercialized_verified",
    "licensed_verified",
    "verified_wholly_owned",
}
NON_ZERO_VALUE_DISCLOSURE = (
    "Excluded assets lack verified economic-rights evidence; exclusion does not imply zero asset value."
)


def is_valid_specific_source_url(url: object) -> bool:
    if not isinstance(url, str):
        return False
    u = url.strip()
    if not u.startswith(("https://", "http://")):
        return False
    low = u.lower()
    if "sec.gov/edgar/browse/" in low and "cik=" in low:
        return False
    if "sec.gov/cgi-bin/browse-edgar" in low:
        return False
    return True


def _is_valid_share(val: object, *, strictly_positive: bool) -> bool:
    if isinstance(val, bool) or not isinstance(val, (int, float)):
        return False
    f = float(val)
    if not math.isfinite(f):
        return False
    return (0.0 < f <= 1.0) if strictly_positive else (0.0 <= f <= 1.0)


def evaluate_trial_ownership_eligibility(trial: dict) -> dict:
    """Shared fail-closed ownership eligibility validator (exact parity with
    lib/valuation.ts:evaluateTrialOwnershipEligibility)."""
    oa = trial.get("ownership_audit") if "ownership_audit" in trial else trial.get("ownershipAudit")
    if not isinstance(oa, dict):
        return dict(eligible=False, category="unverified_ownership", reason="ownership:missing_audit")

    if oa.get("eligibleForValuation") is not True:
        reason = oa.get("exclusionReason") or "unverified_ownership"
        trial_tier = oa.get("trialRightsTier")
        if reason in ("comparator_or_background_only", "no_drug_biological_interventions"):
            return dict(eligible=False, category="comparator_or_background", reason=f"ownership:{reason}")
        if reason == "third_party_owned":
            return dict(eligible=False, category="third_party_owned", reason=f"ownership:{reason}")
        if reason == "verified_asset_association_only" or trial_tier == "verified_asset_association":
            return dict(eligible=False, category="verified_asset_association", reason=f"ownership:{reason}")
        if reason == "inferred_sponsor_association_only" or trial_tier == "inferred_sponsor_association":
            return dict(eligible=False, category="inferred_sponsor_association", reason=f"ownership:{reason}")
        if reason == "partnered_unverified_split":
            return dict(eligible=False, category="partnered_unverified_split", reason=f"ownership:{reason}")
        return dict(eligible=False, category="unverified_ownership", reason=f"ownership:{reason}")

    sel = oa.get("selected")
    if (
        not isinstance(sel, dict)
        or sel.get("eligibleForValuation") is not True
        or not isinstance(sel.get("name"), str)
        or not sel["name"].strip()
        or not isinstance(sel.get("canonicalAsset"), str)
        or not sel["canonicalAsset"].strip()
    ):
        return dict(eligible=False, category="unverified_ownership", reason="ownership:missing_or_invalid_selected")

    if sel.get("rightsEvidenceTier") != "verified_economic_rights":
        tier = sel.get("rightsEvidenceTier") or "missing"
        if tier == "verified_asset_association":
            cat = "verified_asset_association"
        elif tier == "inferred_sponsor_association":
            cat = "inferred_sponsor_association"
        else:
            cat = "unverified_ownership"
        return dict(eligible=False, category=cat, reason=f"ownership:unverified_evidence_tier:{tier}")

    if sel.get("evidenceStatus") != "verified":
        return dict(eligible=False, category="unverified_ownership", reason="ownership:unverified_evidence_status")

    status = sel.get("ownershipStatus")
    if not status or status not in VERIFIED_OWNERSHIP_STATUSES:
        return dict(eligible=False, category="unverified_ownership", reason=f"ownership:unverified_status:{status or 'missing'}")

    if not is_valid_specific_source_url(sel.get("sourceUrl")):
        return dict(eligible=False, category="unverified_ownership", reason="ownership:invalid_source_url")

    if not _is_valid_share(sel.get("economicShare"), strictly_positive=True):
        return dict(eligible=False, category="unverified_ownership", reason="ownership:invalid_economic_share")

    if not _is_valid_share(sel.get("costShare"), strictly_positive=False):
        return dict(eligible=False, category="unverified_ownership", reason="ownership:invalid_cost_share")

    return dict(
        eligible=True,
        category="eligible",
        reason=None,
        name=sel["name"].strip(),
        canonicalAsset=sel["canonicalAsset"].strip(),
        ownershipStatus=status,
        rightsEvidenceTier="verified_economic_rights",
        evidenceStatus="verified",
        economicShare=float(sel["economicShare"]),
        costShare=float(sel["costShare"]),
        territory=sel.get("territory"),
        partner=sel.get("partner"),
        basis=sel.get("basis"),
        sourceUrl=sel["sourceUrl"].strip(),
        accessionNumber=sel.get("accessionNumber"),
        disclosureDate=sel.get("disclosureDate"),
        relevantSection=sel.get("relevantSection"),
        isHypotheticalAssumption=False,
    )


def assess_cash_freshness(cash_date: str | None, as_of: str, threshold_days: int = CASH_STALE_THRESHOLD_DAYS) -> dict:
    if not cash_date or not as_of:
        return dict(is_stale=True, age_days=None, cash_date=cash_date, future_disclosure=False)
    try:
        cd = datetime.date.fromisoformat(cash_date[:10])
        ao = datetime.date.fromisoformat(as_of[:10])
    except ValueError:
        return dict(is_stale=True, age_days=None, cash_date=cash_date, future_disclosure=False)
    age = (ao - cd).days
    if age < 0:
        return dict(is_stale=True, age_days=age, cash_date=cash_date, future_disclosure=True)
    return dict(is_stale=age > threshold_days, age_days=age, cash_date=cash_date, future_disclosure=False)


def compute_rd_budget(
    cash_usd: float | None,
    allocation_ratio: float = DEFAULT_RD_ALLOCATION_RATIO,
    external_financing_usd: float = 0.0,
    tight_multiplier: float = 1.0,
) -> dict:
    ratio = max(0.0, min(1.0, allocation_ratio))
    ext = max(0.0, external_financing_usd)
    mult = max(0.0, tight_multiplier)
    if cash_usd is None or not math.isfinite(cash_usd):
        return dict(
            status="unavailable_cash",
            cashAvailableUsd=None,
            allocationRatio=ratio,
            externalFinancingUsd=ext,
            tightMultiplier=mult,
            baseBudgetUsd=None,
            budgetUsd=None,
            note="SEC cash balance unavailable; no synthetic fallback applied.",
        )
    if cash_usd < 0:
        return dict(
            status="data_anomaly",
            cashAvailableUsd=cash_usd,
            allocationRatio=ratio,
            externalFinancingUsd=ext,
            tightMultiplier=mult,
            baseBudgetUsd=None,
            budgetUsd=None,
            note="Negative reported cash balance detected; flagged as data anomaly.",
        )
    base_budget = cash_usd * ratio + ext
    budget = base_budget * mult
    note = (
        f"Includes explicit external financing ({ext:.0f} USD)."
        if ext > 0
        else ("Zero reported cash; R&D budget is $0 without external financing." if cash_usd == 0 else None)
    )
    return dict(
        status="ok",
        cashAvailableUsd=cash_usd,
        allocationRatio=ratio,
        externalFinancingUsd=ext,
        tightMultiplier=mult,
        baseBudgetUsd=base_budget,
        budgetUsd=budget,
        note=note,
    )


def step_ledger_once(
    q: int,
    cash: float,
    jobs: tuple,
    act: int,
    programs: list[dict],
    tbl: list[list[float]],
    overhead: float,
    cost_mult: float,
    delay_add: int,
    df: list[float],
    asset_sale_pct: float = 0.0,
):
    sale_pct = max(0.0, min(1.0, asset_sale_pct))
    fee = min(cash, overhead)
    ruined = cash < overhead
    nj = list(jobs)
    cost = 0.0
    valuation_income = 0.0
    if not ruined and act >= 0:
        k = nj[act][0]
        prog = programs[act]
        a = prog["arch"]
        init_stage = prog.get("initialStage", prog.get("stage"))
        extra_q = delay_add if (delay_add > 0 and (k == init_stage if init_stage is not None else q == 0)) else 0
        cost = a["stageCostUsd"][k] * cost_mult
        nj[act] = (k, a["stageDurationQ"][k] + extra_q)
    for i, (k, rem) in enumerate(nj):
        if rem == 0 or ruined:
            continue
        if rem > 1:
            nj[i] = (k, rem - 1)
        else:
            ok = tbl[i][k] < programs[i]["arch"]["stagePos"][k]
            nj[i] = (k + 1 if ok else -1, 0)
            if ok and k == 3:
                valuation_income += programs[i]["payout"]
    cash_inflow = valuation_income * sale_pct
    nc = max(0.0, cash - fee - cost + cash_inflow)
    df_curr = df[min(q, len(df) - 1)]
    df_next = df[min(q + 1, len(df) - 1)]
    rew = valuation_income * df_next - (fee + cost) * df_curr
    return q + 1, nc, tuple(nj), ruined, rew, cash_inflow, valuation_income, cost, fee


def solve_company_scenario(task):
    ticker, in_universe, fin, trials, commercial_dcf, cliff_5y_sales, as_of, scenario, rollouts, paths = task
    rng = random.Random(42)
    rate = 0.10
    horizon = 32
    overhead = 4e6
    asset_sale_pct = 0.0
    df = [(1.0 + rate) ** (-q / 4.0) for q in range(horizon + 1)]
    cost_mult = 1.35 if scenario == "cost" else 1.0
    delay_add = 2 if scenario == "delay" else 0
    tight_mult = 0.5 if scenario == "tight" else 1.0

    cash_raw = fin.get("cash_available_usd") if (fin and fin.get("cash_available_usd") is not None) else (fin.get("cash_usd") if fin else None)
    cash_reported = fin.get("cash_usd") if fin else None
    cash_basis = fin.get("cash_basis") if fin else None
    cash_basis_uncertain = bool(fin.get("cash_basis_uncertain")) if fin else False
    cash_date = fin.get("cash_date") if fin else None
    cash_period = fin.get("cash_period") if fin else None
    freshness = assess_cash_freshness(cash_date, as_of, CASH_STALE_THRESHOLD_DAYS)
    bcalc = compute_rd_budget(
        None if cash_basis_uncertain else cash_raw,
        DEFAULT_RD_ALLOCATION_RATIO,
        0.0,
        tight_mult,
    )
    budget_breakdown = dict(
        status="uncertain_cash_basis" if cash_basis_uncertain else bcalc["status"],
        cashAvailableUsd=None if cash_basis_uncertain else bcalc["cashAvailableUsd"],
        cashReportedUsd=cash_reported,
        cashBasis=cash_basis,
        cashBasisUncertain=cash_basis_uncertain,
        cashDate=cash_date,
        cashPeriod=cash_period,
        cashAgeDays=freshness["age_days"],
        cashStale=freshness["is_stale"],
        futureDisclosure=freshness["future_disclosure"],
        allocationRatio=bcalc["allocationRatio"],
        externalFinancingUsd=bcalc["externalFinancingUsd"],
        tightMultiplier=bcalc["tightMultiplier"],
        baseBudgetUsd=bcalc["baseBudgetUsd"],
        budgetUsd=bcalc["budgetUsd"],
        assetSalePct=asset_sale_pct,
        note=(
            "Cash reporting basis (unrestricted vs restricted) could not be verified for this period; simulation paused."
            if cash_basis_uncertain
            else (
                f"Cash report date ({cash_date}) is after as-of ({as_of}); rejected."
                if freshness["future_disclosure"]
                else (
                    f"Cash report is {freshness['age_days']} days old (> {CASH_STALE_THRESHOLD_DAYS}d threshold)."
                    if freshness["is_stale"] and freshness["age_days"] is not None
                    else bcalc["note"]
                )
            )
        ),
    )

    # Strictly include ACTIVE interventional trials with fail-closed ownership verification (Round 4.2 P0)
    excluded_inactive = 0
    excluded_healthy = 0
    excluded_comp_bg = 0
    excluded_third_party = 0
    excluded_verified_assoc = 0
    excluded_inferred_assoc = 0
    excluded_partnered_unv = 0
    excluded_unverified_own = 0
    excluded_samples: list[dict] = []

    def add_excl(tid_nct: str, reason: str):
        if len(excluded_samples) < 40:
            excluded_samples.append(dict(id=tid_nct, reason=reason))

    eligible_entries = []
    for t in trials:
        if t["status"] not in ACTIVE_STATUSES:
            excluded_inactive += 1
            add_excl(t["nct"], f"inactive_status:{t['status']}")
            continue
        if is_healthy_volunteer(t):
            excluded_healthy += 1
            add_excl(t["nct"], "healthy_volunteer_pk")
            continue
        check = evaluate_trial_ownership_eligibility(t)
        if not check["eligible"]:
            cat = check["category"]
            if cat == "comparator_or_background":
                excluded_comp_bg += 1
            elif cat == "third_party_owned":
                excluded_third_party += 1
            elif cat == "verified_asset_association":
                excluded_verified_assoc += 1
            elif cat == "inferred_sponsor_association":
                excluded_inferred_assoc += 1
            elif cat == "partnered_unverified_split":
                excluded_partnered_unv += 1
            else:
                excluded_unverified_own += 1
            add_excl(t["nct"], check["reason"])
            continue
        eligible_entries.append((t, check))

    sorted_entries = sorted(
        eligible_entries,
        key=lambda item: (
            parse_stage(item[0]["phase"], item[0]["status"]),
            item[0]["updated"],
        ),
        reverse=True,
    )

    seen_iv = set()
    excluded_dup = 0
    excluded_cap = 0
    programs = []
    for t, check in sorted_entries:
        lead = check["name"]
        canon_key = check["canonicalAsset"]
        if canon_key in seen_iv:
            excluded_dup += 1
            add_excl(t["nct"], f"duplicate_canonical:{canon_key}")
            continue
        seen_iv.add(canon_key)
        if len(programs) >= 16:
            excluded_cap += 1
            add_excl(t["nct"], "truncated_over_cap_16")
            continue
        conds = t["conditions"] or []
        base_arch = classify_archetype(f"{t['title']} {' '.join(conds)} {lead}", "NDA")
        econ_share = check["economicShare"]
        cost_share = check["costShare"]
        arch = {
            **base_arch,
            "stageCostUsd": tuple(c * cost_share for c in base_arch["stageCostUsd"]),
        }
        st = parse_stage(t["phase"], t["status"])
        full_peak_sales = arch["eligiblePatients"] * (arch["treatedSharePct"] / 100.0) * arch["annualPriceUsd"]
        peak_sales = full_peak_sales * econ_share
        payout = ten_year_dcf(peak_sales, arch["marginPct"], 9.0, arch["decayAfterCliff"], rate)
        programs.append(
            dict(
                id=t["nct"],
                trialId=t["nct"],
                label=f"{lead} ({conds[0] if conds else t['nct']})",
                canonicalAsset=canon_key,
                ownershipStatus=check["ownershipStatus"],
                rightsEvidenceTier=check["rightsEvidenceTier"],
                evidenceStatus=check["evidenceStatus"],
                economicShare=econ_share,
                costShare=cost_share,
                territory=check["territory"],
                partner=check["partner"],
                ownershipBasis=check["basis"],
                ownershipSourceUrl=check["sourceUrl"],
                accessionNumber=check["accessionNumber"],
                disclosureDate=check["disclosureDate"],
                relevantSection=check["relevantSection"],
                isHypotheticalAssumption=False,
                arch=arch,
                stage=st,
                peakSales=peak_sales,
                payout=payout,
            )
        )

    unknown_econ_trials = excluded_partnered_unv + excluded_unverified_own
    sponsor_assoc_unv_trials = excluded_verified_assoc + excluded_inferred_assoc
    total_active_non_pk = (
        len(eligible_entries)
        + excluded_comp_bg
        + excluded_third_party
        + sponsor_assoc_unv_trials
        + unknown_econ_trials
    )
    rights_coverage = dict(
        totalActiveNonPkTrials=total_active_non_pk,
        verifiedEconomicRightsTrials=len(eligible_entries),
        verifiedAssetAssociationTrials=excluded_verified_assoc,
        inferredSponsorAssociationTrials=excluded_inferred_assoc,
        unknownEconomicRightsTrials=unknown_econ_trials,
        excludedComparatorOrThirdPartyTrials=excluded_comp_bg + excluded_third_party,
        includedUniquePrograms=len(programs),
        valuationCoveragePct=(
            round((len(eligible_entries) / total_active_non_pk) * 100.0, 1)
            if total_active_non_pk > 0
            else None
        ),
        sponsorAssociatedUnverifiedTrials=sponsor_assoc_unv_trials,
        exclusionDisclosure=NON_ZERO_VALUE_DISCLOSURE,
    )

    excluded_summary = dict(
        totalTrials=len(trials),
        excludedInactive=excluded_inactive,
        excludedHealthyPk=excluded_healthy,
        excludedComparatorOrBackground=excluded_comp_bg,
        excludedThirdPartyOwned=excluded_third_party,
        excludedVerifiedAssetAssociation=excluded_verified_assoc,
        excludedInferredSponsorAssociation=excluded_inferred_assoc,
        excludedPartneredUnverifiedSplit=excluded_partnered_unv,
        excludedUnverifiedOwnership=excluded_unverified_own,
        excludedDuplicateStem=excluded_dup,
        excludedTruncatedOverCap=excluded_cap,
        includedPrograms=len(programs),
        rightsCoverage=rights_coverage,
        samples=excluded_samples,
    )

    def make_non_completed(status: str, reason: str, optimal_action: str):
        return (
            ticker,
            scenario,
            as_of,
            MODEL_VERSION,
            status,
            reason,
            rollouts,
            paths,
            commercial_dcf,
            cliff_5y_sales,
            bcalc["budgetUsd"],
            bcalc["cashAvailableUsd"],
            cash_date,
            freshness["age_days"],
            1 if freshness["is_stale"] else 0,
            bcalc["allocationRatio"],
            bcalc["externalFinancingUsd"],
            asset_sale_pct,
            None, None, None, None, None, None, None, None, None, None, None, None,
            optimal_action,
            json.dumps([]),
            json.dumps(excluded_summary),
            json.dumps(budget_breakdown),
            json.dumps(rights_coverage),
        )

    if not in_universe:
        return make_non_completed(
            "not_covered",
            "Ticker exists in clinical trials database but is absent from public.companies SEC universe.",
            "Not covered in SEC public universe",
        )
    if cash_basis_uncertain:
        return make_non_completed(
            "uncertain_cash_basis",
            "Cash reporting basis (unrestricted vs restricted cash) could not be verified for this period.",
            "Simulation paused — uncertain cash basis",
        )
    if bcalc["status"] == "data_anomaly":
        return make_non_completed(
            "data_anomaly",
            bcalc["note"] or "Reported cash is negative.",
            "Simulation paused — negative reported cash",
        )
    if bcalc["status"] == "unavailable_cash":
        return make_non_completed(
            "unavailable_cash",
            bcalc["note"] or "SEC cash balance is missing.",
            "Simulation paused — SEC cash unavailable",
        )
    if freshness["future_disclosure"]:
        return make_non_completed(
            "data_anomaly",
            f"Cash disclosure date ({cash_date}) is after as-of date ({as_of}).",
            "Simulation paused — invalid future cash date",
        )
    if freshness["is_stale"]:
        return make_non_completed(
            "stale_cash",
            (
                f"Cash balance is {freshness['age_days']} days old ({cash_date}), exceeding the {CASH_STALE_THRESHOLD_DAYS}-day threshold."
                if freshness["age_days"] is not None
                else "Cash disclosure date is missing; freshness cannot be verified."
            ),
            "Simulation paused — cash filing is stale (>180d)",
        )

    cash_budget = float(bcalc["budgetUsd"])
    n_prog = len(programs)
    if n_prog == 0:
        unverified_rights_count = sponsor_assoc_unv_trials + unknown_econ_trials
        if unverified_rights_count > 0:
            return make_non_completed(
                "unverified_pipeline_rights",
                f"{unverified_rights_count} active non-PK clinical trial(s) excluded pending verified economic rights; exclusion does not imply zero asset value.",
                "Simulation paused — unverified pipeline economic rights",
            )
        return make_non_completed(
            "no_active_programs",
            "No active deduplicated interventional trials after filtering.",
            "No active pipeline trials",
        )

    def analytic(i: int, from_st: int, from_q: int) -> tuple[float, float]:
        p = programs[i]
        a = p["arch"]
        init_st = p["stage"]
        cost = 0.0
        surv = 1.0
        q = from_q
        for k in range(from_st, 4):
            if q >= horizon:
                return -cost, 0.0
            cost += surv * a["stageCostUsd"][k] * cost_mult * df[q]
            surv *= a["stagePos"][k]
            q += a["stageDurationQ"][k] + (delay_add if k == init_st else 0)
        prob = surv if q <= horizon else 0.0
        return prob * p["payout"] * df[min(q, horizon)] - cost, prob

    analytic_tbl = [
        [
            [analytic(i, k, q) for q in range(horizon + 1)]
            for k in range(4)
        ]
        for i in range(n_prog)
    ]
    static_vals = [analytic_tbl[i][programs[i]["stage"]][0] for i in range(n_prog)]
    static_rnpv_sum = sum(max(0.0, v) for v, _ in static_vals)

    def legal(q: int, cash: float, jobs: tuple) -> list[int]:
        if cash < overhead or q >= horizon:
            return []
        acts = [-1]
        avail = cash - overhead
        for i, (k, rem) in enumerate(jobs):
            if 0 <= k < 4 and rem == 0 and programs[i]["arch"]["stageCostUsd"][k] * cost_mult <= avail:
                acts.append(i)
        return acts

    def step(q: int, cash: float, jobs: tuple, act: int, tbl: list[list[float]]):
        nq, nc, nj, ruined, rew, _, _, _, _ = step_ledger_once(
            q, cash, jobs, act, programs, tbl, overhead, cost_mult, delay_add, df, asset_sale_pct
        )
        return nq, nc, nj, ruined, rew

    def rnpv_act(q: int, cash: float, jobs: tuple) -> int:
        best_a = -1
        best_v = 0.0
        if cash < overhead or q >= horizon:
            return -1
        avail = cash - overhead
        for i, (k, rem) in enumerate(jobs):
            if 0 <= k < 4 and rem == 0:
                a_spec = programs[i]["arch"]
                cost = a_spec["stageCostUsd"][k] * cost_mult
                dur_q = a_spec["stageDurationQ"][k] + (delay_add if k == programs[i]["stage"] else 0)
                # Overhead survival reserve ensures fair benchmark without suicidal 1-quarter insolvency
                reserve = overhead * min(dur_q, horizon - q)
                if cost <= avail and cost + reserve <= cash:
                    v = analytic_tbl[i][k][q][0]
                    if v > best_v:
                        best_v = v
                        best_a = i
        return best_a

    scale_ref = max(100e6, max(p["payout"] * 0.25 for p in programs))

    def choose_mcts(q0: int, cash0: float, jobs0: tuple, budget: int):
        acts0 = legal(q0, cash0, jobs0)
        if len(acts0) <= 1:
            return (acts0[0] if acts0 else -1), {}
        tree: dict = {}

        def ensure(st):
            node = tree.get(st)
            if node is None:
                l = legal(*st)
                rng.shuffle(l)
                node = {a: [0, 0.0] for a in l}
                tree[st] = node
            return node

        ensure((q0, cash0, jobs0))
        tables = []
        refs = []

        def get_scen(k: int):
            while len(tables) <= k:
                tbl = [[rng.random(), rng.random(), rng.random(), rng.random()] for _ in range(n_prog)]
                rq, rc, rj = q0, cash0, jobs0
                rr_sum = 0.0
                r_ruin = False
                while not r_ruin and rq < horizon:
                    ra = rnpv_act(rq, rc, rj)
                    rq, rc, rj, r_ruin, rr = step(rq, rc, rj, ra, tbl)
                    rr_sum += rr
                tables.append(tbl)
                refs.append(rr_sum)
            return tables[k], refs[k]

        def select(st):
            node = tree[st]
            tot = sum(e[0] for e in node.values())
            denom = scale_ref * df[st[0]]
            best_a = -1
            best_u = -math.inf
            for a, e in node.items():
                if e[0] == 0:
                    return a
                u = (e[1] / e[0]) / denom + 0.3 * math.sqrt(math.log(tot + 1) / e[0])
                if u > best_u:
                    best_u = u
                    best_a = a
            return best_a

        for _ in range(budget):
            st = (q0, cash0, jobs0)
            a0 = select(st)
            root_entry = tree[st][a0]
            tbl, v_ref = get_scen(root_entry[0])
            path = []
            q, c, j, ruined, r = step(st[0], st[1], st[2], a0, tbl)
            path.append((root_entry, r))
            while not ruined and q < horizon:
                cur = (q, c, j)
                if cur not in tree:
                    ensure(cur)
                    break
                if not tree[cur]:
                    break
                a = select(cur)
                ent = tree[cur][a]
                q, c, j, ruined, nr = step(q, c, j, a, tbl)
                path.append((ent, nr))
            fut = 0.0
            while not ruined and q < horizon:
                ra = rnpv_act(q, c, j)
                q, c, j, ruined, rr = step(q, c, j, ra, tbl)
                fut += rr
            fut -= v_ref
            for ent, nr in reversed(path):
                fut += nr
                ent[0] += 1
                ent[1] += fut

        rn = tree[(q0, cash0, jobs0)]
        best_a = max(rn, key=lambda a: (rn[a][0], rn[a][1] / rn[a][0] if rn[a][0] else -math.inf))
        return best_a, {a: e[0] for a, e in rn.items()}

    init_jobs = tuple((p["stage"], 0) for p in programs)
    root_a, root_visits = choose_mcts(0, cash_budget, init_jobs, rollouts)

    mcts_vals = []
    rnpv_vals = []
    diff_vals = []
    ruined_cnt = 0
    rnpv_ruined_cnt = 0
    for pi in range(paths):
        tbl = [[rng.random(), rng.random(), rng.random(), rng.random()] for _ in range(n_prog)]
        q, c, j, ru = 0, cash_budget, init_jobs, False
        vr = 0.0
        while not ru and q < horizon:
            a = rnpv_act(q, c, j)
            q, c, j, ru, rw = step(q, c, j, a, tbl)
            vr += rw
        if ru:
            rnpv_ruined_cnt += 1
        rnpv_vals.append(vr)

        q, c, j, ru = 0, cash_budget, init_jobs, False
        vm = 0.0
        q, c, j, ru, rw = step(q, c, j, root_a, tbl)
        vm += rw
        while not ru and q < horizon:
            a = choose_mcts(q, c, j, 32)[0] if (q < 4 and pi < 25) else rnpv_act(q, c, j)
            q, c, j, ru, rw = step(q, c, j, a, tbl)
            vm += rw
        if ru:
            ruined_cnt += 1
        mcts_vals.append(vm)
        diff_vals.append(vm - vr)

    def mean_se(xs):
        mu = sum(xs) / len(xs)
        var = sum((x - mu) ** 2 for x in xs) / max(1, len(xs) - 1)
        return mu, math.sqrt(var / len(xs))

    mcts_mean, mcts_se = mean_se(mcts_vals)
    rnpv_mean, rnpv_se = mean_se(rnpv_vals)
    diff_mean, diff_se = mean_se(diff_vals)
    s_m = sorted(mcts_vals)
    p10 = s_m[int(0.10 * (paths - 1))]
    p50 = s_m[int(0.50 * (paths - 1))]
    p90 = s_m[int(0.90 * (paths - 1))]
    optimal_action = (
        f"Advance {programs[root_a]['label']} ({STAGE_NAMES[programs[root_a]['stage']]})"
        if root_a >= 0
        else "Preserve R&D cash (Hold / Defer start)"
    )

    out_programs = []
    for i, p in enumerate(programs):
        a = p["arch"]
        vis = int(root_visits.get(i, 0))
        out_programs.append(
            dict(
                id=p["id"],
                label=p["label"],
                trialId=p["trialId"],
                canonicalAsset=p.get("canonicalAsset"),
                ownershipStatus=p.get("ownershipStatus"),
                rightsEvidenceTier=p.get("rightsEvidenceTier"),
                evidenceStatus=p.get("evidenceStatus"),
                economicShare=p.get("economicShare"),
                costShare=p.get("costShare"),
                territory=p.get("territory"),
                partner=p.get("partner"),
                ownershipBasis=p.get("ownershipBasis"),
                ownershipSourceUrl=p.get("ownershipSourceUrl"),
                accessionNumber=p.get("accessionNumber"),
                disclosureDate=p.get("disclosureDate"),
                relevantSection=p.get("relevantSection"),
                isHypotheticalAssumption=False,
                archetype=a,
                stage=p["stage"],
                stageLabel=STAGE_NAMES[p["stage"]],
                cumulativePosPct=static_vals[i][1] * 100.0,
                eligiblePatients=a["eligiblePatients"],
                treatedSharePct=a["treatedSharePct"],
                annualPriceUsd=a["annualPriceUsd"],
                marginPct=a["marginPct"],
                peakSalesUsd=p["peakSales"],
                launchPvUsd=p["payout"],
                analyticRnpvUsd=static_vals[i][0],
                mctsVisits=vis,
                visitSharePct=(vis / rollouts) * 100.0 if rollouts > 0 else 0.0,
            )
        )

    return (
        ticker,
        scenario,
        as_of,
        MODEL_VERSION,
        "completed",
        None,
        rollouts,
        paths,
        commercial_dcf,
        cliff_5y_sales,
        cash_budget,
        bcalc["cashAvailableUsd"],
        cash_date,
        freshness["age_days"],
        1 if freshness["is_stale"] else 0,
        bcalc["allocationRatio"],
        bcalc["externalFinancingUsd"],
        asset_sale_pct,
        mcts_mean,
        mcts_se,
        p10,
        p50,
        p90,
        rnpv_mean,
        rnpv_se,
        static_rnpv_sum,
        (ruined_cnt / paths) * 100.0,
        (rnpv_ruined_cnt / paths) * 100.0,
        diff_mean,
        diff_se,
        optimal_action,
        json.dumps(out_programs),
        json.dumps(excluded_summary),
        json.dumps(budget_breakdown),
        json.dumps(rights_coverage),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rollouts", type=int, default=4096)
    parser.add_argument("--paths", type=int, default=1000)
    parser.add_argument("--scenarios", default="", help="Comma-separated subset of baseline,cost,delay,tight")
    parser.add_argument("--tickers", default="", help="Comma-separated subset of tickers")
    parser.add_argument("--tri-db", default=str(TRI_DB), help="Path to trials.sqlite")
    parser.add_argument("--pub-db", default=str(PUB_DB), help="Path to public.sqlite")
    parser.add_argument("--out-db", default=str(OUT_DB), help="Path to output mcts.sqlite")
    parser.add_argument("--strict-version", action="store_true", help="Refuse partial update if existing out-db has mixed or mismatched model_version")
    args = parser.parse_args()

    tri_db_path = Path(args.tri_db)
    pub_db_path = Path(args.pub_db)
    out_db_path = Path(args.out_db)

    selected_scenarios = (
        [s.strip().lower() for s in args.scenarios.split(",") if s.strip()]
        if args.scenarios.strip()
        else ["baseline", "cost", "delay", "tight"]
    )
    selected_tickers = (
        {t.strip().lower() for t in args.tickers.split(",") if t.strip()}
        if args.tickers.strip()
        else None
    )
    partial_update = bool((args.scenarios.strip() or args.tickers.strip()) and out_db_path.exists())
    if partial_update:
        with sqlite3.connect(out_db_path) as existing_db:
            tbl = existing_db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='company_mcts'").fetchone()
            if not tbl:
                partial_update = False
            else:
                versions = {r[0] for r in existing_db.execute("SELECT DISTINCT model_version FROM company_mcts")}
                if versions != {MODEL_VERSION}:
                    if args.strict_version:
                        raise SystemExit(
                            f"Refusing partial update: existing {out_db_path.name} has model_version(s) {sorted(str(v) for v in versions)}, expected {{{MODEL_VERSION}}}"
                        )
                    print(
                        f"Existing {out_db_path.name} has mismatched model_version(s) {sorted(str(v) for v in versions)} != {{{MODEL_VERSION}}}; upgrading to full recompute.",
                        flush=True,
                    )
                    partial_update = False
                    selected_tickers = None
                    selected_scenarios = ["baseline", "cost", "delay", "tight"]

    t0 = time.time()
    pub = sqlite3.connect(pub_db_path)
    tri = sqlite3.connect(tri_db_path)
    as_of_row = pub.execute("SELECT as_of FROM metadata").fetchone()
    as_of = as_of_row[0] if as_of_row else datetime.date.today().isoformat()

    drugs_by_t: dict[str, list[dict]] = {}
    for r in pub.execute(
        """SELECT ticker, name, appl_type, ingredient, form, marketing_status,
                  approval_date, protection_expiry, patent_count, regulatory_pathway
           FROM products"""
    ):
        tid = str(r[0]).lower()
        drugs_by_t.setdefault(tid, []).append(
            dict(
                name=r[1], appl_type=r[2], ingredient=r[3], form=r[4],
                marketing_status=r[5], approval_date=r[6], protection_expiry=r[7],
                patent_count=r[8] or 0, regulatory_pathway=r[9],
            )
        )

    universe_tickers: set[str] = set()
    for r in pub.execute("SELECT ticker FROM companies"):
        universe_tickers.add(str(r[0]).lower())

    fin_cols = {r[1] for r in pub.execute("PRAGMA table_info(company_financials)")}
    has_cash_basis = "cash_basis" in fin_cols and "cash_available_usd" in fin_cols and "cash_basis_uncertain" in fin_cols
    fin_by_t: dict[str, dict] = {}
    sel_sql = (
        "SELECT ticker, revenue_usd, operating_income_usd, cash_usd, cash_date, cash_period, cash_basis, cash_available_usd, cash_basis_uncertain FROM company_financials"
        if has_cash_basis
        else "SELECT ticker, revenue_usd, operating_income_usd, cash_usd, cash_date, cash_period, NULL, NULL, 0 FROM company_financials"
    )
    for r in pub.execute(sel_sql):
        fin_by_t[str(r[0]).lower()] = dict(
            revenue_usd=r[1],
            operating_income_usd=r[2],
            cash_usd=r[3],
            cash_date=r[4],
            cash_period=r[5],
            cash_basis=r[6],
            cash_available_usd=r[7],
            cash_basis_uncertain=r[8],
        )

    tri_cols = {r[1] for r in tri.execute("PRAGMA table_info(trials)")}
    has_audit = "ownership_audit_json" in tri_cols
    tri_sql = (
        "SELECT nct, ticker, title, updated, status, phase, conditions, interventions, ownership_audit_json FROM trials"
        if has_audit
        else "SELECT nct, ticker, title, updated, status, phase, conditions, interventions, NULL FROM trials"
    )
    trials_by_t: dict[str, list[dict]] = {}
    for r in tri.execute(tri_sql):
        tid = str(r[1]).lower()
        trials_by_t.setdefault(tid, []).append(
            dict(
                nct=r[0], title=r[2], updated=r[3], status=r[4], phase=r[5],
                conditions=json.loads(r[6]), interventions=json.loads(r[7]),
                ownership_audit=json.loads(r[8]) if r[8] else None,
            )
        )

    all_tickers = sorted(universe_tickers | set(trials_by_t.keys()))
    if selected_tickers is not None:
        all_tickers = [t for t in all_tickers if t in selected_tickers]
    tasks = []
    for tid in all_tickers:
        in_universe = tid in universe_tickers
        trials = trials_by_t.get(tid, [])
        fin = fin_by_t.get(tid)
        comm_dcf, cliff_5y = model_commercial(drugs_by_t.get(tid, []), fin, as_of, 0.10)
        for scenario in selected_scenarios:
            tasks.append((tid, in_universe, fin, trials, comm_dcf, cliff_5y, as_of, scenario, args.rollouts, args.paths))

    print(f"Precomputing MCTS {MODEL_VERSION} ({args.rollouts} rollouts, {args.paths} MC paths) for {len(tasks)} company-scenarios ({len(all_tickers)} tickers)...", flush=True)
    results = []
    with ProcessPoolExecutor() as pool:
        for idx, res in enumerate(pool.map(solve_company_scenario, tasks, chunksize=8), 1):
            if res is not None:
                results.append(res)
            if idx % 250 == 0:
                print(f"Completed {idx}/{len(tasks)} ({time.time() - t0:.1f}s)", flush=True)

    out_db_path.parent.mkdir(parents=True, exist_ok=True)
    fd, path = tempfile.mkstemp(prefix=".mcts-", dir=out_db_path.parent)
    os.close(fd)
    try:
        if partial_update:
            import shutil
            shutil.copy2(out_db_path, path)
            with sqlite3.connect(path) as db:
                cols = {r[1] for r in db.execute("PRAGMA table_info(company_mcts)")}
                if "rights_coverage_json" not in cols:
                    db.execute("ALTER TABLE company_mcts ADD COLUMN rights_coverage_json TEXT")
                db.executemany(
                    "INSERT OR REPLACE INTO company_mcts VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    results,
                )
        else:
            with sqlite3.connect(path) as db:
                db.executescript(
                    """
                    CREATE TABLE company_mcts (
                        ticker TEXT NOT NULL,
                        scenario TEXT NOT NULL,
                        as_of TEXT NOT NULL,
                        model_version TEXT NOT NULL,
                        model_status TEXT NOT NULL,
                        status_reason TEXT,
                        rollouts INTEGER NOT NULL,
                        paths INTEGER NOT NULL,
                        commercial_dcf_usd REAL NOT NULL,
                        cliff_5y_sales_usd REAL NOT NULL,
                        cash_budget_usd REAL,
                        cash_available_usd REAL,
                        cash_date TEXT,
                        cash_age_days INTEGER,
                        cash_stale INTEGER,
                        allocation_ratio REAL,
                        external_financing_usd REAL,
                        asset_sale_pct REAL,
                        mcts_mean_usd REAL,
                        mcts_se_usd REAL,
                        mcts_p10_usd REAL,
                        mcts_p50_usd REAL,
                        mcts_p90_usd REAL,
                        rnpv_mean_usd REAL,
                        rnpv_se_usd REAL,
                        static_rnpv_usd REAL,
                        ruin_pct REAL,
                        rnpv_ruin_pct REAL,
                        diff_mean_usd REAL,
                        diff_se_usd REAL,
                        optimal_action TEXT NOT NULL,
                        programs_json TEXT NOT NULL,
                        excluded_json TEXT NOT NULL,
                        budget_json TEXT NOT NULL,
                        rights_coverage_json TEXT,
                        PRIMARY KEY (ticker, scenario)
                    );
                    """
                )
                db.executemany(
                    "INSERT INTO company_mcts VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    results,
                )
        os.replace(path, out_db_path)
        sz_mb = out_db_path.stat().st_size / (1024 * 1024)
        from collections import Counter
        st_counts = Counter(r[4] for r in results)
        mode_label = "Partial updated" if partial_update else "Saved"
        print(f"{mode_label} {len(results)} {MODEL_VERSION} records to {out_db_path.name} ({sz_mb:.2f} MB) in {time.time() - t0:.2f}s | statuses: {dict(st_counts)}", flush=True)
    finally:
        if os.path.exists(path):
            os.unlink(path)


if __name__ == "__main__":
    main()
