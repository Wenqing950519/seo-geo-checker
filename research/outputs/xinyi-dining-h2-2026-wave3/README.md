# 信義區餐廳 AI 曝光追蹤｜2026 年 12 月收數

2026 年 12 月 4 日完成最後一波採樣。沿用 49 個固定網站與三道核准題，24 站完成主批次，9 站因抓取失敗缺測，16 站因店點對應未確認缺測。這是台北時間 12 月 4 日的觀測快照。

| 項目 | 本波結果 | 資料 |
| --- | --- | --- |
| 公開網頁 | 103 個網址，保存 90 份 HTTP 回應，其中 66 份為 2xx，另有 13 筆連線或抓取失敗 | [HTTP 摘要](site-evidence/summary.json) · [逐網址紀錄](site-evidence/fetch-events.jsonl) |
| 主批次 | 147 個探索位置，72 筆有回答，其中 2 筆完整、70 筆截斷，另有 75 筆缺測 | [逐站結果](results.csv) · [逐題紀錄](query-runs.csv) · [摘要](summary.json) |
| 完整回答補測 | 24 站各重收三題，共 72／72 筆完整回答，另 75 個位置保留缺測 | [逐題紀錄](completion-supplement/query-runs.csv) · [摘要](completion-supplement/summary.json) |
| 自動判讀 | 補測 6／72 筆命中目標品牌詞。官方網域在引用欄與搜尋結果欄各命中 0／72 筆 | [待人工複核的回答](completion-supplement/positive-answer-review.json) |
| API 用量 | 主批次 96 次 Sonar、24 次 DeepSeek，補測 72 次 Sonar，共 192 次。Sonar 回報 USD 0.60480，DeepSeek 未回報金額 | [主批次帳本](transport-ledger.csv) · [補測帳本](completion-supplement/transport-ledger.csv) |

## 採樣設定

主批次的供應商請求在 15:55:01–16:07:48 發出並完成，補測在 16:07:51–16:09:45 進行。兩批各自沿用 11 月的題目與請求內容，逐筆比對的 72 筆主批次與 72 筆補測均符合上期設定。主批次回答上限為 260 token，補測以 4,096 token 重發同三題。補測屬稍後的獨立觀測。網址與題組的雜湊、API 上限及來源版本已封存。[凍結規格](protocol.json) · [方法紀錄](methodology.json)

Sonar 以既有 API 帳戶發出獨立請求，搜尋語言限定中文與英文，題目指定台北市信義區。DeepSeek 用於描述網站資訊，請求名稱為 `deepseek-v4-flash`，回傳名稱為 `deepseek-flash`。供應商文件將該舊名稱對應到 DeepSeek V4.1 Flash 1017。[DeepSeek 官方模型文件](https://api-docs.deepseek.com/quick_start/pricing/)

品牌詞與網域由程式比對。店點、是否明確推薦，以及來源是否支持回答，仍待人工複核。[9–12 月對照與共同樣本](../xinyi-dining-h2-2026-waves0-3-aligned/README.md)

## 資料驗證

49 站 [原始結果 JSONL](results.jsonl) 的 SHA-256 為 `d510921a9348de82870e55b0bb348a963457811c6ff59f66a49c53b4e5a8e4a7`。可從 repo 根目錄執行 `node research/outputs/xinyi-dining-h2-2026-wave3/provenance/runners/seal-december-evidence.mjs --verify`，核對原始回應、逐題紀錄、請求上限與逐檔雜湊。[雜湊清冊](manifest.json)

學習紀錄候選。跨月比較的共同樣本取各波通過店點對應、且三題皆有可用回答的交集，分母隨採用的回答版本而定。
