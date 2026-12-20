# GeoCheck Classic 本機服務操作

Render 專案已於 2026-12-21 永久刪除（[D-055](../../docs/DECISION_LOG.md#d-055-render)）。以下指令與路由適用於本機 Node 服務。公開快檢、報告及舊網域轉址請查 [Cloudflare 路由與驗收](../../docs/CURRENT_STATE.md#render-retirement)。

Classic 的評分核心是 `AI Trust Index v1.0.0`：可見答案中的品牌採用率占 65%，已驗證第一方官方 URL 的來源證據占 35%。它不是 AI 模型的內部信任分數。`GEO Core` 保留答案層、來源層、原始 query-run 與 unknown；站內準備度與改善建議獨立呈現，不參與指數。

## 供應商角色

| 服務 | 用途 |
|---|---|
| Perplexity Sonar | 只執行已通過 DeepSeek＋規則驗證或人工凍結的查詢；量測答案採用與已驗證官方 URL 證據 |
| DeepSeek V4 Flash | 單站先辨識產業並產 5–8 題候選；白皮書逐站只做基本資訊與結構分類 |
| 本地確定性規則 | 抓取、站內準備度、內容可引用性、query-run 覆蓋與分數封頂 |

Classic 報告與白皮書 Skill 共用 `services/api/application/geo-measurement.js`。單站流程若 DeepSeek 產題失敗，系統不呼叫 Perplexity 且 AI Trust Index 顯示 unknown；不再用固定產業模板補題。有效回答未採用品牌或未引用官方 URL 才是 0；拒答、失敗與無法解析輸出不進分母。

## 本機設定

```powershell
Copy-Item .env.example .env
npm.cmd run mock-api
```

必要環境變數：

```env
DEEPSEEK_API_KEY=
DEEPSEEK_MODEL=deepseek-v4-flash
DEEPSEEK_MODEL_RELEASE=0731
PERPLEXITY_API_KEY=
PERPLEXITY_MODEL=sonar
PERPLEXITY_MIN_INTERVAL_MS=1500
ADMIN_PATH_TOKEN=
ADMIN_TOKEN=
DEEPSEEK_THINKING=disabled
```

本機 `LEGACY_HOST` 和 `SITE_ORIGIN` 用於測試轉址，不控制 Cloudflare 的正式規則。不要提交真實金鑰或密碼。

Perplexity 請求會在單一服務程序中排隊執行，預設於每次請求完成後至少間隔 1.5 秒再送下一筆，避免完整 GEO audit 的 authority 與 discovery 查詢形成瞬間突發流量。若供應商方案的速率限制不同，可用 `PERPLEXITY_MIN_INTERVAL_MS` 調整；設為 `0` 只適合測試環境。

## Classic 報告保存（選用 D1）

單站產品會以四個 discovery queries 觀測；每個自訂題都可選填，系統會保留已填題目並補足其餘名額。相同網站、相同自訂題組（或自動題組）與相同 pipeline 版本才會重用尚未過期的報告。成功報告會保留原始 query-run 與版本資料。若已啟用 D1 持久保存，重啟服務後仍可透過不可預測的報告 ID 讀取；抓取受限／失敗報告不保存。

公開快檢的 [Worker](../cloudflare/audit/wrangler.jsonc) 透過 `REPORTS_DB` 綁定 `geocheck-reports`。遷移檔位於 `services/api/migrations/`。本機 Node 服務另有選用的 D1 儲存功能，預設讓 `CLOUDFLARE_ACCOUNT_ID`、`CLOUDFLARE_D1_DATABASE_ID` 和 `CLOUDFLARE_D1_API_TOKEN` 留白，只使用程序內快取。程序結束後，本機快取不會保留。離線驗收不需要正式資料庫或金鑰。

## 本機抓取環境

在 repo 根目錄執行 `npm.cmd install` 時，`postinstall` 會準備 Playwright Chromium 與 Python Scrapling。Scrapling 重用 Playwright Chromium。以 `npm.cmd run mock-api` 啟動 Node 服務。

首頁擷取鏈為：原生 HTTP → Playwright → Scrapling dynamic → Scrapling stealth → Google Translate。每一級都以同一份 crawl-quality 規則比較，報告會保留各級診斷與最終 `fetchMethod`；因此 Scrapling 改善抓取能力，不會改變 GEO 計分或把缺失證據視為零。Scrapling 0.4.14 的靜態 fetcher 在目前 Python 3.13 / curl_cffi 組合會將有效 session 誤判為不存在，故不放進正式鏈。Scrapling 不使用 proxy、帳密、CDP、付費牆／登入繞過或 CAPTCHA solver，且僅應處理公開、授權且 robots.txt／服務條款允許的頁面。

本機不需要瀏覽器備援時，才設定 `DISABLE_BROWSER_FETCH=true`；此時安裝步驟會略過 Chromium。

## 本機 API

- `GET /healthz`：健康檢查。
- `GET /home`：網站首頁。
- `POST /api/audit-real-lite`：Classic AI Trust Index 健檢。
- `POST /api/test-provider`：DeepSeek 連線測試；必須帶 `X-Admin-Token`。
- `POST /api/test-search-provider`：Perplexity 連線測試；必須帶 `X-Admin-Token`。
- `POST /api/search-context`：單次 Perplexity 搜尋脈絡；必須帶 `X-Admin-Token`。
- `GET /api/rate-limit-state`：限流與儲存狀態；必須帶 `X-Admin-Token`。
- `GET /<ADMIN_PATH_TOKEN>/usage`：成本與 Token 摘要；必須帶 `X-Admin-Token`。

上述付費 probe 與營運狀態端點若未設定 `ADMIN_TOKEN`，一律回 401，不會降級成公開入口。Platform 的後臺環境、D1 migration、邀請及停機流程已移到 ls-labs `products/platform/docs/BACKEND_RUNBOOK.md`，本 repo 不再包含。

## 白皮書批次

```powershell
node .agents/skills/geo-whitepaper-research/scripts/run-ai-evidence-batch.mjs `
  --input research/inputs/<approved-sites>.csv `
  --master research/inputs/<approved-entity-master>.csv `
  --query-set research/inputs/<approved-query-set>.json `
  --output-dir research/outputs/taiwan-sme-2026 `
  --max-perplexity-calls 1200 `
  --max-deepseek-calls 400 `
  --concurrency 2
```

使用兩題人工凍結題庫時，每個新網站最多 3 次 Perplexity 與 1 次 DeepSeek；題庫必須先經 DeepSeek 草擬、人工審核並標記 approved。逐站 DeepSeek 只輸出研究描述 schema，不產生優化建議。若只想先排除抓取失敗，可使用 `run-rules-batch.mjs` 做零 API 預檢，但其 `ai_trust_index` 必須為 `null`。

## 測試

```powershell
npm.cmd test
```

測試包含演算法邊界、表面成熟偏差、Skill 同步、DeepSeek provider、robots 未知狀態、爬蟲、供應商設定、成本紀錄與健康檢查。
