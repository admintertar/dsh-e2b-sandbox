#!/usr/bin/env python3
"""Keep one local issue dispatch ledger shared by all worktrees of a Git clone."""

import argparse
import json
import os
import secrets
import subprocess
import tempfile
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from verification_state import load as load_verification


EXECUTING = {"reserved", "running"}
INTEGRATING = {"merging", "verifying"}
FINISHED = {"done", "canceled"}
PHASES = EXECUTING | INTEGRATING | FINISHED | {"blocked", "ready"}
DETAILS = ("thread", "branch", "worktree", "commit", "note")


def ledger_path():
    common = subprocess.check_output(
        ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], text=True
    ).rstrip("\n")
    return Path(common) / "issue-orchestrator.json"


@contextmanager
def writer_lock(path):
    # Lock a stable sibling. Atomic replacement changes the ledger's inode.
    with path.with_suffix(".lock").open("a+b") as lock:
        if os.name == "nt":
            import msvcrt

            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl

            fcntl.flock(lock, fcntl.LOCK_EX)
        yield  # Closing the descriptor releases the lock, including on failure.


def read_state(path):
    try:
        state = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {"runs": []}
    if not isinstance(state, dict) or not isinstance(state.get("runs"), list):
        raise ValueError(f"Invalid dispatch ledger: {path}")
    for item in state["runs"]:
        if item["phase"] not in PHASES:
            raise ValueError(f"Unknown dispatch phase in {path}")
    return state


def save_state(path, state):
    temp = tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=path.parent, delete=False
    )
    try:
        with temp:
            json.dump(state, temp, ensure_ascii=False, indent=2)
            temp.flush()
            os.fsync(temp.fileno())
        os.replace(temp.name, path)
    finally:
        Path(temp.name).unlink(missing_ok=True)


def check_acceptance_before_merge(state, args):
    if args.phase != "merging":
        return
    for item in state["items"]:
        if item["status"] in {"active", "blocked"}:
            raise ValueError("本机验收尚未释放 Desktop，请先完成本轮验收再合并")

    current = next(
        (item for item in reversed(state["items"])
         if item.get("issue") == args.number
         and item.get("run") == getattr(args, "run", None)),
        None,
    )
    if not current or current["status"] != "passed":
        raise ValueError("当前任务必须已有通过的 Desktop 验收记录后再合并")


def update(state, args):
    runs = state["runs"]
    current = next((r for r in reversed(runs) if r["number"] == args.number), None)
    if args.command == "reserve":
        if current and current["phase"] not in FINISHED:
            raise ValueError(f"Issue #{args.number} already has run {current['run']}")
        run = secrets.token_hex(4)
        while any(r["run"] == run for r in runs):
            run = secrets.token_hex(4)
        current = {"number": args.number, "run": run}
        runs.append(current)
    else:
        if not current or current["run"] != args.run or current["phase"] in FINISHED:
            raise ValueError(f"No active run {args.run} for issue #{args.number}")
        for field in DETAILS:
            value = getattr(args, field)
            if value is not None:
                current[field] = value

    others = [r for r in runs if r is not current]
    if args.limit is not None:
        state["limit"] = args.limit
    if args.phase in EXECUTING:
        limit = state["limit"]
        occupied = sum(r["phase"] in EXECUTING for r in others)
        if current.get("phase") not in EXECUTING and occupied >= limit:
            raise ValueError(f"Execution limit reached: {limit}")
    if args.phase in INTEGRATING and any(r["phase"] in INTEGRATING for r in others):
        raise ValueError("Another issue is being merged or verified")
    current["phase"] = args.phase
    current["updated_at"] = datetime.now(timezone.utc).isoformat()
    return current


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("status")
    reserve = commands.add_parser("reserve")
    reserve.add_argument("number", type=int)
    reserve.add_argument("--limit", type=int, required=True)
    reserve.set_defaults(phase="reserved")
    record = commands.add_parser("record")
    record.add_argument("number", type=int)
    record.add_argument("--run", required=True)
    record.add_argument("--phase", choices=sorted(PHASES), required=True)
    record.add_argument("--limit", type=int, help="Set the current batch's concurrency limit")
    for field in DETAILS:
        record.add_argument(f"--{field}")
    args = parser.parse_args()
    if args.command != "status" and (args.number < 1 or (args.limit is not None and args.limit < 1)):
        parser.error("Issue number and limit must be positive integers")

    try:
        path = ledger_path()
        if args.command == "status":
            result = read_state(path)
        else:
            with writer_lock(path):
                state = read_state(path)
                if args.command == "record":
                    check_acceptance_before_merge(
                        load_verification(path.with_name("issue-verification.json")), args)
                result = update(state, args)
                save_state(path, state)
        print(json.dumps(result, ensure_ascii=False))
    except (OSError, subprocess.CalledProcessError, ValueError, KeyError, TypeError) as error:
        parser.exit(1, f"Dispatch error: {error}\n")


if __name__ == "__main__":
    main()
