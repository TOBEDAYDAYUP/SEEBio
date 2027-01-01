"""R4-02 — Shared Polite, Cached SEC EDGAR Ingestion Client (Download Once, Parse Many Times).

Features:
  - Strict SEC Fair Access User-Agent (NO proxies, NO IP rotation)
  - Global thread-safe rate limiter (<= 3.5 req/sec with jitter)
  - Exponential backoff & Retry-After header support
  - Circuit Breaker (trips cleanly on repeated/active HTTP 429, saves backlog, stops external calls)
  - Persistent disk cache (`cache/sec_docs/`) + SQLite manifest (`cache/sec_docs/manifest.sqlite`)
  - Explicit `offline_only=True` mode so cached filings can be re-parsed with 0 network requests!
"""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import random
import re
import sqlite3
import subprocess
import threading
import time

ROOT = Path(__file__).resolve().parents[1]
CACHE_DIR = ROOT / "cache" / "sec_docs"
MANIFEST_DB = CACHE_DIR / "manifest.sqlite"
UA = "SEEBIO-Research/4.0 (contact@seebio.org)"
PARSER_VERSION = "r4-sec-client-1.0"

_RATE_LOCK = threading.Lock()
_DB_LOCK = threading.Lock()
_LAST_REQ = 0.0
_HOST_BREAKER: dict[str, dict] = {}  # host -> {tripped_until: float, reason: str, count_429: int}
_METRICS = {
    "http_requests": 0,
    "cache_hits": 0,
    "http_429": 0,
    "http_404": 0,
    "http_other_errors": 0,
    "circuit_breaker_skips": 0,
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _host_of(url: str) -> str:
    m = re.match(r"https?://([^/]+)", url)
    return m.group(1).lower() if m else "unknown"


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _ensure_manifest() -> sqlite3.Connection:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(MANIFEST_DB), timeout=30)
    con.execute(
        """CREATE TABLE IF NOT EXISTS sec_cache_manifest (
             url TEXT PRIMARY KEY,
             cik INTEGER,
             accn TEXT,
             form TEXT,
             filing_date TEXT,
             doc_type TEXT,
             content_path TEXT,
             content_hash TEXT,
             byte_size INTEGER,
             last_retrieved TEXT,
             last_validated TEXT,
             http_status INTEGER,
             parser_version TEXT,
             processing_status TEXT
           )"""
    )
    con.execute(
        """CREATE TABLE IF NOT EXISTS sec_retry_backlog (
             url TEXT PRIMARY KEY,
             host TEXT,
             reason TEXT,
             http_status INTEGER,
             retry_after_sec INTEGER,
             attempts INTEGER DEFAULT 1,
             last_attempt TEXT
           )"""
    )
    return con


def _pace(min_interval: float = 0.30) -> None:
    global _LAST_REQ
    with _RATE_LOCK:
        now = time.monotonic()
        jitter = random.uniform(0.0, 0.08)
        wait = (min_interval + jitter) - (now - _LAST_REQ)
        if wait > 0:
            time.sleep(wait)
        _LAST_REQ = time.monotonic()


def _record_backlog(url: str, host: str, reason: str, status: int | None, retry_after: int = 60) -> None:
    with _DB_LOCK:
        con = _ensure_manifest()
        con.execute(
            """INSERT INTO sec_retry_backlog(url, host, reason, http_status, retry_after_sec, attempts, last_attempt)
               VALUES (?, ?, ?, ?, ?, 1, ?)
               ON CONFLICT(url) DO UPDATE SET
                 reason=excluded.reason,
                 http_status=excluded.http_status,
                 retry_after_sec=excluded.retry_after_sec,
                 attempts=sec_retry_backlog.attempts + 1,
                 last_attempt=excluded.last_attempt""",
            (url, host, reason, status, retry_after, _now_iso()),
        )
        con.commit()
        con.close()


def _clear_backlog(url: str) -> None:
    with _DB_LOCK:
        con = _ensure_manifest()
        con.execute("DELETE FROM sec_retry_backlog WHERE url = ?", (url,))
        con.commit()
        con.close()


def _infer_meta(url: str, cik: int | None = None, accn: str | None = None, doc_type: str = "other") -> tuple[int | None, str | None, str]:
    if cik is None:
        m = re.search(r"/data/(\d+)/", url) or re.search(r"CIK0*(\d+)\.json", url)
        if m:
            cik = int(m.group(1))
    if accn is None:
        m2 = re.search(r"(\d{10}-\d{2}-\d{6})", url)
        if m2:
            accn = m2.group(1)
    if doc_type == "other":
        low = url.lower()
        if "companyfacts" in low:
            doc_type = "companyfacts_json"
        elif "submissions" in low:
            doc_type = "submissions_json"
        elif "filingsummary.xml" in low:
            doc_type = "filing_summary_xml"
        elif low.endswith("-index.htm"):
            doc_type = "filing_index_htm"
        elif re.search(r"/r\d+\.htm$", low):
            doc_type = "xbrl_report_htm"
        elif "ex" in low:
            doc_type = "exhibit_htm"
    return cik, accn, doc_type


def read_cache(url: str) -> tuple[bytes | None, int | None]:
    with _DB_LOCK:
        if not MANIFEST_DB.exists():
            return None, None
        con = _ensure_manifest()
        row = con.execute("SELECT content_path, http_status FROM sec_cache_manifest WHERE url = ?", (url,)).fetchone()
        con.close()
    if not row:
        return None, None
    cpath, status = row
    if status == 404:
        return None, 404
    if cpath:
        p = Path(cpath)
        if p.exists():
            return p.read_bytes(), status
    return None, None


def write_cache(
    url: str,
    raw: bytes | None,
    http_status: int,
    cik: int | None = None,
    accn: str | None = None,
    form: str | None = None,
    filing_date: str | None = None,
    doc_type: str = "other",
    processing_status: str = "cached",
) -> None:
    cik, accn, doc_type = _infer_meta(url, cik, accn, doc_type)
    content_path = None
    chash = None
    bsize = 0
    if raw is not None:
        chash = _sha256(raw)
        bsize = len(raw)
        sub_dir = CACHE_DIR / doc_type
        sub_dir.mkdir(parents=True, exist_ok=True)
        ext = ".json" if "json" in doc_type else (".xml" if "xml" in doc_type else ".htm")
        fpath = sub_dir / f"{chash[:24]}{ext}"
        if not fpath.exists():
            fpath.write_bytes(raw)
        content_path = str(fpath)
    now = _now_iso()
    with _DB_LOCK:
        con = _ensure_manifest()
        con.execute(
            """INSERT OR REPLACE INTO sec_cache_manifest(
                 url, cik, accn, form, filing_date, doc_type, content_path, content_hash,
                 byte_size, last_retrieved, last_validated, http_status, parser_version, processing_status
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (url, cik, accn, form, filing_date, doc_type, content_path, chash, bsize, now, now, http_status, PARSER_VERSION, processing_status),
        )
        con.commit()
        con.close()


def fetch_url(
    url: str,
    *,
    max_time: int = 20,
    retries: int = 2,
    max_bytes: int | None = None,
    offline_only: bool = False,
    force_refresh: bool = False,
    cik: int | None = None,
    accn: str | None = None,
    form: str | None = None,
    filing_date: str | None = None,
    doc_type: str = "other",
) -> str | None:
    """Fetch SEC URL through shared cache + rate limiter + circuit breaker."""
    if not force_refresh:
        cached, status = read_cache(url)
        if status == 404:
            _METRICS["cache_hits"] += 1
            return None
        if cached is not None:
            _METRICS["cache_hits"] += 1
            data = cached[:max_bytes] if max_bytes else cached
            return data.decode("utf-8", errors="ignore")

    if offline_only:
        return None

    host = _host_of(url)
    with _RATE_LOCK:
        br = _HOST_BREAKER.get(host)
        if br and time.monotonic() < br["tripped_until"]:
            _METRICS["circuit_breaker_skips"] += 1
            _record_backlog(url, host, f"circuit_breaker_open:{br['reason']}", 429, int(br["tripped_until"] - time.monotonic()))
            return None

    for attempt in range(retries + 1):
        _pace(0.30)
        _METRICS["http_requests"] += 1
        try:
            proc = subprocess.run(
                [
                    "curl", "-sS", "-L", "--max-time", str(max_time),
                    "-H", f"User-Agent: {UA}",
                    "-D", "-",
                    "-w", "\n__SEEBIO_STATUS__:%{http_code}",
                    url,
                ],
                capture_output=True,
                text=False,
            )
            out = proc.stdout or b""
            marker = b"\n__SEEBIO_STATUS__:"
            idx = out.rfind(marker)
            status = 0
            body = out
            if idx != -1:
                status_s = out[idx + len(marker):].strip().decode("ascii", errors="ignore")
                try:
                    status = int(status_s)
                except ValueError:
                    status = 0
                raw_resp = out[:idx]
                # Split headers from body at last double CRLF
                sep = raw_resp.rfind(b"\r\n\r\n")
                hdr_bytes = raw_resp[:sep] if sep != -1 else b""
                body = raw_resp[sep + 4:] if sep != -1 else raw_resp
            else:
                hdr_bytes = b""

            if status == 200 and body:
                write_cache(url, body, 200, cik=cik, accn=accn, form=form, filing_date=filing_date, doc_type=doc_type, processing_status="cached")
                _clear_backlog(url)
                with _RATE_LOCK:
                    if host in _HOST_BREAKER:
                        _HOST_BREAKER[host]["count_429"] = 0
                data = body[:max_bytes] if max_bytes else body
                return data.decode("utf-8", errors="ignore")

            if status == 404:
                _METRICS["http_404"] += 1
                write_cache(url, None, 404, cik=cik, accn=accn, form=form, filing_date=filing_date, doc_type=doc_type, processing_status="not_found")
                _clear_backlog(url)
                return None

            if status == 429:
                _METRICS["http_429"] += 1
                hdr_txt = hdr_bytes.decode("latin-1", errors="ignore")
                ra_m = re.search(r"retry-after:\s*(\d+)", hdr_txt, re.I)
                retry_after = int(ra_m.group(1)) if ra_m else 90
                with _RATE_LOCK:
                    entry = _HOST_BREAKER.setdefault(host, {"tripped_until": 0.0, "reason": "", "count_429": 0})
                    entry["count_429"] += 1
                    if entry["count_429"] >= 2:
                        cooldown = max(60, min(600, retry_after))
                        entry["tripped_until"] = time.monotonic() + cooldown
                        entry["reason"] = f"HTTP 429 ({entry['count_429']} consecutive)"
                _record_backlog(url, host, "http_429", 429, retry_after)
                if _HOST_BREAKER.get(host, {}).get("count_429", 0) >= 2:
                    return None
                time.sleep(min(8.0, (2 ** attempt) * 1.5 + random.uniform(0.2, 0.8)))
                continue

            _METRICS["http_other_errors"] += 1
            if attempt < retries and status in (0, 500, 502, 503, 504):
                time.sleep((2 ** attempt) * 0.8 + random.uniform(0.1, 0.4))
                continue
            _record_backlog(url, host, f"http_{status}", status, 120)
            return None
        except Exception as exc:
            _METRICS["http_other_errors"] += 1
            if attempt < retries:
                time.sleep((2 ** attempt) * 0.6)
                continue
            _record_backlog(url, host, f"exception:{type(exc).__name__}", None, 120)
            return None
    return None


def reset_metrics() -> None:
    for k in _METRICS:
        _METRICS[k] = 0


def reset_circuit_breakers() -> None:
    with _RATE_LOCK:
        _HOST_BREAKER.clear()


def get_health_snapshot() -> dict:
    with _DB_LOCK:
        con = _ensure_manifest()
        total_cached = con.execute("SELECT count(*) FROM sec_cache_manifest WHERE http_status=200").fetchone()[0]
        total_404 = con.execute("SELECT count(*) FROM sec_cache_manifest WHERE http_status=404").fetchone()[0]
        total_bytes = con.execute("SELECT coalesce(sum(byte_size), 0) FROM sec_cache_manifest WHERE http_status=200").fetchone()[0]
        by_type = dict(con.execute("SELECT doc_type, count(*) FROM sec_cache_manifest GROUP BY 1").fetchall())
        backlog_cnt = con.execute("SELECT count(*) FROM sec_retry_backlog").fetchone()[0]
        backlog_sample = [
            {"url": r[0], "host": r[1], "reason": r[2], "status": r[3], "attempts": r[4], "lastAttempt": r[5]}
            for r in con.execute("SELECT url, host, reason, http_status, attempts, last_attempt FROM sec_retry_backlog ORDER BY last_attempt DESC LIMIT 50")
        ]
        con.close()
    total_ops = _METRICS["http_requests"] + _METRICS["cache_hits"]
    return {
        "generatedAt": _now_iso(),
        "userAgent": UA,
        "cacheDir": str(CACHE_DIR),
        "manifestDb": str(MANIFEST_DB),
        "cachedDocuments200": total_cached,
        "cachedNotFound404": total_404,
        "cachedTotalMb": round(total_bytes / (1024 * 1024), 2),
        "cachedByDocType": by_type,
        "sessionMetrics": dict(_METRICS),
        "cacheHitRatePct": round(100.0 * _METRICS["cache_hits"] / max(1, total_ops), 2),
        "circuitBreakers": {
            h: {"open": time.monotonic() < v["tripped_until"], "reason": v["reason"], "count429": v["count_429"]}
            for h, v in _HOST_BREAKER.items()
        },
        "retryBacklogCount": backlog_cnt,
        "retryBacklogSample": backlog_sample,
    }


def export_reports(out_dir: Path | None = None) -> None:
    target = out_dir or (ROOT / "reports" / "strategic-upgrade-round4")
    target.mkdir(parents=True, exist_ok=True)
    h = get_health_snapshot()
    (target / "SEC_CACHE_MANIFEST.json").write_text(json.dumps({
        "generatedAt": h["generatedAt"],
        "cacheDir": h["cacheDir"],
        "manifestDb": h["manifestDb"],
        "cachedDocuments200": h["cachedDocuments200"],
        "cachedNotFound404": h["cachedNotFound404"],
        "cachedTotalMb": h["cachedTotalMb"],
        "cachedByDocType": h["cachedByDocType"],
        "parserVersion": PARSER_VERSION,
        "gitignored": True,
    }, indent=2) + "\n", encoding="utf-8")
    (target / "SEC_INGESTION_HEALTH.json").write_text(json.dumps(h, indent=2) + "\n", encoding="utf-8")
    (target / "SEC_REQUEST_EFFICIENCY.json").write_text(json.dumps({
        "generatedAt": h["generatedAt"],
        "sessionMetrics": h["sessionMetrics"],
        "cacheHitRatePct": h["cacheHitRatePct"],
        "downloadOnceParseMany": True,
    }, indent=2) + "\n", encoding="utf-8")
    (target / "SEC_RETRY_BACKLOG.json").write_text(json.dumps({
        "generatedAt": h["generatedAt"],
        "retryBacklogCount": h["retryBacklogCount"],
        "items": h["retryBacklogSample"],
    }, indent=2) + "\n", encoding="utf-8")
