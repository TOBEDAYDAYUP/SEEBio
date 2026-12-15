"""Local cooperative writer lease. No expiry and no automatic takeover."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import secrets
from datetime import datetime
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
LOCK = ROOT / ".agent-lock"
AGENTS = ("codex", "antigravity")

def now():
    return datetime.now(ZoneInfo("America/Toronto")).isoformat(timespec="seconds")

def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["review","start","check","finish","recover"])
    parser.add_argument("agent", nargs="?", choices=AGENTS)
    parser.add_argument("token", nargs="?")
    parser.add_argument("--confirmed-stopped", action="store_true")
    args = parser.parse_args()
    with (ROOT / ".agent-guard").open("a") as guard:
        fcntl.flock(guard, fcntl.LOCK_EX)
        record = json.loads(LOCK.read_text()) if LOCK.exists() else {}
        public = {k:v for k,v in record.items() if k!="digest"}
        if args.command=="review":
            print(json.dumps(public or {"state":"free"}))
            return
        if not args.agent:
            parser.error("An agent name is required")
        if args.command=="start":
            if record:
                raise SystemExit("Busy: "+str(public))
            token=secrets.token_urlsafe(32)
            record=dict(agent=args.agent, started=now(), lease=secrets.token_hex(12), digest=digest(token))
            tmp=LOCK.with_suffix(".tmp")
            tmp.write_text(json.dumps(record))
            os.replace(tmp,LOCK)
            print(token)
            return
        if record.get("agent")!=args.agent:
            raise SystemExit("Owner mismatch or no active lock")
        if args.command=="recover":
            if not args.confirmed_stopped or args.token!=record["lease"]:
                raise SystemExit("Verify the stopped owner and current lease first")
            with (ROOT / ".agent-recovery").open("a") as log:
                print(now(),public,file=log)
        elif not secrets.compare_digest(record["digest"],digest(args.token or "")):
            raise SystemExit("Invalid writer token")
        if args.command!="check":
            LOCK.unlink()
            print("Released")
        else:
            print("Verified", args.agent)

if __name__=="__main__":
    main()
