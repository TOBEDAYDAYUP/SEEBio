"""Refresh a private, disposable snapshot. Default to dry-run; never edit the developer checkout."""
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import shutil
import subprocess
import sys
import time

from quality import check, inspect

REMOTE = "https://github.com/TOBEDAYDAYUP/SEEBio.git"
HERE = Path(__file__).resolve().parent
TASKS = {"fda": ("refresh-public.py", "--fda-only"), "prices": ("daily.py",),
         "trials": ("refresh-trials.py",), "filings": ("filings.py",)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", choices=TASKS)
    parser.add_argument("--publish", action="store_true")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="seebio-refresh-") as tmp:
        root = Path(tmp)
        db = root / "database"
        scripts = root / "scripts"

        def git(*args):
            return subprocess.check_output(["git", *args], cwd=root, text=True, timeout=240).strip()

        git("clone", "--no-checkout", "--depth=1", "--branch=main", REMOTE, ".")
        # Only extract the tracked databases. Never execute code from the remote checkout.
        git("read-tree", "HEAD")
        git("restore", "--source=HEAD", "--worktree", "--", "database")
        scripts.mkdir()
        task, *flags = TASKS[args.source]
        shutil.copyfile(HERE/task, scripts/task)
        before = inspect(db)
        subprocess.run([sys.executable, str(scripts/task), *flags], cwd=root, check=True, timeout=1800)
        after = inspect(db)
        print("Before", before, "After", after, flush=True)
        check(before, after)
        if not args.publish:
            return
        git("add", "-u", "--", "database")
        if not git("diff", "--cached", "--name-only"):
            print("No changes")
            return
        git("-c", "user.name=TOBEDAYDAYUP", "-c",
            "user.email=166082595+TOBEDAYDAYUP@users.noreply.github.com",
            "commit", "-m", f"Refresh validated {args.source} data")
        git("push", "origin", "HEAD:main")
        sha = git("rev-parse", "HEAD")
        for _ in range(18):
            status = subprocess.check_output(["gh", "api",
                f"repos/TOBEDAYDAYUP/SEEBio/commits/{sha}/status",
                "--jq", '[.statuses[] | select(.context=="Vercel")][0].state // "pending"'],
                cwd=root, text=True, timeout=30).strip()
            if status == "success":
                print("Deployed", sha)
                return
            if status in ("failure","error"):
                break
            time.sleep(15)
        raise RuntimeError(f"Deployment unconfirmed: {sha}")


if __name__ == "__main__":
    main()
