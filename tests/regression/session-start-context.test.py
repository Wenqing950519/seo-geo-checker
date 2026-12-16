"""Offline regression checks for the GeoCheck Claude SessionStart hook."""

import io
import json
import unittest
from contextlib import redirect_stdout
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from unittest.mock import patch


SCRIPT = Path(__file__).resolve().parents[2] / ".claude/hooks/session_start_context.py"
spec = spec_from_file_location("session_start_context", SCRIPT)
hook = module_from_spec(spec)
spec.loader.exec_module(hook)


def context(**documents):
    def read(path):
        return documents.get(path.stem, "")

    output = io.StringIO()
    with patch.object(hook, "read", read), redirect_stdout(output):
        hook.main()
    event = json.loads(output.getvalue())["hookSpecificOutput"]
    assert event["hookEventName"] == "SessionStart"
    return event["additionalContext"]


class SessionContextTest(unittest.TestCase):
    def test_document_date_and_historical_provider_evidence_are_separate(self):
        text = context(CURRENT_STATE="""---
last_updated: 2026-12-06
---
更新日期：2026-09-10
| 無關項目 | 狀態 |
|---|---|
| 別的表 | 已啟用 |
## 供應商實測
| 服務 | 狀態 | 證據 |
|---|---|---|
| Sonar | 正式站已驗證 | 2026-09-02 詳細內容不可注入 |
| Developer API | 本機帳號 smoke 已驗證 | 2026-09-09 實測 |
""")
        self.assertIn("2026-12-06", text)
        self.assertNotIn("2026-09-10", text)
        self.assertIn("歷史", text)
        self.assertRegex(text, r"Sonar.*正式站已驗證.*2026-09-02")
        self.assertRegex(text, r"Developer API.*本機帳號 smoke 已驗證.*2026-09-09")
        self.assertNotIn("別的表", text)
        self.assertNotIn("詳細內容不可注入", text)

    def test_status_is_distinct_from_actions_still_pending(self):
        text = context(DECISION_LOG="""### D-048 網域
- **日期**：2026-09-11 ｜ **狀態**：Confirmed（驗收待執行時確認）
### D-012 量測層
- **狀態**：**Confirmed（方向）／Proposed（細節）**
## D-052 舊網址
- **來源與授權**：已驗證
## D-053 支付
- **來源與狀態**：已指定；Confirmed（方向，驗收待排程）。
## D-055 新方向
- **來源與狀態**：提案。Proposed（待核對）。
### D-056 另一提案
- **狀態**：**Proposed — 待使用者確認**
```md
### D-999 格式範例
- **狀態**：Proposed
```
""")
        for decision in ("D-048", "D-053", "D-999"):
            self.assertNotIn(decision, text)
        self.assertRegex(text, r"D-012.*Confirmed（方向）／Proposed（細節）")
        self.assertRegex(text, r"D-052.*未標")
        self.assertIn("D-055", text)
        self.assertIn("D-056", text)

    def test_gaps_are_explicit_and_do_not_fall_back_to_old_text(self):
        text = context(CURRENT_STATE="更新日期：2026-09-10", DECISION_LOG="# 空白記錄")
        self.assertNotIn("2026-09-10", text)
        self.assertRegex(text, r"last_updated.*未知")
        self.assertRegex(text, r"供應商.*未知")
        self.assertRegex(text, r"決策.*無法判定")
        self.assertIn("PROJECT_CHARTER.md", text)
        self.assertIn("home/docs/DECISION_LOG.md", text)

    def test_missing_sources_are_not_a_clean_bill_of_health(self):
        text = context()
        for filename in ("CURRENT_STATE.md", "PROJECT_CHARTER.md", "DECISION_LOG.md"):
            self.assertRegex(text, rf"{filename}.*無法讀取")
        self.assertNotIn("已填寫完成", text)


if __name__ == "__main__":
    unittest.main()
