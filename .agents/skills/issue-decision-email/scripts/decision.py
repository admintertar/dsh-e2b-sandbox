#!/usr/bin/env python3
"""Keep decision email IDs and Gmail thread mappings in the local Git ledger."""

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


ACTIVE = {"prepared", "awaiting", "reply_received", "needs_clarification"}
TERMINAL = {"applied", "cancelled", "superseded"}


def ledger_path():
    common = subprocess.check_output(
        ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], text=True
    ).rstrip("\n")
    return Path(common) / "issue-decisions.json"


@contextmanager
def lock(path):
    with path.with_suffix(".lock").open("a+b") as handle:
        if os.name == "nt":
            import msvcrt

            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl

            fcntl.flock(handle, fcntl.LOCK_EX)
        yield


def load(path):
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {"decisions": []}
    if not isinstance(value, dict) or not isinstance(value.get("decisions"), list):
        raise ValueError("本地决策登记表格式异常")
    return value


def save(path, value):
    temp = tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False)
    try:
        with temp:
            json.dump(value, temp, ensure_ascii=False, indent=2)
            temp.flush()
            os.fsync(temp.fileno())
        os.replace(temp.name, path)
    finally:
        Path(temp.name).unlink(missing_ok=True)


def stamp():
    return datetime.now(timezone.utc).isoformat()


def configured_recipient():
    result = subprocess.run(
        ["git", "config", "--local", "--get", "issueDecision.recipient"],
        capture_output=True,
        text=True,
        check=False,
    )
    recipient = result.stdout.strip()
    if result.returncode != 0 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", recipient):
        raise ValueError("缺少有效的仓库本地 issueDecision.recipient 配置")
    return recipient


def run(state, args):
    entries = state["decisions"]
    if args.command == "list":
        if args.active:
            return [entry for entry in entries if entry["status"] in ACTIVE]
        return entries
    if args.command == "create":
        for entry in entries:
            if entry["issue"] == args.issue and entry["run"] == args.run and entry["status"] in ACTIVE:
                raise ValueError(f"本任务已有活动决策 {entry['id']}")
        prefix = datetime.now(timezone.utc).strftime("%Y%m%d")
        sequence = 1 + sum(
            1 for entry in entries
            if entry["issue"] == args.issue
            and entry["id"].startswith(f"E2B-ISSUE-{args.issue}-{prefix}-")
        )
        decision_id = f"E2B-ISSUE-{args.issue}-{prefix}-{sequence:02d}-{secrets.token_hex(2)}"
        entry = {
            "id": decision_id,
            "issue": args.issue,
            "run": args.run,
            "recipient": args.recipient,
            "options": args.option,
            "recommended": args.recommended,
            "status": "prepared",
            "created_at": stamp(),
            "reply_message_ids": [],
        }
        entries.append(entry)
        return entry

    decision = next((item for item in entries if item["id"] == args.id), None)
    if not decision:
        raise ValueError("未知决策编号")
    if args.command == "show":
        return decision
    if decision["status"] in TERMINAL:
        raise ValueError("该决策已经结束，迟到邮件只可记入会话，不可覆盖")
    if args.command == "sent":
        if decision["status"] != "prepared" or not args.thread or not args.message:
            raise ValueError("仅可为准备中的决策登记首次发送结果")
        if any(entry.get("thread_id") == args.thread for entry in entries):
            raise ValueError("Gmail 线程已绑定到其他决策")
        decision.update(thread_id=args.thread, initial_message_id=args.message,
                        sent_at=stamp(), status="awaiting")
    elif args.command == "reply":
        if decision["status"] not in ACTIVE or not decision.get("thread_id"):
            raise ValueError("决策不在等待答复")
        if args.thread != decision["thread_id"]:
            raise ValueError("Gmail 线程不属于该决策")
        if any(
            args.message == entry.get("initial_message_id")
            or args.message in entry.get("reply_message_ids", [])
            or any(
                args.message == event["message_id"]
                for event in entry.get("reply_events", [])
            )
            for entry in entries
        ):
            raise ValueError("该 Gmail 消息 ID 已被使用")
        if args.sender.strip().lower() != decision["recipient"].lower():
            raise ValueError("回复发件人不是指定用户邮箱")
        if args.decision != decision["id"]:
            raise ValueError("回复缺少匹配的完整决策编号")
        if args.option not in decision["options"]:
            raise ValueError("回复选项不在本决策选项中")
        if decision["status"] == "needs_clarification":
            decision["conflicting_options"] = sorted(
                set(decision.get("conflicting_options", [])) | {args.option}
            )
            decision["reply_received_at"] = stamp()
            decision["reply_message_ids"].append(args.message)
            decision.setdefault("reply_events", []).append(
                {
                    "message_id": args.message,
                    "received_at": decision["reply_received_at"],
                    "sender": args.sender,
                    "option": args.option,
                }
            )
            decision["updated_at"] = stamp()
            return decision
        prior = decision.get("selected_option")
        if prior and prior != args.option:
            decision["conflicting_options"] = sorted({prior, args.option})
            decision["status"] = "needs_clarification"
            decision.pop("selected_option", None)
        elif not prior:
            decision["selected_option"] = args.option
            decision["status"] = "reply_received"
        decision["reply_received_at"] = stamp()
        decision["reply_message_ids"].append(args.message)
        decision.setdefault("reply_events", []).append(
            {
                "message_id": args.message,
                "received_at": decision["reply_received_at"],
                "sender": args.sender,
                "option": args.option,
            }
        )
    elif args.command == "resolve":
        if decision["status"] != "needs_clarification":
            raise ValueError("仅可解决等待用户澄清的冲突决策")
        if args.option not in decision["options"]:
            raise ValueError("最终选项不在本决策选项中")
        decision["selected_option"] = args.option
        decision["status"] = "reply_received"
        decision["resolution_source"] = "current_conversation"
        decision["resolved_at"] = stamp()
    else:
        if args.status == "applied" and decision["status"] not in {"reply_received"}:
            raise ValueError("只有确认单一有效选择后才能标为 applied")
        decision["status"] = args.status
        decision["closed_at"] = stamp()
    decision["updated_at"] = stamp()
    return decision


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    list_command = commands.add_parser("list")
    list_command.add_argument("--active", action="store_true", help="仅列出仍待处理的决策")
    create = commands.add_parser("create")
    create.add_argument("--issue", required=True, type=int)
    create.add_argument("--run", required=True)
    create.add_argument("--recipient", required=True)
    create.add_argument("--option", action="append", required=True, help="选项字母，例如 A")
    create.add_argument("--recommended", required=True)
    for name in ("show", "sent", "reply", "resolve", "close"):
        command = commands.add_parser(name)
        command.add_argument("id")
        if name == "sent":
            command.add_argument("--thread", required=True)
            command.add_argument("--message", required=True)
        if name == "reply":
            command.add_argument("--thread", required=True)
            command.add_argument("--message", required=True)
            command.add_argument("--sender", required=True)
            command.add_argument("--decision", required=True)
            command.add_argument("--option", required=True)
        if name == "resolve":
            command.add_argument("--option", required=True)
        if name == "close":
            command.add_argument("--status", required=True, choices=sorted(TERMINAL))
    args = parser.parse_args()
    if args.command not in {"list", "create", "show"} and not re.fullmatch(
        r"E2B-ISSUE-[0-9]+-[0-9]{8}-[0-9]{2}-[0-9a-f]{4}", args.id
    ):
        parser.error("请提供完整的决策编号")
    if args.command == "create":
        if (args.issue <= 0 or not re.fullmatch(r"[0-9a-f]{8}", args.run)
                or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", args.recipient)):
            parser.error("需要正数 Issue、八位小写十六进制任务码和有效收件人")
        if len(set(args.option)) != len(args.option) or args.recommended not in args.option:
            parser.error("决策选项不可重复，推荐项必须属于选项列表")
    if args.command == "reply" and not re.fullmatch(r"[A-Za-z0-9_-]+", args.message):
        parser.error("Gmail message ID 格式无效")
    if args.command == "create":
        configured = configured_recipient()
        if args.recipient.lower() != configured.lower():
            parser.error("--recipient 必须与仓库本地 issueDecision.recipient 配置一致")
        args.recipient = configured
    elif args.command in {"sent", "reply"}:
        args.recipient = configured_recipient()
    path = ledger_path()
    with lock(path):
        state = load(path)
        result = run(state, args)
        if args.command not in {"list", "show"}:
            save(path, state)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        sys.exit(f"决策邮件登记错误：{error}")
