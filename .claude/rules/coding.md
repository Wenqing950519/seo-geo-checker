# 程式規則（細則）

> 本檔是 `CLAUDE.md` / `AGENTS.md` 的 Engineering Rules 細則。

## 本專案實際結構

| 用途 | 位置 |
|---|---|
| 主程式 | `services/api/`、`apps/web/`、`packages/` |
| 測試 | `tests/regression/` |
| 量測核心 | Classic 用 `services/api/application/geo-measurement.js`，公開快檢用 `services/api/application/mcac-measurement.js` |
| 查詢規劃 | `services/api/application/query-planner.js` |
| 研究 profile | `research/lib/research-profile.js` |
| Provider | `packages/ai-providers/`（搜尋、結構化分析與用量紀錄） |
| Server | `services/api/server.js` |
| 研究 skill | `.agents/skills/geo-whitepaper-research/` |
| 研究工具鏈 | `research/work/` |
| Platform（Developer API、Console、SDK） | 不在本 repo：2026-10-21 起在 ls-labs `products/platform`（LSL-D-009） |

> 註：Contract 範本提到的 `src/` 與 `tests/` 在本 repo 對應 `services/api/`、`apps/web/`、`packages/` 與 `tests/regression/`。
> 2026-09-08 已依使用者明確要求完成目錄整理（D-026）；mock-api 僅是相容入口。不得新增第二份核心實作。

## 修改前

- 先讀相關模組、測試與對應規格。Classic 查 `docs/AI_TRUST_INDEX_V1.md`，公開快檢查 `docs/MCAC_V0.md`。修錯先寫可重現的失敗測試
- 明說**要改什麼**與**不改什麼**
- 採最小可驗證變更
- 不順手重構
- **不刪除未知用途的程式、資料或設定**

## 修改後

```bash
npm.cmd test
npm.cmd run typecheck
npm.cmd run test:coverage
```

- 執行相關測試、型別檢查與 lint。型別檢查只擋新增的錯誤，不得為了通過而放寬 `scripts/quality/typecheck-baseline.json` 或調低 `scripts/quality/coverage.cjs` 的下限
- 說明**未能執行**的驗證（例如需要 API key 或實站的部分）
- 提供變更摘要、風險、人工驗收步驟
- **測試失敗時不得宣稱完成**

## 上線前檢查

依工作區 `home/products/geocheck/ownership.json` 核對部署對象，以下舊服務檢查僅在確認仍適用且已有相應授權時執行。付費呼叫與部署各依當次授權，離線測試不呼叫真實供應商。

1. Render 保留 `GEMINI_API_KEY`、`PERPLEXITY_API_KEY`、`ADMIN_PATH_TOKEN`、`ADMIN_TOKEN`
2. 測 `POST /api/test-provider` 與 `POST /api/test-search-provider`
3. 用正確 `X-Admin-Token` 測 `POST /api/internal/research-profile`（錯誤密碼須回 401）
4. `npm.cmd test` 全綠
5. 白皮書批次前先估成本與地區限制

## 安全

- 不得將 API key、token 寫入程式碼或提交至 git（`.env` 已在 `.gitignore`）
- 後台路徑 `/<ADMIN_PATH_TOKEN>` 不得公開
- 憑證操作需在使用者授權範圍內，未獲授權先確認，已有授權不重問

## 分支

- 不直接在 `main` / `master` 上修改，走 feature branch
- 開始工作時查詢目前分支；不要依舊文件的分支名稱推定。
