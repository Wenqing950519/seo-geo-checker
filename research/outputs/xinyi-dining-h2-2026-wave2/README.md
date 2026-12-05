# 2026 年 11 月白皮書數據紀錄（Wave 2）

11 月 10 日收數完成。49 個固定網站輸入中，22 站完成主批次、11 站抓取失敗、16 站因店點對應未確認而保留為 unknown。另有 3 家名冊店點原先就沒有根網域映射，未納入 49 個網站輸入。

## 觀測與缺測

| 項目 | 2026-11-10 實際觀測 | 證據 |
| --- | --- | --- |
| 公開網站 | 103 個 URL，保存 91 份 HTTP 回應（67 份 2xx），12 筆連線失敗 | [HTTP 摘要](site-evidence/summary.json)、[逐網址紀錄](site-evidence/fetch-events.jsonl) |
| 主批次 | 147 個預期探索位置，66 筆有回答（16 完整、50 截斷），81 筆 unknown | [網站結果](results.csv)、[逐題紀錄](query-runs.csv)、[摘要](summary.json) |
| 完整回答補測 | 22 站 × 3 題，66／66 筆完整，另 81 個位置保留 unknown | [補測摘要](completion-supplement/summary.json)、[補測逐題紀錄](completion-supplement/query-runs.csv) |
| 自動判讀 | 補測 5／66 筆匹配目標品牌。66 筆均未匹配受測店家的官方網域引用或搜尋結果 URL | [待複核回答](completion-supplement/positive-answer-review.json) |
| API 用量 | 主批次 Sonar 88 次、DeepSeek 22 次，補測 Sonar 66 次。合計 176 次；Sonar 回報 USD 0.52094，DeepSeek 費用未回報 | [主批次帳本](transport-ledger.csv)、[補測帳本](completion-supplement/transport-ledger.csv) |

## 方法與使用範圍

以台北時間計，主批次供應商請求為 09:07:48–09:23:38，補測為 09:24:14–09:26:09。沿用 10 月的 49 個根網址、人工核准三題和精確店點對應規則。33 站通過對應檢查，11 站後續抓取失敗，其中 4 站為內容抓取品質、3 站為 URL／DNS、4 站為最後備援抓取失敗。16 站對應未確認，各自保留缺測原因。詳見 [收數前凍結規格](protocol.json) 與 [方法紀錄](methodology.json)。

Perplexity 請求與回傳模型皆為 Sonar。主批次沿用 260 token 設定，補測使用相同題目和請求內容，僅將探索回答上限提高至 4096 token。保留原始分數並獨立記錄回答完整性。DeepSeek 沿用舊請求名稱 `deepseek-v4-flash`，實際回傳名稱為 `deepseek-flash`。依供應商文件，舊名稱目前由 V4.1-Flash 提供服務，這個模型只產生描述性資料。[DeepSeek 官方文件](https://api-docs.deepseek.com/quick_start/pricing/)

補測回答於稍晚的時段重新收集，兩批各有自己的分母。品牌文字命中仍須核對子品牌、信義區店點及來源是否支持回答。10 月有 23 站完成主批次，11 月有 22 站，兩波均完成的 22 站可用來追蹤量測覆蓋，能見度升降仍待人工複核與配對分析。[跨波覆蓋表](matched-panel.csv)

## 驗證

全體 49 列的 [results.jsonl](results.jsonl) 檔案 SHA-256 為 `485b8e537cbebe4967f7eba5df36c796ad119daf1b283c79e9b86880657bbb12`。完整原始 HTTP 回應、AI 請求及回答、處理腳本與資料檔皆見 [逐檔雜湊清冊](manifest.json)。可在 repo 根目錄使用 `node research/outputs/xinyi-dining-h2-2026-wave2/provenance/runners/seal-november-evidence.mjs --verify` 離線核對。相關白皮書契約、實體前檢與輸出目錄回歸測試已通過。

學習紀錄候選：同一組問題需要分別驗證網站能否量測、回答是否完整、文字提及是否對應正確店點。
