#!/usr/bin/env python3
"""Keep one local issue dispatch ledger shared by all worktrees of a Git clone."""

import argparse
import json
import os
import re
import secrets
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

sys.dont_write_bytecode = True
from verification_state import SHA, active_item, load as load_verification, validate_tested_branch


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


def task_branch(branch, requested=None):
    if not branch or branch in {"main", "HEAD"} or branch.startswith(("-", "origin/", "refs/")):
        raise ValueError("请在调度台账登记执行会话自己的专属分支")
    if requested and requested != branch:
        raise ValueError("分支与原执行会话的专属分支不一致")
    return branch


def branch_head(branch):
    """Resolve exactly the requested remote branch, independently of main."""
    source = "refs/heads/" + branch
    ref = "refs/remotes/origin/" + branch
    subprocess.run(["git", "check-ref-format", source], check=True)
    subprocess.run(["git", "fetch", "--no-tags", "--no-write-fetch-head", "origin",
                    f"+{source}:{ref}"], check=True, capture_output=True)
    return subprocess.check_output(
        ["git", "rev-parse", "--verify", ref + "^{commit}"], text=True
    ).strip()


def verify_branch(branch, tested):
    """Reuse evidence only for the tested tree or subsequent development notes."""
    if not tested or not SHA.fullmatch(tested):
        raise ValueError("请核实执行分支上的已测提交")
    head = branch_head(branch)
    if head == tested:
        return head
    subprocess.run(["git", "merge-base", "--is-ancestor", tested, head], check=True)
    paths = subprocess.check_output(
        ["git", "diff", "--no-renames", "--name-only", "-z", tested, head, "--"]
    )
    if any(not re.fullmatch(rb"docs/development/[^/]+\.md", path)
           for path in paths.split(b"\0") if path):
        raise ValueError("执行分支内容已变化，请在原分支重新自测并验收")
    return head


def check_pr(path, state, args):
    """Check the same evidence before opening a PR and again before merging it."""
    run = next((row for row in reversed(state["runs"]) if row["number"] == args.number), None)
    if not run or run["run"] != args.run or run["phase"] in FINISHED:
        raise ValueError("请核对当前 Issue 和执行任务码")
    branch = task_branch(run.get("branch"))
    verification = load_verification(path.with_name("issue-verification.json"))
    if args.command == "record" and active_item(verification):
        raise ValueError("本机验收尚未释放 Desktop，请先完成本轮验收再合并")
    current = next(
        (item for item in reversed(verification["items"])
         if item["issue"] == run["number"] and item["run"] == run["run"]),
        None,
    )
    if (not current or current["status"] != "passed" or not current.get("goal_results")
            or any(goal["result"] != "通过" for goal in current["goal_results"])):
        raise ValueError("请先由原执行会话完成本轮分支验收并取得通过记录")
    if (current.get("branch") != branch or current.get("execution_thread") != run.get("thread")
            or current.get("stage") != "testing" or not current.get("desktop_released")):
        raise ValueError("验收记录与执行分支、会话或 Desktop 释放状态不一致")
    head = verify_branch(branch, validate_tested_branch(current))
    if args.commit and args.commit != head:
        raise ValueError("PR head 与当前远端执行分支不一致，请重新核对")
    return {"branch": branch, "commit": head}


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
        if args.branch is not None:
            task_branch(args.branch, current.get("branch"))
        if (current["phase"] != "reserved" and args.thread is not None
                and current.get("thread") and args.thread != current["thread"]):
            raise ValueError("请保留原执行会话登记")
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
    preflight = commands.add_parser("check-pr", help="只读核对分支验收与当前远端版本")
    preflight.add_argument("number", type=int)
    preflight.add_argument("--run", required=True)
    preflight.add_argument("--commit", help="可选的 PR head 完整 SHA")
    preflight.set_defaults(limit=None)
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
                if args.command == "check-pr":
                    result = check_pr(path, state, args)
                else:
                    if args.phase == "merging":
                        args.commit = check_pr(path, state, args)["commit"]
                    result = update(state, args)
                    save_state(path, state)
        print(json.dumps(result, ensure_ascii=False))
    except (OSError, subprocess.CalledProcessError, ValueError, KeyError, TypeError) as error:
        parser.exit(1, f"Dispatch error: {error}\n")


if __name__ == "__main__":
    main()
