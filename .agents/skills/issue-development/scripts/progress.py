#!/usr/bin/env python3
"""Publish an execution session's progress to a GitHub issue using gh."""

import argparse
import json
import os
import re
import subprocess
import sys
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path


COLORS = {
    "开发中": "1D76DB",
    "验证中": "5319E7",
    "待合并": "0E8A16",
    "PR待验收": "FBCA04",
    "待验收": "FBCA04",
    "受阻": "B60205",
    "已暂停": "6A737D",
    "已完成": "006B75",
    "已取消": "6A737D",
}
PREFIX = "开发状态/"
LABELS = {PREFIX + name for name in COLORS} | {PREFIX + "待认领"}
MARKER = "<!-- issue-development:progress:"
BOARD = "<!-- issue-orchestrator:board:v1 -->"
FINISHED = {"已完成", "已取消"}


@contextmanager
def sync_lock():
    # Serialise the shared board's read/modify/write sequence across worktrees.
    directory = subprocess.check_output(
        ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], text=True
    ).rstrip("\n")
    with (Path(directory) / "issue-progress.lock").open("a+b") as lock:
        if os.name == "nt":
            import msvcrt

            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl

            fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def gh(*args, data=None):
    command = ["gh", *args]
    payload = None
    if data is not None:
        command.extend(["--input", "-"])
        payload = json.dumps(data, ensure_ascii=False)
    result = subprocess.run(command, input=payload, capture_output=True, text=True, timeout=45)
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or "gh 请求失败")
    return result.stdout


def api(path, method="GET", data=None):
    return json.loads(gh("api", path, "--method", method, data=data))


def pages(path):
    output = gh("api", path + "?per_page=100", "--paginate", "--slurp")
    return [item for page in json.loads(output) for item in page]


def status_labels(issue):
    return LABELS.intersection(label["name"] for label in issue["labels"])


def update_labels(repo, number, issue_path, status):
    desired = PREFIX + status
    current = status_labels(api(issue_path))
    if current == {desired}:
        return
    labels_path = f"repos/{repo}/labels"
    if desired not in {label["name"] for label in pages(labels_path)}:
        try:
            api(labels_path, "POST", {"name": desired, "color": COLORS[status]})
        except RuntimeError:
            # Another execution session can create the same repository label first.
            if desired not in {label["name"] for label in pages(labels_path)}:
                raise
    flags = []
    if desired not in current:
        flags.extend(["--add-label", desired])
    for old in sorted(current - {desired}):
        flags.extend(["--remove-label", old])
    gh("issue", "edit", str(number), "--repo", repo, *flags)
    if status_labels(api(issue_path)) != {desired}:
        raise RuntimeError("开发状态标签回读不一致，请核对后再同步")


def read_board(path):
    board = api(path)
    body = board.get("body") or ""
    if "pull_request" in board or board["state"] != "open" or not body.startswith(BOARD):
        raise RuntimeError("请核对调度看板编号及标记")
    return body


def section_body(body, heading):
    """Return one Markdown section without its heading or following sections."""
    marker = f"## {heading}"
    lines = body.splitlines()
    headings = [index for index, line in enumerate(lines) if line.strip() == marker]
    if len(headings) != 1:
        raise RuntimeError(f"看板需保留唯一的“{heading}”分区")
    start = headings[0] + 1
    end = next((index for index in range(start, len(lines)) if lines[index].startswith("## ")), len(lines))
    return "\n".join(lines[start:end])


def row_for(body, key, columns, section=None):
    """Find exactly one row, optionally inside a named top-level board section."""
    search_body = section_body(body, section) if section else body
    rows = [line for line in search_body.splitlines() if line.startswith(f"| {key} |")]
    if len(rows) != 1 or rows[0].count("|") != columns + 1:
        raise RuntimeError(f"看板需为 {key} 保留唯一的 {columns} 列记录")
    return rows[0]


def timestamp():
    return datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d %H:%M")


def edit_board(path, change):
    # Recompute on each fresh read. All writers use the same clone's sync_lock.
    for _ in range(3):
        body = read_board(path)
        old, new = change(body)
        if old == new:
            return new
        if read_board(path) != body:
            continue
        updated = body.replace("\n" + old, "\n" + new, 1)
        api(path, "PATCH", {"body": updated})
        if read_board(path) != updated:
            raise RuntimeError("写入后看板内容有变，请核对最新记录")
        return new
    raise RuntimeError("看板有并发更新，请核对最新表格后重试")


def board_row(args, body):
    row = row_for(body, f"#{args.number}", 6, section="执行会话与开发状态")
    _, _, _, session, status, _, _, _ = (part.strip() for part in row.split("|"))
    if (session, status) == ("—", "待认领"):
        return row
    if status not in COLORS or (session != args.session and status not in FINISHED):
        raise RuntimeError(f"看板已有负责人或状态异常，请核实 {session} / {status}")
    if session == args.session and status in FINISHED and status != args.status:
        raise RuntimeError("看板上的任务已结束")
    return row


def update_board(args, path, comment):
    def change(body):
        old = board_row(args, body)
        prefix = old.rsplit("|", 5)[0]
        link = f"[查看进度]({comment['html_url']})"
        return old, f"{prefix}| {args.session} | {args.status} | {link} | {timestamp()} |"

    edit_board(path, change)


def find_progress(issue_path, marker, author):
    # Each contiguous run is an append-only history, ordered oldest first by GitHub.
    previous = None
    seen = set()
    for comment in pages(issue_path + "/comments"):
        body = comment["body"] or ""
        if not body.startswith(MARKER):
            continue
        lines = body.splitlines()
        if len(lines) < 6 or lines[5] not in {f"**开发状态**　{s}" for s in COLORS}:
            raise RuntimeError("进度评论格式异常，请核实认领状态")
        if lines[0] == marker:
            if (comment.get("user") or {}).get("login") != author:
                raise RuntimeError("任务码属于其他账号或作者无法确认，请核实进度评论")
        if previous:
            prior = previous["body"].splitlines()
            if lines[0] == prior[0]:
                same_author = (comment.get("user") or {}).get("login") == (previous.get("user") or {}).get("login")
                if lines[3] != prior[3] or not same_author:
                    raise RuntimeError("同任务的执行会话名称或评论作者不一致，请核实归属")
            elif lines[0] in seen or prior[5] not in {f"**开发状态**　{s}" for s in FINISHED}:
                raise RuntimeError("任务历史存在交叉认领，请核实最新进度评论")
        seen.add(lines[0])
        previous = comment
    if previous and previous["body"].splitlines()[0] != marker:
        if marker in seen or previous["body"].splitlines()[5] not in {f"**开发状态**　{s}" for s in FINISHED}:
            raise RuntimeError("已有其他执行会话在跟进，请核实最新进度评论")
        return None
    return previous


def publish_locked(args):
    issue_path = f"repos/{args.repo}/issues/{args.number}"
    issue = api(issue_path)
    if "pull_request" in issue or issue["state"] != "open":
        raise RuntimeError("目标必须是开放中的 Issue")
    if args.board:
        board_path = f"repos/{args.repo}/issues/{args.board}"
        board_row(args, read_board(board_path))
    author = api("user")["login"]
    marker = f"{MARKER}{args.run} -->"
    previous = find_progress(issue_path, marker, author)
    body = (f"{marker}\n### 执行会话进度\n\n**执行会话**　{args.session}\n\n"
            f"**开发状态**　{args.status}\n\n{args.details}")
    if previous:
        if previous["body"].splitlines()[3] != f"**执行会话**　{args.session}":
            raise RuntimeError("执行会话名称与进度评论不符")
        if previous["body"].splitlines()[5] in {f"**开发状态**　{s}" for s in FINISHED} and previous["body"] != body:
            raise RuntimeError("原执行会话已结束，请核实后再派单")
    # Reuse an identical latest entry when retrying a partially completed sync.
    if previous and previous["body"] == body:
        saved = previous
    else:
        saved = api(issue_path + "/comments", "POST", {"body": body})
        confirmed = find_progress(issue_path, marker, author)
        if not confirmed or confirmed["id"] != saved["id"]:
            raise RuntimeError("无法确认新进度评论归属，请回读 Issue")
    if saved["body"] != body:
        raise RuntimeError("进度评论写入结果不一致")
    print(saved["html_url"])
    if args.board:
        update_board(args, board_path, saved)
    if not args.comment_only:
        update_labels(args.repo, args.number, issue_path, args.status)


def publish(args):
    # Run all read-check-write steps together to prevent concurrent sessions
    # in linked worktrees from overwriting each other's board rows.
    with sync_lock():
        publish_locked(args)


def validate_session(parser, number, run, session):
    if not re.fullmatch(r"[0-9a-f]{8}", run) or not re.fullmatch(
        rf"执行会话 #{number} · [^|\r\n]+ · {run}", session
    ):
        parser.error("请使用 执行会话 #编号 · 简称 · 八位小写十六进制任务码")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", help="owner/repository")
    parser.add_argument("number", type=int)
    parser.add_argument("--board", type=int, help="同仓库的执行会话进度看板编号")
    parser.add_argument("--run", required=True, help="8 位十六进制任务码")
    parser.add_argument("--session", required=True, help="公开显示的执行会话名称，包含任务码")
    parser.add_argument("--status", required=True, choices=COLORS)
    parser.add_argument("--body-file", required=True, type=Path)
    parser.add_argument("--comment-only", action="store_true", help="跳过标签，仍更新指定看板")
    args = parser.parse_args()
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9_.-]+", args.repo) or args.number <= 0:
        parser.error("请使用 owner/repository 和正整数 Issue 编号")
    validate_session(parser, args.number, args.run, args.session)
    args.details = args.body_file.read_text(encoding="utf-8").strip()
    if args.board is not None and (args.board <= 0 or args.board == args.number):
        parser.error("请指定独立的看板 Issue 编号")
    if not args.details:
        parser.error("请提供进度正文和单行会话名称")
    publish(args)


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
