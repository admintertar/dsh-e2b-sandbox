#!/usr/bin/env python3
"""Coordinate Box by Simular use on the repository's shared issue board."""

import argparse
import subprocess
import sys

sys.dont_write_bytecode = True
from progress import edit_board, read_board, row_for, sync_lock, timestamp, validate_session


BOARD_PATH = "repos/admintertar/dsh-e2b-sandbox/issues/15"
BOXES = ("main1", "main2", "main3")


def box_row(body, name):
    row = row_for(body, name, 7)
    fields = [part.strip() for part in row.split("|")[1:-1]]
    if fields[1] == "空闲" and fields[2:] == ["—"] * 5:
        return row
    if fields[1] not in {"已分配", "使用中"} or any(v in {"", "—"} for v in fields[2:]):
        raise RuntimeError(f"{name} 占用记录异常，请核实 #15")
    return row


def change_box(body, args):
    rows = {name: box_row(body, name) for name in BOXES}
    old = rows[args.box]
    _, _, state, issue, session, purpose, since, _, _ = (s.strip() for s in old.split("|"))
    key = f"#{args.issue}"
    owned = (issue, session) == (key, args.session)
    if args.action == "release":
        if not owned:
            raise RuntimeError(f"无法释放，当前记录为 {old}")
        return old, f"| {args.box} | 空闲 | — | — | — | — | — |"

    task = row_for(body, key, 6, section="执行会话与开发状态")
    _, _, _, owner, phase, _, _, _ = (s.strip() for s in task.split("|"))
    if owner != args.session or phase not in {"开发中", "验证中"}:
        raise RuntimeError(f"请核对需求负责人及开发状态 {task}")
    if args.action == "assign":
        if owned:
            return old, old
        if state != "空闲":
            raise RuntimeError(f"沙箱已被占用 {old}")
        for row in rows.values():
            if row.split("|")[3].strip() == key:
                raise RuntimeError(f"该 Issue 已有沙箱 {row}")
        state, purpose, since = "已分配", args.purpose, timestamp()
    elif not owned:
        raise RuntimeError(f"未分配给本执行会话 {old}")
    elif args.action == "check":
        if state != "使用中":
            raise RuntimeError("请先登记开始使用")
    else:
        state = "使用中"
    new = f"| {args.box} | {state} | {key} | {args.session} | {purpose} | {since} | {timestamp()} |"
    return old, new


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("status")
    for action in ("assign", "start", "check", "release"):
        command = commands.add_parser(action)
        command.add_argument("box", choices=BOXES)
        command.add_argument("--issue", type=int, required=True)
        command.add_argument("--session", required=True)
        command.add_argument("--run", required=True)
        if action == "assign":
            command.add_argument("--purpose", required=True)
    args = parser.parse_args()
    if args.action == "status":
        body = read_board(BOARD_PATH)
        for name in BOXES:
            print(box_row(body, name))
        return
    validate_session(parser, args.issue, args.run, args.session)
    if args.action == "assign":
        args.purpose = args.purpose.strip()
        if args.purpose in {"", "—"} or "|" in args.purpose or len(args.purpose.splitlines()) != 1:
            parser.error("请提供单行沙箱用途")
    with sync_lock():
        print(edit_board(BOARD_PATH, lambda body: change_box(body, args)))


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
