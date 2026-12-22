#!/usr/bin/env python3
"""Exercise Desktop acceptance bookkeeping without touching a real ledger."""

import copy
import io
import json
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import verification


COMMIT = "1" * 40
BRANCH = "codex/issue-2-1234abcd"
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
            "number": 2, "run": RUN, "branch": BRANCH, "thread": "execution-thread", "phase": "ready",
        }]}
        self.addCleanup(patch.stopall)
        patch.object(verification.dispatch, "ledger_path",
                     return_value=self.directory / "issue-orchestrator.json").start()
        self.remote = patch.object(verification.dispatch, "branch_head", return_value=COMMIT).start()
        self.git = patch.object(verification.subprocess, "run").start()
        self.main_sha = "2" * 40
        self.changed_paths = b"src/runtime.ts\0"
        patch.object(verification.subprocess, "check_output", side_effect=self.git_output).start()

    def git_output(self, command, **kwargs):
        if command == ["git", "rev-parse", "origin/main"]:
            return self.main_sha
        if command[:2] == ["git", "diff"]:
            return self.changed_paths
        self.fail(f"Unexpected git command: {command}")

    def enqueue(self, **overrides):
        values = dict(issue=2, run=RUN, branch=BRANCH, commit=COMMIT,
                      code="vtestone", owner="scheduler-thread")
        values.update(overrides)
        return verification.enqueue(self.state, self.dispatch_state, SimpleNamespace(**values))

    def enqueue_other(self):
        self.dispatch_state["runs"].append({
            "number": 3, "run": "abcd5678", "thread": "next-execution", "phase": "ready",
            "branch": "codex/issue-3-abcd5678",
        })
        return self.enqueue(issue=3, run="abcd5678", branch=None, code="vtesttwo")

    def args(self, command, **overrides):
        values = {
            "command": command, "issue": 2, "run": RUN, "code": "vtestone",
            "thread": "execution-thread", "host": "isolated-test",
            "session": "isolated-session", "worktree": str(self.directory),
            "tested_branch": BRANCH, "goals": "\n".join(GOALS), "max_minutes": 30,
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
        self.assertEqual(self.state["validator"]["thread"], "execution-thread")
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

    def pass_branch(self):
        self.start()
        verification.transition(self.state, self.args("loaded"))
        return verification.transition(self.state, self.args("pass"))

    def dispatch_command(self, *arguments, error=None):
        path = verification.dispatch.ledger_path()
        verification.save(self.path, self.state)
        verification.dispatch.save_state(path, self.dispatch_state)
        output = io.StringIO()
        errors = io.StringIO()
        command = ["dispatch.py", *arguments, "--run", RUN]
        with patch.object(sys, "argv", command), redirect_stdout(output), redirect_stderr(errors):
            if error:
                with self.assertRaises(SystemExit):
                    verification.dispatch.main()
                self.assertIn(error, errors.getvalue())
            else:
                verification.dispatch.main()
        self.assertTrue((self.directory / "issue-orchestrator.lock").exists())
        if error or arguments[0] == "check-pr":
            self.assertEqual(verification.dispatch.read_state(path), self.dispatch_state)
        if not error:
            return json.loads(output.getvalue())

    def test_queue_keeps_fifo_items_while_only_one_can_hold_desktop(self):
        self.enqueue()
        second = self.enqueue_other()
        args = self.args("start", issue=3, run=second["run"], code=second["code"],
                         thread=second["execution_thread"], tested_branch=second["branch"])
        with self.assertRaisesRegex(ValueError, "队首"):
            verification.transition(self.state, args)
        self.start()
        with self.assertRaisesRegex(ValueError, "Desktop 已被占用"):
            verification.transition(self.state, args)
        self.assertEqual(second["status"], "queued")

    def test_only_registered_execution_branch_can_enqueue(self):
        for name in ("main", "codex/other"):
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, "专属分支"):
                self.enqueue(branch=name)
        self.dispatch_state["runs"][0].pop("branch")
        with self.assertRaisesRegex(ValueError, "专属分支"):
            self.enqueue(branch=None, commit=COMMIT)
        self.assertEqual(self.state["items"], [])

    def test_legacy_queue_gets_branch_in_place_even_at_same_sha(self):
        item = self.enqueue()
        item.pop("branch")
        self.enqueue_other()
        self.assertIs(self.enqueue(), item)
        self.assertEqual(item["branch"], BRANCH)
        self.assertEqual([row["issue"] for row in self.state["items"]], [2, 3])
        self.assertEqual(item["code"], "vtestone")
        self.assertEqual(self.start()["tested_branch"], BRANCH)

    def test_repaired_branch_refreshes_queued_head_without_losing_position(self):
        item = self.enqueue()
        self.enqueue_other()
        self.remote.return_value = "3" * 40
        with self.assertRaisesRegex(ValueError, "重新自测"):
            verification.transition(self.state, self.args("start"))
        with self.assertRaisesRegex(ValueError, "原验证码"):
            self.enqueue(code="vother", commit=self.remote.return_value)
        self.assertIs(self.enqueue(commit=self.remote.return_value), item)
        self.assertEqual(item["commit_history"][0]["commit"], COMMIT)
        self.assertEqual(self.state["items"][0]["commit"], self.remote.return_value)
        verification.transition(self.state, self.args("start"))
        self.remote.return_value = "4" * 40
        with self.assertRaisesRegex(ValueError, "活动或阻塞"):
            self.enqueue(commit=self.remote.return_value)

    def test_enqueue_retry_never_adopts_an_untested_push(self):
        with self.assertRaisesRegex(ValueError, "Box 自测提交"):
            self.enqueue(commit=None)
        item = self.enqueue()
        self.assertIs(self.enqueue(commit=None), item)
        self.remote.return_value = "5" * 40
        before = copy.deepcopy(self.state)
        for commit in (None, COMMIT):
            with self.subTest(commit=commit), self.assertRaisesRegex(ValueError, "重新自测"):
                self.enqueue(commit=commit)
        self.assertEqual(self.state, before)
        self.changed_paths = b"docs/development/issue-2.md"
        self.assertIs(self.enqueue(commit=None), item)
        self.assertEqual(item["commit"], COMMIT)

    def test_main_may_advance_before_and_during_branch_acceptance(self):
        self.enqueue()
        self.main_sha = "3" * 40
        verification.transition(self.state, self.args("start"))
        self.main_sha = "4" * 40
        verification.transition(self.state, self.args("loaded", loaded_plugin=BRANCH + "@" + COMMIT))
        self.main_sha = "5" * 40
        verification.transition(self.state, self.args("pass"))
        checked = self.dispatch_command("check-pr", "2")
        self.assertEqual(checked, {"branch": BRANCH, "commit": COMMIT})
        merged = self.dispatch_command("record", "2", "--phase", "merging", "--commit", COMMIT)
        self.assertEqual(merged["commit"], COMMIT)
        self.git.assert_not_called()
        self.assertTrue(all(call.args == (BRANCH,) for call in self.remote.call_args_list))

    def test_same_sha_cannot_substitute_another_branch_or_execution_thread(self):
        self.enqueue()
        for changes in ({"tested_branch": "codex/other"}, {"thread": "another-thread"}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                verification.transition(self.state, self.args("start", **changes))
        self.assertIsNone(self.state["validator"])
        self.assertEqual(self.state["items"][0]["status"], "queued")

    def test_loading_requires_this_branch_or_its_tested_revision(self):
        item = self.start()
        for version in ("main", "codex/other", BRANCH, BRANCH + "@" + COMMIT[:7], "9" * 40):
            with self.subTest(version=version), self.assertRaisesRegex(ValueError, "实际加载版本"):
                verification.transition(self.state, self.args("loaded", loaded_plugin=version))
            self.assertEqual(item["stage"], "preparing")
        verification.transition(self.state, self.args("loaded", loaded_plugin=BRANCH + "@" + COMMIT))
        verification.transition(self.state, self.args("pass"))
        self.assertEqual(item["status"], "passed")

    def test_wrong_adopt_package_leaves_queue_intact(self):
        self.enqueue()
        before = copy.deepcopy(self.state)
        with self.assertRaisesRegex(ValueError, "实际加载版本"):
            verification.transition(self.state, self.args("adopt", loaded_plugin="4" * 40))
        self.assertEqual(self.state, before)

    def test_legacy_branch_label_is_readable_and_requires_verified_version_for_new_pr(self):
        item = self.pass_branch()
        item["loaded_plugin"] = BRANCH
        self.assertEqual(self.reload()["loaded_plugin"], BRANCH)
        self.dispatch_command("check-pr", "2", error="实际加载版本")

    def test_legacy_active_main_can_always_release_the_desktop(self):
        item = self.start()
        item.pop("branch")
        item.pop("tested_branch")
        self.reload()
        result = verification.transition(self.state, self.args(
            "inconclusive", goal_result=["未验证:历史主线验收", "未验证:转分支"]))
        self.assertTrue(result["desktop_released"])
        self.assertIsNone(self.state["validator"])

    def test_code_change_blocks_loading_and_pass_but_allows_release(self):
        item = self.start()
        self.remote.return_value = "5" * 40
        with self.assertRaisesRegex(ValueError, "重新自测"):
            verification.transition(self.state, self.args("loaded"))
        self.remote.return_value = COMMIT
        verification.transition(self.state, self.args("loaded"))
        self.remote.return_value = "6" * 40
        with self.assertRaisesRegex(ValueError, "重新自测"):
            verification.transition(self.state, self.args("pass"))
        verification.transition(self.state, self.args(
            "inconclusive", goal_result=["未验证:执行分支更新", "未验证:待复验"]))
        self.assertEqual(item["status"], "inconclusive")
        self.assertIsNone(self.state["validator"])

    def test_only_development_notes_can_follow_the_tested_revision(self):
        self.remote.return_value = "5" * 40
        self.changed_paths = b"docs/development/issue-2.md\0"
        self.enqueue(commit=COMMIT)
        verification.transition(self.state, self.args("start"))
        verification.transition(self.state, self.args("loaded"))
        verification.transition(self.state, self.args("pass"))
        self.assertEqual(self.dispatch_command("check-pr", "2")["commit"], self.remote.return_value)
        self.git.assert_called_with(
            ["git", "merge-base", "--is-ancestor", COMMIT, self.remote.return_value], check=True)
        self.dispatch_command("record", "2", "--phase", "merging", "--commit", COMMIT, error="PR head")
        for path in (b"dist/index.js", b"test/runtime.test.ts", b"package-lock.json", b"src/runtime.ts"):
            with self.subTest(path=path):
                self.changed_paths = b"docs/development/issue-2.md\0" + path + b"\0"
                self.dispatch_command("check-pr", "2", error="重新自测")
                self.dispatch_command("record", "2", "--phase", "merging", error="重新自测")

    def test_rewritten_or_unavailable_remote_cannot_use_old_evidence(self):
        self.pass_branch()
        self.remote.return_value = "5" * 40
        self.git.side_effect = subprocess.CalledProcessError(1, ["git", "merge-base"])
        self.dispatch_command("record", "2", "--phase", "merging", error="merge-base")
        self.remote.side_effect = subprocess.CalledProcessError(1, ["git", "fetch"])
        self.dispatch_command("check-pr", "2", error="fetch")

    def test_check_pr_and_merge_require_latest_matching_pass(self):
        self.dispatch_command("check-pr", "2", error="通过记录")
        item = self.pass_branch()
        for status in ("queued", "repair_required", "inconclusive", "cancelled"):
            with self.subTest(status=status):
                item["status"] = status
                self.dispatch_command("record", "2", "--phase", "merging", error="通过记录")
        item["status"] = "passed"
        self.dispatch_command("record", "2", "--phase", "merging", "--branch", "codex/other", error="专属分支")
        self.enqueue(code="vtestretry")
        self.dispatch_command("check-pr", "2", error="通过记录")

    def test_other_queued_item_does_not_block_merge_but_desktop_occupancy_does(self):
        self.pass_branch()
        other = self.enqueue_other()
        result = self.dispatch_command("record", "2", "--phase", "merging")
        self.assertEqual(result["phase"], "merging")
        verification.transition(self.state, self.args(
            "start", issue=3, code=other["code"], run=other["run"], tested_branch=other["branch"],
            thread=other["execution_thread"]))
        for status in ("active", "blocked"):
            with self.subTest(status=status):
                other["status"] = status
                self.dispatch_command("record", "2", "--phase", "merging", error="释放 Desktop")

    def test_legacy_main_result_is_readable_but_not_a_branch_pass(self):
        item = self.pass_branch()
        item.pop("branch")
        item.pop("tested_branch")
        self.assertEqual(self.reload()["status"], "passed")
        self.dispatch_command("check-pr", "2", error="验收记录")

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
