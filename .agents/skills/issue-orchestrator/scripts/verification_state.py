"""Read and validate the shared Desktop acceptance ledger."""

import json
import os
import re
import secrets
from datetime import datetime, timedelta, timezone


HELD = {"active", "blocked"}
FINISHED = {"passed", "inconclusive", "cancelled", "superseded"}
STATUSES = HELD | FINISHED | {"queued", "repair_required"}
GOAL_RESULTS = {"通过", "未通过", "未验证"}
CODE = re.compile(r"[a-z][a-z0-9-]{3,31}")
RUN = re.compile(r"[0-9a-f]{8}")
SHA = re.compile(r"(?:[0-9a-f]{40}|[0-9a-f]{64})")
METADATA = ("thread", "host", "session", "worktree")
DEFAULT_MAX_MINUTES = 30


def stamp():
    return datetime.now(timezone.utc).isoformat()


def parse_stamp(value):
    try:
        parsed = datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None
    return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed


def migrate_legacy_item(item):
    """Keep pre-contract Desktop reservations recoverable for orderly closeout."""
    if item.get("status") in HELD:
        item.setdefault("max_minutes", DEFAULT_MAX_MINUTES)
        item.setdefault("tested_goals", ["Legacy acceptance plan. See the linked Issue report."])


def deadline_state(item, now=None):
    started = parse_stamp(item.get("started_at"))
    if started is None:
        return {"elapsed_minutes": None, "deadline_at": None, "timed_out": None,
                "needs_reconciliation": True}
    now = now or datetime.now(timezone.utc)
    elapsed = max(0, int((now - started).total_seconds() // 60))
    deadline = started + timedelta(minutes=item.get("max_minutes", DEFAULT_MAX_MINUTES))
    return {"elapsed_minutes": elapsed, "deadline_at": deadline.isoformat(),
            "timed_out": now >= deadline, "needs_reconciliation": False}


def goal_results(item):
    saved = item.get("goal_results")
    if isinstance(saved, list) and len(saved) == len(item["tested_goals"]):
        return saved
    return [
        {"goal": goal, "result": "pending", "evidence": ""}
        for goal in item["tested_goals"]
    ]


def save(path, state):
    temp = path.with_name(path.name + "." + secrets.token_hex(6) + ".tmp")
    try:
        with temp.open("w", encoding="utf-8") as handle:
            json.dump(state, handle, ensure_ascii=False, indent=2)
            handle.flush()
            os.fsync(handle.fileno())
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def active_item(state):
    return next((item for item in state["items"] if item["status"] in HELD), None)


def validate_tested_branch(item):
    """Check new evidence at the point of use, keeping historical rows readable."""
    branch = item.get("branch")
    commit = item["commit"]
    # The v1 ledger stores the tested SHA in tested_main even for branch tests.
    if (not branch or item.get("tested_branch") != branch or item.get("tested_main") != commit
            or item.get("thread") != item["execution_thread"]):
        raise ValueError("验收必须使用原执行会话和入队分支版本")
    if item.get("loaded_plugin") not in {commit, branch + "@" + commit}:
        raise ValueError("Desktop 实际加载版本须匹配入队的 Box 完整提交 SHA")
    if not item.get("installed_artifact"):
        raise ValueError("请核对实际安装包摘要")
    return commit


def load(path):
    try:
        state = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {"version": 1, "validator": None, "items": []}
    except json.JSONDecodeError as error:
        raise ValueError("本机验收队列台账损坏，保留 Desktop 现场并核对") from error
    if (not isinstance(state, dict) or state.get("version") != 1
            or not isinstance(state.get("items"), list) or "validator" not in state):
        raise ValueError("本机验收队列台账格式异常")
    ids, codes, pending = set(), set(), set()
    for item in state["items"]:
        if (not isinstance(item, dict) or not re.fullmatch(r"[0-9a-f]{16}", item.get("id", ""))
                or type(item.get("issue")) is not int or item["issue"] < 1
                or not RUN.fullmatch(item.get("run", ""))
                or not CODE.fullmatch(item.get("code", ""))
                or item.get("status") not in STATUSES
                or type(item.get("cycle")) is not int or item["cycle"] < 1
                or not SHA.fullmatch(item.get("commit", ""))
                or not SHA.fullmatch(item.get("main_at_enqueue", ""))
                or not item.get("execution_thread")
                or not item.get("queued_at") or not item.get("updated_at")):
            raise ValueError("本机验收项格式异常")
        migrate_legacy_item(item)
        if item["id"] in ids or item["code"] in codes:
            raise ValueError("本机验收队列存在重复项目或验证码")
        ids.add(item["id"])
        codes.add(item["code"])
        if item["status"] not in FINISHED:
            if item["issue"] in pending:
                raise ValueError("同一 Issue 存在多个未完成验收轮次")
            pending.add(item["issue"])
        if item.get("goal_results") is not None:
            saved_results = item["goal_results"]
            goals = item.get("tested_goals", [])
            if (not isinstance(saved_results, list) or not isinstance(goals, list)
                    or len(saved_results) != len(goals)
                    or any(not isinstance(row, dict) or row.get("goal") != goal
                           or row.get("result") not in (GOAL_RESULTS | {"pending"})
                           or not isinstance(row.get("evidence"), str)
                           or (row.get("result") in GOAL_RESULTS and not row["evidence"].strip())
                           or (row.get("result") == "pending" and item["status"] not in HELD)
                           for row, goal in zip(saved_results, goals))):
                raise ValueError("验收逐项目标结果与登记范围不一致")
        if item["status"] in HELD and (not SHA.fullmatch(item.get("tested_main", ""))
                or item.get("stage") not in {"preparing", "testing"}
                or any(not item.get(field) for field in METADATA)):
            raise ValueError("Desktop 占用缺少真实线程或测试版本")
        if item["status"] in HELD and (type(item.get("max_minutes")) is not int
                or item["max_minutes"] < 1):
            raise ValueError("Desktop 验收缺少有效的本轮最长时限")
        if item["status"] in HELD and (not isinstance(item.get("tested_goals"), list)
                or not item["tested_goals"]
                or any(not isinstance(goal, str) or not goal.strip() for goal in item["tested_goals"])):
            raise ValueError("Desktop 验收缺少有效的逐项目标")
        if item.get("stage") == "testing" and (
                not item.get("loaded_plugin") or not item.get("installed_artifact")
                or (not item.get("tested_branch") and item["loaded_plugin"] != item.get("tested_main"))):
            raise ValueError("Desktop 实际加载版本与测试版本不一致")
    held = [item for item in state["items"] if item["status"] in HELD]
    validator = state["validator"]
    if len(held) > 1:
        raise ValueError("发现多个 Desktop 占用，保留现场并核对")
    if held:
        if (not isinstance(validator, dict) or validator.get("item_id") != held[0]["id"]
                or validator.get("thread") != held[0]["thread"]):
            raise ValueError("Desktop 唯一占用与验收线程绑定不一致")
    elif validator is not None:
        raise ValueError("Desktop 验收线程绑定缺少占用项目")
    return state
