#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""GeoCheck 的 Claude SessionStart 摘要。只讀本 repo 文件，保留日期與證據限制。"""
import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"


def read(p: Path) -> str:
    try:
        return p.read_text("utf-8-sig")
    except (OSError, UnicodeError):
        return ""


def document_date(text: str) -> str:
    front = re.match(r"\A---\n(.*?)\n---(?:\n|$)", text, re.S)
    field = re.search(r"^last_updated:[ \t]*([0-9-]{10})[ \t]*$", front[1], re.M) if front else None
    if field:
        try:
            return date.fromisoformat(field[1]).isoformat()
        except ValueError:
            return "未知（日期格式錯誤）"
    return "未知"


def provider_evidence(text: str) -> list[str]:
    """僅列出有表頭的服務實測紀錄，不把舊證據當作目前可用性。"""
    header = r"^\| *服務 *\| *狀態 *\| *證據 *\| *\n\|[-: |]+\| *\n"
    table = re.search(header + r"((?:\|[^\n]+(?:\n|$))+)", text, re.M)
    rows = []
    lines = table[1].splitlines() if table else []
    for line in lines:
        cells = [cell.strip() for cell in line.strip("| ").split("|", 2)]
        if len(cells) != 3 or not cells[0] or not cells[1]:
            continue
        day = re.match(r"\d{4}-\d{2}-\d{2}", cells[2])
        rows.append(f"- {cells[0]}　{cells[1]}（{day[0] if day else '實測日期未知'}）")
    return rows or ["- 供應商實測紀錄未知，請核對原表。"]


def current_state() -> list[str]:
    t = read(DOCS / "CURRENT_STATE.md")
    if not t:
        return ["- docs/CURRENT_STATE.md 缺漏或無法讀取，文件日期與供應商紀錄未知。"]
    return [
        f"- docs/CURRENT_STATE.md 的 last_updated 為 {document_date(t)}。",
        "### 供應商歷史實測（目前可用性未查核）",
        *provider_evidence(t),
    ]


def decision_status(body: str) -> str:
    field = re.search(r"\*\*(?:來源與)?狀態\*\*[：:][ \t]*(.+)", body)
    if not field:
        return ""
    # 較新的「來源與狀態」在來源敘述後才寫狀態，保留方向與細節的不同結論。
    status = re.search(r"(?:^|[；;。])\s*((?:Confirmed|Proposed|Superseded)\b.*)", field[1].replace("**", ""))
    return status[1].strip() if status else ""


def pending_decisions() -> list[str]:
    """區分提案、混合決策與缺少明確狀態的條目。"""
    t = read(DOCS / "DECISION_LOG.md")
    if not t:
        return ["- docs/DECISION_LOG.md 缺漏或無法讀取，決策狀態未知。"]
    t = re.sub(r"```.*?```", "", t, flags=re.S)
    out = []
    found = False
    for block in re.split(r"^#{2,3}[ \t]+", t, flags=re.M)[1:]:
        title, _, body = block.partition("\n")
        if not re.match(r"^D-\d+\b", title):
            continue
        found = True
        status = decision_status(body)
        if not status:
            out.append(f"- {title} — 未標明可辨識的狀態，請查原文。")
        elif re.search(r"(?:^|[／/])\s*Proposed\b", status):
            out.append(f"- {title} — {status}")
    if not found:
        return ["- 找不到決策條目，無法判定。"]
    return out or ["- 未找到明列 Proposed 的項目。"]


def charter_gaps() -> list[str]:
    t = read(DOCS / "PROJECT_CHARTER.md")
    if not t:
        return ["- docs/PROJECT_CHARTER.md 缺漏或無法讀取。"]
    n = len(re.findall(r"\bTODO\b", t))
    if n:
        return [f"- docs/PROJECT_CHARTER.md 有 {n} 處待填標記，涉及使用者決策時請查原文。"]
    return ["- docs/PROJECT_CHARTER.md 未找到待填標記，完整性未查核。"]


def main() -> int:
    lines = [
        "## GeoCheck 文件摘要（重大任務仍依 AGENTS.md 查原文）",
        *current_state(),
        "### Classic 與歷史決策（docs/DECISION_LOG.md）",
        *pending_decisions(),
        "### 查核範圍",
        "- 跨產品決策依 LS-Labs 工作區 home/docs/DECISION_LOG.md。找不到原文時標為未核實。",
        *charter_gaps(),
        "- 研究依 docs/RESEARCH_STANDARD.md 與 .claude/rules/research.md。",
        "- 新的重大決策依 .claude/rules/learning.md，已授權執行的部分不重問。",
    ]

    print(json.dumps({
        "hookSpecificOutput": {
            "hookEventName": "SessionStart",
            "additionalContext": "\n".join(lines),
        }
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    # Windows 重導向預設可能是 cp950，Claude Code 讀取 UTF-8。
    sys.stdout.reconfigure(encoding="utf-8")
    if not sys.stdin.isatty():
        sys.stdin.buffer.read()  # 收完 hook 事件，無須解析或記錄內容。
    sys.exit(main())
