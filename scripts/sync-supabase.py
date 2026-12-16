"""Optionally mirror SEEBIO public & trial SQLite tables to a Supabase / Postgres database.

Usage:
  POSTGRES_URL="postgresql://..." python3 scripts/sync-supabase.py
Requires `psycopg` or `psycopg2` if pushing live, or outputs SQL statements with `--dry-run`.
"""
import argparse
import os
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Report row counts without connecting")
    args = parser.parse_args()

    pub = sqlite3.connect(ROOT / "database" / "public.sqlite")
    tri = sqlite3.connect(ROOT / "database" / "trials.sqlite")
    companies = pub.execute("SELECT ticker, name, exchange, source FROM companies ORDER BY ticker").fetchall()
    products = pub.execute(
        """SELECT ticker, name, applicant, application, appl_type, ingredient, form,
                  marketing_status, approval_date, patent_expiry, exclusivity_expiry,
                  protection_expiry, protection_kind, patent_count
           FROM products"""
    ).fetchall()
    financials = pub.execute(
        """SELECT ticker, cik, period, revenue_usd, operating_income_usd, net_income_usd,
                  rd_usd, cash_usd, cash_date, source
           FROM company_financials"""
    ).fetchall()
    trials = tri.execute(
        """SELECT nct, ticker, sponsor, title, updated, status, phase, conditions,
                  interventions, completion, certainty
           FROM trials"""
    ).fetchall()
    mcts_path = ROOT / "database" / "mcts.sqlite"
    mcts_rows = []
    if mcts_path.exists():
        mdb = sqlite3.connect(mcts_path)
        mcts_rows = mdb.execute(
            """SELECT ticker, scenario, as_of, rollouts, paths, commercial_dcf_usd, cliff_5y_sales_usd,
                      cash_budget_usd, mcts_mean_usd, mcts_se_usd, mcts_p10_usd, mcts_p50_usd,
                      mcts_p90_usd, rnpv_mean_usd, static_rnpv_usd, ruin_pct, optimal_action, programs_json
               FROM company_mcts"""
        ).fetchall()
    as_of = pub.execute("SELECT as_of FROM metadata").fetchone()

    print(
        f"Prepared SEEBIO mirror payload: companies={len(companies)}, products={len(products)}, "
        f"financials={len(financials)}, trials={len(trials)}, mcts={len(mcts_rows)}, as_of={as_of[0] if as_of else 'n/a'}"
    )
    if args.dry_run:
        return

    dsn = os.environ.get("POSTGRES_URL") or os.environ.get("POSTGRES_URL_NON_POOLING")
    if not dsn:
        raise SystemExit("Set POSTGRES_URL (or use --dry-run) to push records to Supabase/Postgres.")

    try:
        import psycopg  # type: ignore
        connect = lambda u: psycopg.connect(u)
    except ImportError:
        try:
            import psycopg2  # type: ignore
            connect = lambda u: psycopg2.connect(u)
        except ImportError as exc:
            raise SystemExit("Install psycopg[binary] or psycopg2-binary to push to Postgres.") from exc

    schema_sql = (ROOT / "database" / "postgres_schema.sql").read_text()
    with connect(dsn) as conn:
        with conn.cursor() as cur:
            cur.execute(schema_sql)
            cur.executemany(
                """INSERT INTO companies (ticker, name, exchange, source) VALUES (%s,%s,%s,%s)
                   ON CONFLICT (ticker) DO UPDATE SET name=EXCLUDED.name, exchange=EXCLUDED.exchange, source=EXCLUDED.source""",
                companies,
            )
            cur.executemany(
                """INSERT INTO products (ticker, name, applicant, application, appl_type, ingredient, form,
                      marketing_status, approval_date, patent_expiry, exclusivity_expiry,
                      protection_expiry, protection_kind, patent_count)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                   ON CONFLICT (ticker, name, application) DO UPDATE SET
                      applicant=EXCLUDED.applicant, appl_type=EXCLUDED.appl_type, ingredient=EXCLUDED.ingredient,
                      form=EXCLUDED.form, marketing_status=EXCLUDED.marketing_status,
                      approval_date=EXCLUDED.approval_date, patent_expiry=EXCLUDED.patent_expiry,
                      exclusivity_expiry=EXCLUDED.exclusivity_expiry, protection_expiry=EXCLUDED.protection_expiry,
                      protection_kind=EXCLUDED.protection_kind, patent_count=EXCLUDED.patent_count""",
                products,
            )
            cur.executemany(
                """INSERT INTO company_financials (ticker, cik, period, revenue_usd, operating_income_usd,
                      net_income_usd, rd_usd, cash_usd, cash_date, source)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                   ON CONFLICT (ticker) DO UPDATE SET
                      cik=EXCLUDED.cik, period=EXCLUDED.period, revenue_usd=EXCLUDED.revenue_usd,
                      operating_income_usd=EXCLUDED.operating_income_usd, net_income_usd=EXCLUDED.net_income_usd,
                      rd_usd=EXCLUDED.rd_usd, cash_usd=EXCLUDED.cash_usd, cash_date=EXCLUDED.cash_date,
                      source=EXCLUDED.source""",
                financials,
            )
            cur.executemany(
                """INSERT INTO trials (nct, ticker, sponsor, title, updated, status, phase,
                      conditions, interventions, completion, certainty)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s::jsonb,%s::jsonb,%s,%s)
                   ON CONFLICT (nct) DO UPDATE SET
                      ticker=EXCLUDED.ticker, sponsor=EXCLUDED.sponsor, title=EXCLUDED.title,
                      updated=EXCLUDED.updated, status=EXCLUDED.status, phase=EXCLUDED.phase,
                      conditions=EXCLUDED.conditions, interventions=EXCLUDED.interventions,
                      completion=EXCLUDED.completion, certainty=EXCLUDED.certainty""",
                trials,
            )
            if mcts_rows:
                cur.executemany(
                    """INSERT INTO company_mcts (ticker, scenario, as_of, rollouts, paths, commercial_dcf_usd,
                          cliff_5y_sales_usd, cash_budget_usd, mcts_mean_usd, mcts_se_usd, mcts_p10_usd,
                          mcts_p50_usd, mcts_p90_usd, rnpv_mean_usd, static_rnpv_usd, ruin_pct,
                          optimal_action, programs_json)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s::jsonb)
                       ON CONFLICT (ticker, scenario) DO UPDATE SET
                          as_of=EXCLUDED.as_of, rollouts=EXCLUDED.rollouts, paths=EXCLUDED.paths,
                          commercial_dcf_usd=EXCLUDED.commercial_dcf_usd, cliff_5y_sales_usd=EXCLUDED.cliff_5y_sales_usd,
                          cash_budget_usd=EXCLUDED.cash_budget_usd, mcts_mean_usd=EXCLUDED.mcts_mean_usd,
                          mcts_se_usd=EXCLUDED.mcts_se_usd, mcts_p10_usd=EXCLUDED.mcts_p10_usd,
                          mcts_p50_usd=EXCLUDED.mcts_p50_usd, mcts_p90_usd=EXCLUDED.mcts_p90_usd,
                          rnpv_mean_usd=EXCLUDED.rnpv_mean_usd, static_rnpv_usd=EXCLUDED.static_rnpv_usd,
                          ruin_pct=EXCLUDED.ruin_pct, optimal_action=EXCLUDED.optimal_action,
                          programs_json=EXCLUDED.programs_json""",
                    mcts_rows,
                )
            if as_of:
                cur.execute(
                    """INSERT INTO sync_metadata (key, value) VALUES ('as_of', %s)
                       ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW()""",
                    (as_of[0],),
                )
        conn.commit()
    print("Supabase / Postgres mirror synced successfully.")


if __name__ == "__main__":
    main()
