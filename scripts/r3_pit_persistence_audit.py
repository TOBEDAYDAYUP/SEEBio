"""R3-10 — Point-in-Time Persistence, Historical Depth & CI Workflow Audit."""
from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round3"
    out_dir.mkdir(parents=True, exist_ok=True)

    pit = sqlite3.connect(f"file:{ROOT / 'database' / 'pit.sqlite'}?mode=ro", uri=True)
    pit.row_factory = sqlite3.Row

    per_company = []
    for r in pit.execute(
        """SELECT entity_id,
                  min(effective_at) AS earliest_public,
                  min(CASE WHEN history_mode='LIVE_CAPTURED' THEN discovered_at END) AS earliest_native,
                  max(effective_at) AS latest_eff,
                  count(distinct substr(effective_at,1,10)) AS n_periods,
                  count(*) AS n_facts
           FROM pit_facts
           WHERE entity_id LIKE 'ent:issuer:%'
           GROUP BY entity_id
           ORDER BY n_facts DESC, entity_id"""
    ):
        tk = str(r["entity_id"]).replace("ent:issuer:", "")
        tr_cnt = pit.execute("SELECT count(*) FROM trial_versions WHERE upper(ticker)=?", (tk,)).fetchone()[0]
        own_cnt = pit.execute("SELECT count(*) FROM entity_relationships WHERE source_entity_id=? AND relationship_type='verified_economic_rights'", (r["entity_id"],)).fetchone()[0]
        per_company.append({
            "ticker": tk,
            "earliestPublicRecord": r["earliest_public"],
            "earliestNativeSnapshot": r["earliest_native"],
            "latestSnapshot": r["latest_eff"],
            "numberOfHistoricalPeriods": r["n_periods"],
            "financialFactsCount": r["n_facts"],
            "trialVersionsCount": tr_cnt,
            "verifiedOwnershipEdges": own_cnt,
            "historicalCoverageGapBefore2018": True if (not r["earliest_public"] or str(r["earliest_public"])[:4] >= "2018") else False,
        })

    by_mode = dict(pit.execute("SELECT history_mode, count(*) FROM pit_facts GROUP BY 1").fetchall())
    pit.close()

    # Check refresh.yml honestly
    wf_text = (ROOT / ".github" / "workflows" / "refresh.yml").read_text(encoding="utf-8")
    wf_calls_pit = "build_pit_snapshot.py" in wf_text
    wf_stages_pit = "pit.sqlite" in wf_text

    # Read-only check if gh CLI is available to inspect live main CI runs
    gh_status = "UNCHECKED"
    gh_runs = []
    try:
        p = subprocess.run(
            ["gh", "run", "list", "--workflow=refresh.yml", "--limit", "5", "--json", "headBranch,conclusion,createdAt,displayTitle"],
            cwd=str(ROOT), capture_output=True, text=True, timeout=10,
        )
        if p.returncode == 0 and p.stdout.strip().startswith("["):
            gh_runs = json.loads(p.stdout)
            gh_status = "CHECKED_READ_ONLY"
        else:
            gh_status = "GH_CLI_UNAVAILABLE_OR_UNAUTH"
    except Exception:
        gh_status = "GH_CLI_UNAVAILABLE"

    report = {
        "generatedAt": now_iso,
        "totalIssuersWithPitFacts": len(per_company),
        "factsByHistoryMode": by_mode,
        "sampleTop25": per_company[:25],
        "issuersWithGt10Periods": sum(1 for x in per_company if x["numberOfHistoricalPeriods"] >= 10),
        "refreshWorkflowAudit": {
            "featureBranchCallsBuildPitSnapshot": wf_calls_pit,
            "featureBranchStagesPitSqlite": wf_stages_pit,
            "liveMainProductionCiVerified": False,
            "ghCliStatus": gh_status,
            "recentMainRuns": gh_runs,
            "honestAssessment": (
                "PIT persistence code (`build_pit_snapshot.py` + `pit.sqlite` staging) exists in `.github/workflows/refresh.yml` "
                "on unmerged Round 2/3 feature branches ONLY. It has NOT yet executed on `main` in live GitHub Actions CI. "
                "Local idempotency tests verify append-only schema behavior, NOT live production CI persistence."
            ),
        },
        "allIssuers": per_company,
    }
    (out_dir / "PIT_PERSISTENCE_VALIDATION.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "issuers": len(per_company),
        "byMode": by_mode,
        "gt10Periods": report["issuersWithGt10Periods"],
        "liveMainCiVerified": False,
        "ghCliStatus": gh_status,
    }, indent=2))


if __name__ == "__main__":
    main()
