#!/usr/bin/env python3
"""Exercise Desktop acceptance bookkeeping without touching a real ledger."""

import copy
import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import verification


COMMIT = "1" * 40
RUN = "1234abcd"
GOALS = ["实时输出与失败反馈", "并发命令与单项停止"]


class VerificationTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="e2b-verification-test-")
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.path = self.directory / "issue-verification.json"
        self.state = {"version": 1, "validator": None, "items": []}
        self.dispatch_state = {"runs": [{
            "number": 2, "run": RUN, "thread": "execution-thread", "phase": "ready",
        }]}
        self.addCleanup(patch.stopall)
        patch.object(verification.dispatch, "ledger_path",
                     return_value=self.directory / "issue-orchestrator.json").start()
        patch.object(verification, "merged_commit",
                     side_effect=lambda value: (value, COMMIT)).start()
        patch.object(verification.subprocess, "run", return_value=None).start()
        patch.object(verification.subprocess, "check_output",
                     side_effect=AssertionError("A test attempted to invoke Git")).start()

    def enqueue(self):
        args = SimpleNamespace(issue=2, run=RUN, commit=COMMIT,
                               code="vtestone", owner="scheduler-thread")
        return verification.enqueue(self.state, self.dispatch_state, args)

    def enqueue_issue(self, issue, run, code):
        self.dispatch_state["runs"].append({
            "number": issue, "run": run, "thread": "next-execution", "phase": "ready",
        })
        return verification.enqueue(
            self.state, self.dispatch_state,
            SimpleNamespace(issue=issue, run=run, commit=COMMIT,
                             code=code, owner="scheduler-thread"),
        )

    def args(self, command, **overrides):
        values = {
            "command": command, "issue": 2, "run": RUN, "code": "vtestone",
            "thread": "acceptance-thread", "host": "isolated-test",
            "session": "isolated-session", "worktree": str(self.directory),
            "tested_main": COMMIT, "goals": "\n".join(GOALS), "max_minutes": 30,
            "loaded_plugin": COMMIT, "installed_artifact": "sha256:" + "2" * 64,
            "report": "Isolated acceptance report", "owner": "scheduler-thread",
            "reason": "Isolated cancellation", "desktop_released": True,
            "goal_result": ["通过:已观察到实时输出", "通过:已观察到独立停止"],
        }
        values.update(overrides)
        return SimpleNamespace(**values)

    def start(self):
        self.enqueue()
        return verification.transition(self.state, self.args("start"))

    def reload(self):
        verification.save(self.path, self.state)
        self.state = verification.load(self.path)
        return self.state["items"][-1]

    def test_start_save_load_loaded_pass(self):
        item = self.start()
        self.assertEqual(item["stage"], "preparing")
        self.assertEqual([row["result"] for row in item["goal_results"]],
                         ["pending", "pending"])
        item = self.reload()
        self.assertEqual(item["tested_goals"], GOALS)
        self.assertEqual(self.state["validator"]["thread"], "acceptance-thread")
        verification.transition(self.state, self.args("loaded"))
        item = self.reload()
        self.assertEqual(item["stage"], "testing")
        verification.transition(self.state, self.args("pass"))
        item = self.reload()
        self.assertEqual(item["status"], "passed")
        self.assertTrue(item["desktop_released"])
        self.assertIsNone(self.state["validator"])
        self.assertEqual([row["result"] for row in item["goal_results"]],
                         ["通过", "通过"])

    def test_queue_keeps_fifo_items_while_only_one_can_hold_desktop(self):
        self.enqueue()
        next_run = "abcd5678"
        self.dispatch_state["runs"].append({
            "number": 3, "run": next_run, "thread": "next-execution", "phase": "ready",
        })
        args = SimpleNamespace(issue=3, run=next_run, commit=COMMIT,
                               code="vtesttwo", owner="scheduler-thread")
        verification.enqueue(self.state, self.dispatch_state, args)
        self.assertEqual([item["issue"] for item in self.state["items"]], [2, 3])
        self.start()
        second = self.state["items"][1]
        with self.assertRaisesRegex(ValueError, "Desktop 已被占用"):
            verification.transition(self.state, self.args(
                "start", issue=3, run=next_run, code="vtesttwo", thread="next-acceptance"))
        self.assertEqual(second["status"], "queued")

    def test_queued_item_can_refresh_after_execution_syncs_latest_main(self):
        item = self.enqueue()
        new_commit = "3" * 40
        verification.merged_commit.side_effect = lambda value: (value, new_commit)
        args = SimpleNamespace(issue=2, run=RUN, commit=new_commit,
                               code="vtestone", owner="scheduler-thread")
        refreshed = verification.enqueue(self.state, self.dispatch_state, args)
        self.assertIs(refreshed, item)
        self.assertEqual(refreshed["status"], "queued")
        self.assertEqual(refreshed["commit"], new_commit)
        self.assertEqual(len(refreshed["commit_history"]), 1)
        accepted = verification.transition(
            self.state, self.args("start", tested_main=new_commit))
        self.assertEqual(accepted["status"], "active")

    def test_old_commit_cannot_refresh_queue_main_after_other_merge(self):
        item = self.enqueue()
        original = copy.deepcopy(self.state)
        next_main = "5" * 40
        verification.merged_commit.side_effect = lambda value: (value, next_main)
        with self.assertRaisesRegex(ValueError, "旧提交不能刷新"):
            verification.enqueue(
                self.state, self.dispatch_state,
                SimpleNamespace(issue=2, run=RUN, commit=COMMIT,
                                code=item["code"], owner="scheduler-thread"))
        self.assertEqual(self.state, original)

    def test_old_commit_cannot_enter_new_queue(self):
        verification.merged_commit.side_effect = lambda value: (value, "5" * 40)
        with self.assertRaisesRegex(ValueError, "最新 main 完整 SHA"):
            self.enqueue()
        self.assertEqual(self.state["items"], [])

    def test_merge_gate_distinguishes_desktop_occupancy_from_other_queue(self):
        item = self.enqueue()
        current = self.enqueue_issue(3, "abcd5678", "vtesttwo")
        current["status"] = "passed"
        args = SimpleNamespace(phase="merging", number=3, run="abcd5678")
        for status in ("active", "blocked"):
            with self.subTest(status=status):
                item["status"] = status
                with self.assertRaises(ValueError):
                    verification.dispatch.check_acceptance_before_merge(self.state, args)
        for status in ("queued", "passed", "inconclusive", "repair_required", "cancelled"):
            with self.subTest(status=status):
                item["status"] = status
                verification.dispatch.check_acceptance_before_merge(self.state, args)

    def test_current_merge_requires_passed_acceptance(self):
        item = self.enqueue()
        args = SimpleNamespace(phase="merging", number=2, run=RUN)
        for status in ("queued", "active", "blocked", "repair_required", "inconclusive", "cancelled"):
            with self.subTest(status=status):
                item["status"] = status
                with self.assertRaises(ValueError):
                    verification.dispatch.check_acceptance_before_merge(self.state, args)
        item["status"] = "passed"
        verification.dispatch.check_acceptance_before_merge(self.state, args)

    def test_merge_requires_a_matching_acceptance_record(self):
        self.enqueue()
        args = SimpleNamespace(phase="merging", number=3, run="abcd5678")
        with self.assertRaisesRegex(ValueError, "通过"):
            verification.dispatch.check_acceptance_before_merge(self.state, args)

    def test_dispatch_checks_acceptance_under_shared_lock(self):
        self.start()
        self.enqueue_issue(3, "abcd5678", "vtesttwo")["status"] = "passed"
        verification.save(self.path, self.state)
        dispatch_state = {"limit": 3, "runs": [
            {"number": 3, "run": "abcd5678", "phase": "ready"},
        ]}
        dispatch_path = self.directory / "issue-orchestrator.json"
        verification.dispatch.save_state(dispatch_path, dispatch_state)
        command = ["dispatch.py", "record", "3", "--run", "abcd5678",
                   "--phase", "merging"]
        with patch.object(sys, "argv", command):
            with self.assertRaises(SystemExit):
                verification.dispatch.main()
        self.assertEqual(verification.dispatch.read_state(dispatch_path), dispatch_state)
        self.assertTrue((self.directory / "issue-orchestrator.lock").exists())

    def test_dispatch_allows_merging_with_other_queued_acceptance(self):
        self.enqueue()
        self.enqueue_issue(3, "abcd5678", "vtesttwo")["status"] = "passed"
        verification.save(self.path, self.state)
        dispatch_state = {"limit": 3, "runs": [
            {"number": 3, "run": "abcd5678", "phase": "ready"},
        ]}
        dispatch_path = self.directory / "issue-orchestrator.json"
        verification.dispatch.save_state(dispatch_path, dispatch_state)
        command = ["dispatch.py", "record", "3", "--run", "abcd5678",
                   "--phase", "merging"]
        output = io.StringIO()
        with patch.object(sys, "argv", command), redirect_stdout(output):
            verification.dispatch.main()
        self.assertEqual(verification.dispatch.read_state(dispatch_path)["runs"][0]["phase"], "merging")

    def test_main_advancing_blocks_loaded_and_pass_but_allows_closeout(self):
        self.start()
        original = copy.deepcopy(self.state)
        verification.merged_commit.side_effect = lambda value: (value, "5" * 40)
        with self.assertRaisesRegex(ValueError, "验收期间 main 已前进"):
            verification.transition(self.state, self.args("loaded"))
        self.assertEqual(self.state, original)
        verification.merged_commit.side_effect = lambda value: (value, COMMIT)
        verification.transition(self.state, self.args("loaded"))
        original = copy.deepcopy(self.state)
        verification.merged_commit.side_effect = lambda value: (value, "5" * 40)
        with self.assertRaisesRegex(ValueError, "验收期间 main 已前进"):
            verification.transition(self.state, self.args("pass"))
        self.assertEqual(self.state, original)
        verification.transition(self.state, self.args(
            "inconclusive", goal_result=["未验证:主线在验收中变化", "未验证:交调度核实"]))
        self.assertIsNone(self.state["validator"])

    def test_stale_queue_item_cannot_start_after_main_advances(self):
        self.enqueue()
        original = copy.deepcopy(self.state)
        latest_main = "4" * 40
        verification.merged_commit.side_effect = lambda value: (value, latest_main)
        with self.assertRaisesRegex(ValueError, "排队后 main 已前进"):
            verification.transition(
                self.state, self.args("start", tested_main=latest_main))
        self.assertEqual(self.state, original)

    def test_start_requires_current_latest_main(self):
        self.enqueue()
        args = self.args("start", tested_main="2" * 40)
        verification.merged_commit.side_effect = lambda value: (value, COMMIT)
        with self.assertRaisesRegex(ValueError, "当前最新 main"):
            verification.transition(self.state, args)
        self.assertEqual(self.state["items"][0]["status"], "queued")

    def test_fail_records_failed_goal_and_releases_desktop(self):
        self.start()
        verification.transition(self.state, self.args("loaded"))
        verification.transition(self.state, self.args(
            "fail", goal_result=["通过:输出正常", "未通过:两个命令被串行执行"]))
        item = self.reload()
        self.assertEqual(item["status"], "repair_required")
        self.assertEqual(item["goal_results"][1]["result"], "未通过")
        self.assertIsNone(self.state["validator"])

    def test_inconclusive_records_gap_and_releases_desktop(self):
        self.start()
        verification.transition(self.state, self.args(
            "inconclusive", goal_result=["未验证:插件加载条件缺失", "未验证:本轮未执行"]))
        item = self.reload()
        self.assertEqual(item["status"], "inconclusive")
        self.assertIn(item["status"], verification.FINISHED)
        self.assertTrue(item["desktop_released"])
        self.assertIsNone(self.state["validator"])

    def test_result_commands_reject_inconsistent_conclusions(self):
        self.start()
        verification.transition(self.state, self.args("loaded"))
        cases = [
            ("pass", ["通过:输出正常", "未验证:缺少条件"]),
            ("fail", ["通过:输出正常", "通过:停止正常"]),
            ("fail", ["通过:输出正常", "未验证:缺少条件"]),
            ("inconclusive", ["通过:输出正常", "通过:停止正常"]),
            ("inconclusive", ["未通过:输出错误", "未验证:缺少条件"]),
            ("pass", ["通过:输出正常"]),
            ("pass", ["通过:输出正常", "通过:"]),
            ("pass", ["pending:仍在检查", "通过:停止正常"]),
        ]
        for command, results in cases:
            with self.subTest(command=command, results=results):
                original = copy.deepcopy(self.state)
                with self.assertRaises(ValueError):
                    verification.transition(self.state, self.args(command, goal_result=results))
                self.assertEqual(self.state, original)

    def test_legacy_active_record_is_migrated_for_closeout(self):
        item = self.start()
        for field in ("max_minutes", "tested_goals", "goal_results"):
            item.pop(field)
        item = self.reload()
        self.assertEqual(item["max_minutes"], verification.DEFAULT_MAX_MINUTES)
        self.assertEqual(len(item["tested_goals"]), 1)
        self.assertEqual(verification.goal_results(item)[0]["result"], "pending")
        verification.transition(self.state, self.args(
            "inconclusive", goal_result=["未验证:旧轮次结论参见原报告"]))
        self.assertEqual(self.reload()["status"], "inconclusive")

    def test_deadline_timeout_boundary_and_unknown_start(self):
        now = datetime(2026, 1, 1, 12, tzinfo=timezone.utc)
        item = {"started_at": (now - timedelta(minutes=30)).isoformat(), "max_minutes": 30}
        deadline = verification.deadline_state(item, now)
        self.assertTrue(deadline["timed_out"])
        self.assertEqual(deadline["elapsed_minutes"], 30)
        self.assertFalse(deadline["needs_reconciliation"])
        item["started_at"] = (now - timedelta(minutes=29, seconds=59)).isoformat()
        self.assertFalse(verification.deadline_state(item, now)["timed_out"])
        for invalid in (None, "invalid-time"):
            with self.subTest(started_at=invalid):
                item["started_at"] = invalid
                deadline = verification.deadline_state(item, now)
                self.assertIsNone(deadline["timed_out"])
                self.assertTrue(deadline["needs_reconciliation"])

    def test_pending_results_are_held_only(self):
        self.start()
        item = self.reload()
        self.assertEqual(item["goal_results"][0]["result"], "pending")
        item.update(status="passed", desktop_released=True)
        self.state["validator"] = None
        verification.save(self.path, self.state)
        with self.assertRaisesRegex(ValueError, "逐项目标结果"):
            verification.load(self.path)

    def test_different_run_for_same_issue_is_rejected_without_mutation(self):
        self.enqueue()
        original = copy.deepcopy(self.state)
        new_run = "abcd5678"
        dispatch_state = {"runs": [{
            "number": 2, "run": new_run, "thread": "new-execution", "phase": "ready",
        }]}
        args = SimpleNamespace(issue=2, run=new_run, commit=COMMIT,
                               code="vtesttwo", owner="scheduler-thread")
        with self.assertRaisesRegex(ValueError, "其他执行任务"):
            verification.enqueue(self.state, dispatch_state, args)
        self.assertEqual(self.state, original)

    def test_active_cancel_is_rejected_without_releasing_desktop(self):
        self.start()
        original = copy.deepcopy(self.state)
        with self.assertRaisesRegex(ValueError, "cancel 只适用于"):
            verification.transition(self.state, self.args("cancel"))
        self.assertEqual(self.state, original)
        self.assertEqual(self.reload()["status"], "active")

    def test_start_retry_must_keep_goals_and_time_limit(self):
        item = self.start()
        original = copy.deepcopy(self.state)
        self.assertIs(verification.transition(self.state, self.args("start")), item)
        self.assertEqual(self.state, original)
        for overrides in ({"goals": "额外目标"}, {"max_minutes": 20}):
            with self.subTest(overrides=overrides):
                with self.assertRaisesRegex(ValueError, "已被占用"):
                    verification.transition(self.state, self.args("start", **overrides))
                self.assertEqual(self.state, original)

    def test_expired_or_unknown_round_cannot_resume_or_extend_block(self):
        item = self.start()
        expired = (datetime.now(timezone.utc) - timedelta(minutes=31)).isoformat()
        for started_at in (expired, "invalid-time"):
            for command in ("block", "resume"):
                with self.subTest(started_at=started_at, command=command):
                    item["started_at"] = started_at
                    original = copy.deepcopy(self.state)
                    with self.assertRaises(ValueError):
                        verification.transition(self.state, self.args(command))
                    self.assertEqual(self.state, original)

    def test_status_migrates_only_the_temporary_ledger(self):
        item = self.start()
        for field in ("max_minutes", "tested_goals", "goal_results", "started_at"):
            item.pop(field)
        verification.save(self.path, self.state)
        output = io.StringIO()
        with patch.object(sys, "argv", ["verification.py", "status"]):
            with redirect_stdout(output):
                verification.main()
        reported = json.loads(output.getvalue())
        self.assertIsNone(reported["active"]["timed_out"])
        self.assertTrue(reported["active"]["needs_reconciliation"])
        self.assertEqual(reported["active_goal_results"][0]["result"], "pending")
        persisted = json.loads(self.path.read_text(encoding="utf-8"))
        self.assertEqual(persisted["items"][0]["max_minutes"], 30)
        self.assertEqual(len(persisted["items"][0]["tested_goals"]), 1)
        self.assertTrue((self.directory / "issue-orchestrator.lock").exists())


if __name__ == "__main__":
    unittest.main()
