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


def solve_company_scenario(task):
    ticker, fin, trials, commercial_dcf, cliff_5y_sales, as_of, scenario, rollouts, paths = task
    rng = random.Random(42)
    rate = 0.10
    horizon = 32
    overhead = 4e6
    df = [(1.0 + rate) ** (-q / 4.0) for q in range(horizon + 1)]
    cost_mult = 1.35 if scenario == "cost" else 1.0
    delay_add = 2 if scenario == "delay" else 0
    cash_raw = fin.get("cash_usd") if fin else None
    base_cash = max(180e6, min(cash_raw * 0.45, 4_500e6)) if (cash_raw and cash_raw > 0) else 650e6
    cash_budget = base_cash * 0.5 if scenario == "tight" else base_cash

    # Strictly include ACTIVE interventional trials only (no COMPLETED / TERMINATED / WITHDRAWN / healthy PK)
    sorted_trials = sorted(
        [t for t in trials if t["status"] in ACTIVE_STATUSES and not is_healthy_volunteer(t)],
        key=lambda t: (
            parse_stage(t["phase"], t["status"]),
            t["updated"],
        ),
        reverse=True,
    )

    seen_iv = set()
    programs = []
    for t in sorted_trials:
        lead = select_lead_intervention(t)
        key = normalize_program_stem(lead) or lead.lower()
        if key in seen_iv:
            continue
        seen_iv.add(key)
        conds = t["conditions"] or []
        arch = classify_archetype(f"{t['title']} {' '.join(conds)} {lead}", "NDA")
        st = parse_stage(t["phase"], t["status"])
        peak_sales = arch["eligiblePatients"] * (arch["treatedSharePct"] / 100.0) * arch["annualPriceUsd"]
        payout = ten_year_dcf(peak_sales, arch["marginPct"], 9.0, arch["decayAfterCliff"], rate)
        programs.append(
            dict(
                id=t["nct"],
                trialId=t["nct"],
                label=f"{lead} ({conds[0] if conds else t['nct']})",
                arch=arch,
                stage=st,
                peakSales=peak_sales,
                payout=payout,
            )
        )
        if len(programs) >= 16:
            break

    n_prog = len(programs)
    if n_prog == 0:
        return None

    def analytic(i: int, from_st: int, from_q: int) -> tuple[float, float]:
        p = programs[i]
        a = p["arch"]
        cost = 0.0
        surv = 1.0
        q = from_q
        for k in range(from_st, 4):
            if q >= horizon:
                return -cost, 0.0
            cost += surv * a["stageCostUsd"][k] * cost_mult * df[q]
            surv *= a["stagePos"][k]
            q += a["stageDurationQ"][k] + delay_add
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
        fee = min(cash, overhead)
        ruined = cash < overhead
        nj = list(jobs)
        cost = 0.0
        income = 0.0
        if act >= 0:
            k = nj[act][0]
            a = programs[act]["arch"]
            cost = a["stageCostUsd"][k] * cost_mult
            nj[act] = (k, a["stageDurationQ"][k] + delay_add)
        for i, (k, rem) in enumerate(nj):
            if rem == 0 or ruined:
                continue
            if rem > 1:
                nj[i] = (k, rem - 1)
            else:
                ok = tbl[i][k] < programs[i]["arch"]["stagePos"][k]
                nj[i] = (k + 1 if ok else -1, 0)
                if ok and k == 3:
                    income += programs[i]["payout"]
        nc = max(0.0, cash - fee - cost + income)
        rew = income * df[q + 1] - (fee + cost) * df[q]
        return q + 1, nc, tuple(nj), ruined, rew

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
                dur_q = a_spec["stageDurationQ"][k] + delay_add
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
        rollouts,
        paths,
        commercial_dcf,
        cliff_5y_sales,
        cash_budget,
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
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rollouts", type=int, default=4096)
    parser.add_argument("--paths", type=int, default=1000)
    args = parser.parse_args()

    t0 = time.time()
    pub = sqlite3.connect(PUB_DB)
    tri = sqlite3.connect(TRI_DB)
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

    fin_by_t: dict[str, dict] = {}
    for r in pub.execute("SELECT ticker, revenue_usd, operating_income_usd, cash_usd FROM company_financials"):
        fin_by_t[str(r[0]).lower()] = dict(revenue_usd=r[1], operating_income_usd=r[2], cash_usd=r[3])

    trials_by_t: dict[str, list[dict]] = {}
    for r in tri.execute("SELECT nct, ticker, title, updated, status, phase, conditions, interventions FROM trials"):
        tid = str(r[1]).lower()
        trials_by_t.setdefault(tid, []).append(
            dict(
                nct=r[0], title=r[2], updated=r[3], status=r[4], phase=r[5],
                conditions=json.loads(r[6]), interventions=json.loads(r[7]),
            )
        )

    tasks = []
    for tid, trials in sorted(trials_by_t.items()):
        if not trials:
            continue
        fin = fin_by_t.get(tid)
        comm_dcf, cliff_5y = model_commercial(drugs_by_t.get(tid, []), fin, as_of, 0.10)
        for scenario in ("baseline", "cost", "delay", "tight"):
            tasks.append((tid, fin, trials, comm_dcf, cliff_5y, as_of, scenario, args.rollouts, args.paths))

    print(f"Precomputing MCTS ({args.rollouts} rollouts, {args.paths} MC paths) for {len(tasks)} company-scenarios...", flush=True)
    results = []
    with ProcessPoolExecutor() as pool:
        for idx, res in enumerate(pool.map(solve_company_scenario, tasks, chunksize=8), 1):
            if res is not None:
                results.append(res)
            if idx % 250 == 0:
                print(f"Completed {idx}/{len(tasks)} ({time.time() - t0:.1f}s)", flush=True)

    fd, path = tempfile.mkstemp(prefix=".mcts-", dir=OUT_DB.parent)
    os.close(fd)
    try:
        with sqlite3.connect(path) as db:
            db.executescript(
                """
                CREATE TABLE company_mcts (
                    ticker TEXT NOT NULL,
                    scenario TEXT NOT NULL,
                    as_of TEXT NOT NULL,
                    rollouts INTEGER NOT NULL,
                    paths INTEGER NOT NULL,
                    commercial_dcf_usd REAL NOT NULL,
                    cliff_5y_sales_usd REAL NOT NULL,
                    cash_budget_usd REAL NOT NULL,
                    mcts_mean_usd REAL NOT NULL,
                    mcts_se_usd REAL NOT NULL,
                    mcts_p10_usd REAL NOT NULL,
                    mcts_p50_usd REAL NOT NULL,
                    mcts_p90_usd REAL NOT NULL,
                    rnpv_mean_usd REAL NOT NULL,
                    rnpv_se_usd REAL NOT NULL,
                    static_rnpv_usd REAL NOT NULL,
                    ruin_pct REAL NOT NULL,
                    rnpv_ruin_pct REAL NOT NULL,
                    diff_mean_usd REAL NOT NULL,
                    diff_se_usd REAL NOT NULL,
                    optimal_action TEXT NOT NULL,
                    programs_json TEXT NOT NULL,
                    PRIMARY KEY (ticker, scenario)
                );
                """
            )
            db.executemany(
                "INSERT INTO company_mcts VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                results,
            )
        os.replace(path, OUT_DB)
        sz_mb = OUT_DB.stat().st_size / (1024 * 1024)
        print(f"Saved {len(results)} deep MCTS records to {OUT_DB.name} ({sz_mb:.2f} MB) in {time.time() - t0:.2f}s", flush=True)
    finally:
        if os.path.exists(path):
            os.unlink(path)


if __name__ == "__main__":
    main()
