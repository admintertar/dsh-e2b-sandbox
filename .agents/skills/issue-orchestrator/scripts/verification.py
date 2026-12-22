#!/usr/bin/env python3
"""Serialize real local DSH Desktop acceptance runs across linked worktrees."""

import argparse
import json
import os
import re
import secrets
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import dispatch
from verification_state import (
    CODE, DEFAULT_MAX_MINUTES, FINISHED, GOAL_RESULTS, HELD, METADATA, RUN,
    active_item, deadline_state, goal_results, load, save, stamp, validate_tested_branch,
)


def ledger_path():
    return dispatch.ledger_path().with_name("issue-verification.json")


def enqueue(state, dispatch_state, args):
    outstanding = next((item for item in reversed(state["items"])
                        if item["issue"] == args.issue and item["status"] not in FINISHED), None)
    if outstanding and outstanding.get("run") != args.run:
        raise ValueError("同一 Issue 已有其他执行任务的未完成验收项")
    original = next((run for run in reversed(dispatch_state["runs"])
                     if run["number"] == args.issue), None)
    if (not original or original["run"] != args.run or not original.get("thread")
            or original["phase"] in dispatch.FINISHED):
        raise ValueError("请先核对原开发任务码和执行线程登记")
    branch = dispatch.task_branch(original.get("branch"), args.branch)
    previous = next((item for item in reversed(state["items"])
                     if item["issue"] == args.issue and item["run"] == args.run), None)
    commit = args.commit
    if (not commit and previous and previous.get("branch") == branch
            and previous["status"] in {"queued", "active", "blocked"}):
        # Retrying an enqueue must never silently adopt an untested push.
        commit = previous["commit"]
    if not commit:
        raise ValueError("请用 --commit 提供本次执行分支的 Box 自测提交")
    dispatch.verify_branch(branch, commit)
    # Keep main_at_enqueue as informational metadata for v1 readers only.
    main = subprocess.check_output(["git", "rev-parse", "origin/main"], text=True).strip()
    if previous and previous["status"] in {"queued", "active", "blocked"}:
        if args.code and args.code != previous["code"]:
            raise ValueError("更新排队验收提交时必须沿用原验证码")
        if previous["execution_thread"] != original["thread"]:
            raise ValueError("验收项与原执行会话不一致")
        dispatch.task_branch(branch, previous.get("branch"))
        if previous.get("branch") == branch and previous["commit"] == commit:
            return previous
        if previous["status"] == "queued":
            # Rebind legacy main-only queue entries without changing FIFO position.
            previous.setdefault("commit_history", []).append(
                {"commit": previous["commit"], "main_at_enqueue": previous["main_at_enqueue"],
                 "updated_at": stamp()})
            previous.update(branch=branch, commit=commit, main_at_enqueue=main, updated_at=stamp())
            return previous
        raise ValueError("该任务已有活动或阻塞验收项，不能覆盖提交或重复排队")
    if previous and previous["status"] == "repair_required" and previous["commit"] == commit:
        raise ValueError("返修复验请先在原执行分支推送修复并完成 Box 自测")
    if (previous and previous["status"] == "passed" and previous.get("branch") == branch
            and previous["commit"] == commit
            and (not args.code or args.code == previous["code"])):
        return previous
    code = args.code or "v" + secrets.token_hex(4)
    while not args.code and any(item["code"] == code for item in state["items"]):
        code = "v" + secrets.token_hex(4)
    if any(item["code"] == code for item in state["items"]):
        raise ValueError("验证码已使用，请为新轮次使用新验证码")
    item = {"id": secrets.token_hex(8), "issue": args.issue, "run": args.run,
            "code": code, "cycle": previous["cycle"] + 1 if previous else 1,
            "commit": commit, "main_at_enqueue": main, "branch": branch, "status": "queued",
            "execution_thread": original["thread"], "queued_by": args.owner,
            "queued_at": stamp(), "updated_at": stamp()}
    if previous:
        item["previous_item"] = previous["id"]
        if previous["status"] == "repair_required":
            previous.update(status="superseded", superseded_by=item["id"], updated_at=stamp())
    state["items"].append(item)
    return item


def activate(state, item, args):
    branch = dispatch.task_branch(item.get("branch"), args.tested_branch)
    if args.thread != item["execution_thread"]:
        raise ValueError("本机验收须由原执行会话完成")
    held = active_item(state)
    if held:
        if (held["id"] == item["id"]
                and all(held[field] == getattr(args, field) for field in METADATA)
                and branch == held["tested_branch"]
                and args.max_minutes == held["max_minutes"]
                and [goal.strip() for goal in args.goals.splitlines() if goal.strip()]
                == held["tested_goals"]):
            if args.command == "adopt":
                return record_loaded(item, args)
            dispatch.verify_branch(branch, item["commit"])
            return held
        raise ValueError("本机 Desktop 已被占用，必须先核对并安全收尾")
    if item["status"] != "queued":
        raise ValueError("只有排队项目可以启动验收")
    first = next((candidate for candidate in state["items"] if candidate["status"] == "queued"), None)
    if first is not item:
        raise ValueError("请先验收队首任务")
    if args.max_minutes < 1:
        raise ValueError("单轮验收时限须为正整数分钟")
    goals = [goal.strip() for goal in args.goals.splitlines() if goal.strip()]
    if not goals:
        raise ValueError("至少登记一个来自原 Issue 的验收目标")
    active = dict(item, status="active", stage="preparing", tested_main=item["commit"],
                  tested_branch=branch, max_minutes=args.max_minutes, tested_goals=goals,
                  goal_results=[{"goal": goal, "result": "pending", "evidence": ""}
                                for goal in goals],
                  started_at=stamp(), updated_at=stamp())
    active.update({field: getattr(args, field) for field in METADATA})
    if args.command == "adopt":
        active["adoption_reason"] = args.reason
        record_loaded(active, args)
    else:
        dispatch.verify_branch(branch, item["commit"])
    item.update(active)
    state["validator"] = {"item_id": item["id"], "thread": item["thread"], "updated_at": stamp()}
    return item


def record_loaded(item, args):
    loaded = args.loaded_plugin
    evidence = {"loaded_plugin": loaded, "installed_artifact": args.installed_artifact}
    commit = validate_tested_branch({**item, **evidence})
    dispatch.verify_branch(item["branch"], commit)
    if item["stage"] == "testing" and (
            item["loaded_plugin"] != loaded
            or item["installed_artifact"] != args.installed_artifact):
        raise ValueError("本轮已有加载证据，变更安装版本前请安全结束并重新排队")
    item.update(stage="testing", **evidence, updated_at=stamp())
    return item


def transition(state, args):
    item = next((candidate for candidate in state["items"]
                 if candidate["code"] == args.code and candidate["issue"] == args.issue
                 and candidate["run"] == args.run), None)
    if not item:
        raise ValueError("Issue、原任务码或本轮验证码不匹配")
    if args.command in {"start", "adopt"}:
        return activate(state, item, args)
    if args.command == "loaded":
        if (item["status"] != "active" or active_item(state) is not item
                or args.thread != item["thread"]):
            raise ValueError("只有当前 Desktop 占用的原验收线程可以登记加载版本")
        return record_loaded(item, args)
    target = {"pass": "passed", "fail": "repair_required",
              "inconclusive": "inconclusive", "cancel": "cancelled"}.get(args.command)
    if target and item["status"] == target and item.get("result_thread") == args.thread:
        return item
    if args.command == "cancel" and item["status"] in {"queued", "repair_required"}:
        if (args.thread != args.owner or not args.reason.strip()):
            raise ValueError("排队或返修项取消须由当前调度会话记录原因")
        item.update(status="cancelled", report=args.report, cancellation_reason=args.reason, result_thread=args.thread,
                    desktop_released=True, updated_at=stamp())
        item.setdefault("report_history", []).append(
            {"status": "cancelled", "report": args.report, "reason": args.reason,
             "at": item["updated_at"]})
        return item
    if args.command == "cancel":
        raise ValueError("cancel 只适用于尚未占用 Desktop 的 queued 或 repair_required 项")
    if item["status"] not in HELD or active_item(state) is not item or args.thread != item["thread"]:
        raise ValueError("只有当前 Desktop 占用的原验收线程可以报告结果")
    if args.command == "pass" and item["stage"] != "testing":
        raise ValueError("请先核对并登记本轮实际加载的插件版本")
    if args.command == "pass":
        tested = validate_tested_branch(item)
        dispatch.verify_branch(item["branch"], tested)
    if args.command in {"block", "resume"}:
        deadline = deadline_state(item)
        if deadline["needs_reconciliation"]:
            raise ValueError("无法确认本轮开始时间，请先由调度核实现场")
        if deadline["timed_out"]:
            raise ValueError("本轮已超时，请按现有证据结论并结束，不得续占 Desktop")
    if args.command in {"pass", "fail", "inconclusive"}:
        if len(args.goal_result) != len(item["tested_goals"]):
            raise ValueError("每个已登记目标必须且只能提供一条结论")
        results = []
        for goal, entry in zip(item["tested_goals"], args.goal_result):
            result, separator, evidence = entry.partition(":")
            if not separator or result not in GOAL_RESULTS or not evidence.strip():
                raise ValueError("目标结论格式须为 通过|未通过|未验证:证据")
            results.append({"goal": goal, "result": result, "evidence": evidence.strip()})
        if args.command == "pass" and any(row["result"] != "通过" for row in results):
            raise ValueError("存在未通过或未验证目标时不能登记 pass")
        if args.command == "inconclusive" and (
                not any(row["result"] == "未验证" for row in results)
                or any(row["result"] == "未通过" for row in results)):
            raise ValueError("inconclusive 仅用于无功能失败且至少一项目标未验证的本轮")
        if args.command == "fail" and not any(row["result"] == "未通过" for row in results):
            raise ValueError("fail 至少需要一项目标为未通过；仅有未验证项请使用 inconclusive")
        item["goal_results"] = results
    item.update(report=args.report, updated_at=stamp())
    item.setdefault("report_history", []).append(
        {"status": args.command, "report": args.report, "at": item["updated_at"]})
    if args.command == "block":
        item["status"] = "blocked"
        state["validator"]["updated_at"] = stamp()
    elif args.command == "resume":
        item["status"] = "active"
        state["validator"]["updated_at"] = stamp()
    else:
        item.update(status=target, result_thread=args.thread, desktop_released=True,
                    finished_at=stamp())
        state["validator"] = None
    return item


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("status")
    add = commands.add_parser("enqueue")
    add.add_argument("issue", type=int)
    add.add_argument("--run", required=True)
    add.add_argument("--commit", help="分支 Box 自测通过的完整 SHA，重试同轮时可沿用登记版本")
    add.add_argument("--branch", help="执行会话的远端专属分支，缺省从 dispatch 记录读取")
    add.add_argument("--code", help="公开验证码，缺省随机生成，与真实线程 ID 分离")
    add.add_argument("--owner", required=True, help="登记本项的当前调度会话")
    for name in ("start", "adopt", "loaded", "pass", "fail",
                 "inconclusive", "block", "resume", "cancel"):
        command = commands.add_parser(name)
        command.add_argument("issue", type=int)
        command.add_argument("--run", required=True)
        command.add_argument("--code", required=True)
        command.add_argument("--thread", required=True)
        if name in {"start", "adopt"}:
            for field in METADATA[1:]:
                command.add_argument("--" + field, required=True)
            command.add_argument("--tested-branch", help="本轮计划安装的远端专属分支")
            command.add_argument("--goals", required=True, help="原 Issue 中逐项验收目标，一行一项，不可扩展")
            command.add_argument("--max-minutes", type=int, default=DEFAULT_MAX_MINUTES,
                                 help="本轮最大分钟数，默认30分钟")
        if name in {"pass", "fail", "inconclusive"}:
            command.add_argument("--goal-result", action="append", required=True,
                                 help="逐项结果，格式为通过|未通过|未验证:证据，每项目标一次")
        if name in {"loaded", "adopt"}:
            command.add_argument("--loaded-plugin", required=True,
                                 help="实际安装的完整 SHA 或 分支@完整 SHA")
            command.add_argument("--installed-artifact", required=True,
                                 help="实际安装包 SHA-256 或不可变包标识")
        if name not in {"start", "adopt", "loaded"}:
            command.add_argument("--report", required=True, help="新增验收评论链接或脱敏结论")
        if name in {"cancel"}:
            command.add_argument("--owner", required=True, help="当前调度会话")
            command.add_argument("--reason", required=True)
        if name in {"pass", "fail", "inconclusive", "cancel"}:
            command.add_argument("--desktop-released", action="store_true", required=True,
                                 help="确认本轮测试进程和操作已收尾，可安全交给下一项")
        if name == "adopt":
            command.add_argument("--reason", required=True)
    args = parser.parse_args()
    if (args.command in {"enqueue", "cancel"}
            and (not getattr(args, "owner", None)
                 or os.getenv("CODEX_THREAD_ID", args.owner) != args.owner)):
        parser.error("请使用当前调度会话登记验收队列")
    if hasattr(args, "issue") and args.issue < 1:
        parser.error("Issue 编号必须为正数")
    if hasattr(args, "run") and not RUN.fullmatch(args.run):
        parser.error("原执行任务码须为八位小写十六进制")
    if getattr(args, "code", None) and not CODE.fullmatch(args.code):
        parser.error("公开验证码须为4至32位小写字母、数字或连字符，且以字母开头")
    for field in (*METADATA, "goals", "report", "reason", "installed_artifact", "loaded_plugin"):
        if getattr(args, field, None) is not None and not getattr(args, field).strip():
            parser.error(field + " 不可为空")
    if hasattr(args, "goal_result") and any(not value.strip() for value in args.goal_result):
        parser.error("目标结论不可为空")
    if getattr(args, "loaded_plugin", None) and not re.fullmatch(r"[A-Za-z0-9._:/@=-]{1,200}", args.loaded_plugin):
        parser.error("loaded-plugin 须为可复核的分支或版本标识")
    if getattr(args, "installed_artifact", None) and not re.fullmatch(
            r"[A-Za-z0-9._:+/@=-]{8,200}", args.installed_artifact):
        parser.error("installed-artifact 须为可复核的摘要或不可变包标识")
    path = ledger_path()
    with dispatch.writer_lock(dispatch.ledger_path()):
        original = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
        state = load(path)
        if args.command == "status":
            active = active_item(state)
            if active:
                active = {**active, **deadline_state(active)}
            result = {"validator": state["validator"], "active": active,
                      "active_goal_results": goal_results(active) if active else [],
                      "queue": [item for item in state["items"] if item["status"] == "queued"],
                      "repair_required": [item for item in state["items"] if item["status"] == "repair_required"],
                      "blocked": [item for item in state["items"] if item["status"] == "blocked"],
                      "history": [item for item in state["items"] if item["status"] in FINISHED]}
        else:
            result = (enqueue(state, dispatch.read_state(dispatch.ledger_path()), args)
                      if args.command == "enqueue" else transition(state, args))
        if args.command != "status" or state != original:
            save(path, state)
        print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        sys.exit("Desktop 验收队列错误：" + str(error))
