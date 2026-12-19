#!/usr/bin/env python3
"""Persist heartbeat ownership and recovery decisions alongside Issue dispatches."""

import argparse
import json
import os
import secrets
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "issue-orchestrator" / "scripts"))
import dispatch


# After the third attempt allow one final observation window before escalation.
BACKOFF = (15, 30, 60)
OBSERVATIONS = ("active", "advanced", "waiting", "unknown", "interrupted", "attention")


def alert(watch, reason):
    notices = watch.setdefault("notified", [])
    if reason in notices:
        return {"action": "hold", "reason": reason}
    notices.append(reason)
    return {"action": "notify", "reason": reason}


def observe(run, observed, now):
    watch = run.setdefault("watch", {})
    watch.update(last_check=now.isoformat(), observation=observed)
    if "pending" in watch and observed not in {"unknown", "attention"}:
        return {"action": "reconcile", "token": watch["pending"]}
    if observed == "advanced":
        run["watch"] = {"last_check": now.isoformat(), "observation": observed}
        return {"action": "recovered" if watch.get("notified") else "hold"}
    if observed == "unknown":
        since = watch.setdefault("unknown_since", now.isoformat())
        if now - datetime.fromisoformat(since) >= timedelta(minutes=15):
            return alert(watch, "unreachable")
        return {"action": "recheck"}
    watch.pop("unknown_since", None)
    if observed == "attention":
        return alert(watch, "attention")
    if observed != "interrupted" or run["phase"] != "running":
        return {"action": "hold"}
    if "attention" in watch.get("notified", []):
        return {"action": "hold", "reason": "attention"}
    if "retry_at" in watch and now < datetime.fromisoformat(watch["retry_at"]):
        return {"action": "hold", "until": watch["retry_at"]}
    attempts = watch.get("attempts", 0)
    if attempts >= len(BACKOFF):
        return alert(watch, "exhausted")
    token = secrets.token_hex(8)
    watch.update(
        pending=token,
        attempts=attempts + 1,
        requested_at=now.isoformat(),
        retry_at=(now + timedelta(minutes=BACKOFF[attempts])).isoformat(),
    )
    return {"action": "send", "token": token, "attempt": attempts + 1}


def update(state, args, now):
    control = state.get("watchdog", {})
    same = control.get("owner") == args.owner and control.get("automation") == args.automation
    if args.command == "bind":
        issues = sorted(set(args.issues))
        if min(issues) <= 0:
            raise ValueError("Issue 编号必须为正数")
        if control.get("active") and (not same or control["issues"] != issues):
            raise ValueError("已有活动巡查，请核实调度会话与范围")
        if any(r.get("thread") == args.owner for r in state["runs"]):
            raise ValueError("执行会话不能接管巡查")
        state["watchdog"] = {
            "owner": args.owner, "automation": args.automation, "issues": issues, "active": True
        }
        return state["watchdog"]
    if not same:
        raise ValueError("调度会话或心跳标识不匹配")
    if args.command == "pause":
        control["active"] = False
        return control
    if not control["active"]:
        raise ValueError("巡查已暂停")
    run = next((r for r in state["runs"] if r["run"] == args.run), None)
    if (not run or run["number"] not in control["issues"] or run["phase"] in dispatch.FINISHED
            or run.get("thread") != args.thread or not args.thread or args.thread == args.owner):
        raise ValueError("请核实任务范围、执行会话与交付阶段")
    if args.command == "observe":
        return observe(run, args.state, now)
    watch = run.get("watch", {})
    if watch.get("pending") != args.token:
        raise ValueError("该次恢复已处理或标识不匹配")
    del watch["pending"]
    watch["outcome"] = args.outcome
    return {"action": "recorded", "attempts": watch["attempts"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("bind", "pause", "observe", "resolve"):
        command = commands.add_parser(name)
        command.add_argument("--owner", required=True)
        command.add_argument("--automation", required=True)
        if name == "bind":
            command.add_argument("--issues", nargs="+", required=True, type=int)
        if name in ("observe", "resolve"):
            command.add_argument("--run", required=True)
            command.add_argument("--thread", required=True)
        if name == "observe":
            command.add_argument("--state", required=True, choices=OBSERVATIONS)
        if name == "resolve":
            command.add_argument("--token", required=True)
            command.add_argument("--outcome", required=True, choices=("accepted", "failed"))
    args = parser.parse_args()
    if not args.owner or not args.automation or os.getenv("CODEX_THREAD_ID", args.owner) != args.owner:
        sys.exit("请使用当前调度会话与对应心跳的真实标识")
    path = dispatch.ledger_path()
    with dispatch.writer_lock(path):
        state = dispatch.read_state(path)
        result = update(state, args, datetime.now(timezone.utc))
        dispatch.save_state(path, state)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        sys.exit(f"Watchdog error: {error}")
