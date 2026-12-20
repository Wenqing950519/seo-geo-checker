# GeoCheck

## LS-Labs GeoCheck 的 MCAC 判讀核心

在專案根目錄執行 `node scripts/mcac/replay.cjs`，即可用固定的合成案例重算品牌提及、官網引用、聯絡資料與行動入口。只需要 Node.js。題目與判讀方式見[方法白皮書](https://geocheck.lslabs.tw/whitepaper)，自備資料的格式、測試命令與授權範圍見[離線核心說明](packages/geo-core/mcac/README.md)。

## GeoCheck Core Classic

Classic 的 Render 專案已於 2026-12-21 永久刪除（[D-055](docs/DECISION_LOG.md#d-055-render)）。本機仍可執行 Node 服務。公開快檢由 Cloudflare 的 `geocheck-audit-api` 處理，舊網址的轉址與驗收見[營運現況](docs/CURRENT_STATE.md#render-retirement)。

本 repo 保留低成本研究量測、舊評分與方法版本，名稱為 **GeoCheck Core Classic**；暫停的 Dashboard 程式已於 2026-12-06 移除（[D-054](docs/DECISION_LOG.md)）。新版 MCAC、公開 GeoCheck 與 Platform 的維護歸屬已移至 `ls-labs`，依 [LSL-D-001](../home/docs/DECISION_LOG.md)。Platform（Developer API、Console、SDK、`platform.lslabs.tw` 各頁）的程式已於 2026-10-21 移到 ls-labs `products/platform`（[LSL-D-009](../home/docs/DECISION_LOG.md)），本 repo 不再含 Platform 程式；正式流量已於同日切到 ls-labs 的 Worker `lslabs-platform`，舊 Worker 已退役但保留，見 [CURRENT_STATE.md](docs/CURRENT_STATE.md) 的「2026-10-21 Platform 程式移交 ls-labs（已切換）」段。下方產品進度為歷史描述，以 [CURRENT_STATE.md](docs/CURRENT_STATE.md) 為準。

Classic 原 API 與批次執行命令保持相容，不新增自動 MCAC fallback、不借用 Platform 客戶額度。當前 HEAD 是遷移來源，不代表第一份白皮書使用的版本；白皮書方法須以其原研究紀錄核對。

GeoCheck 目前提供單站 AI 搜尋曝光診斷；此 repository 已按產品、核心規則、外部整合與研究資料分層。Developer API（Platform）的後臺、OpenAPI、SDK 與四家官方 adapter 已移到 ls-labs `products/platform`；本 repo 只留 MCAC 與 Classic 仍在用的 provider 層。

## 從這裡開始

```powershell
npm.cmd start
npm.cmd test
```

提交前另跑 `npm.cmd run typecheck` 與 `npm.cmd run test:coverage`，CI 也會跑這兩項。型別檢查以 `scripts/quality/typecheck-baseline.json` 記錄既有問題，只擋新增的錯誤；修掉既有錯誤後執行 `npm.cmd run typecheck:update` 收緊基準。覆蓋率下限寫在 `scripts/quality/coverage.cjs`，只能調高。

`npm.cmd start` 啟動 `services/api/server.js`，預設 port 8787。原本的 `npm.cmd run mock-api` 與 `node mock-api/server.js` 仍可使用。環境設定沿用 root `.env` 或 `mock-api/.env`，本次沒有搬移金鑰、用量或聯絡人紀錄。本機安裝與操作細節見 [服務操作說明](services/api/OPERATIONS.md)。

## 目錄

```text
geocheck/
├─ apps/
│  └─ web/                    # A：首頁資源、報告組裝、analytics（Platform 頁已移到 ls-labs）
├─ packages/
│  ├─ geo-core/               # evidence、site-analyzer、query-generator、scoring
│  ├─ crawler/                # HTTP / browser / Python 抓取及技術探測
│  ├─ ai-providers/           # Perplexity、DeepSeek、結構化模型 router
│  ├─ monitor/                # 僅邊界說明，尚無排程服務
│  └─ shared/                 # errors 與現有環境載入
├─ services/api/              # 現行 HTTP、application、storage、guards、D1 migrations
├─ tests/                    # regression、目錄相容與 HTTP 檢查
├─ scripts/                  # runtime 安裝、整理驗證工具
├─ research/
│  ├─ inputs/                # 候選池、凍結題庫、entity master
│  ├─ outputs/               # 各次實驗結果；不覆寫、不視作產品快取
│  ├─ sources/               # 外部原始資料與取得紀錄
│  ├─ work/                  # 候選資料整理工具
│  ├─ scripts/               # 批次與模型驗證 CLI
│  ├─ lib/                   # entity 檔案讀取與 research profile
│  └─ *-audit-2026-08-21/    # 原有研究審計及歷史證據
├─ docs/                     # 共同決策、API/架構、strategy、research、archive
├─ archive/                  # 舊 seo-geo skill 與封裝；非產品程式
└─ mock-api/                 # 相容入口與既有私有 runtime 檔案，不新增實作
```

這是同一套 Node 專案的模組整理，尚未轉為多服務部署或可獨立發布的 npm workspaces。爬蟲有外部 I/O，因此放在 core 外；商家報告放在 A，避免將中文文案變成 SDK 契約。query planner 仍混有生成／選題，暫留 application，純驗證的下一步抽取見 TASKS。

## 文件導航

| 想做什麼 | 入口 |
|---|---|
| 接手 Platform（Developer API）的產品／安全與實作設計 | 已移到 ls-labs `products/platform/docs/`，指引見 [docs/developer-api/README.md](docs/developer-api/README.md) |
| 理解現在怎麼運作 | [CURRENT_STATE](docs/CURRENT_STATE.md)、[ARCHITECTURE](docs/ARCHITECTURE.md) |
| 確認 A／B 與 API 範圍 | [PRODUCT_BOUNDARY](docs/PRODUCT_BOUNDARY.md)、[API_CONTRACT](docs/API_CONTRACT.md) |
| 看後續順序 | [TASKS](docs/TASKS.md)、[路線與架構對照](docs/strategy/ROADMAP_ALIGNMENT.md) |
| 找搬走的舊檔／判斷是否可刪 | [整理紀錄](docs/maintenance/REPOSITORY_CLEANUP.md)、[完整搬移表](docs/maintenance/layout-migration-2026-09-08.json) |
| 研究與治理 | [docs 索引](docs/README.md)、[research 索引](research/README.md) |

新增檔案先選定責任位置；產品實作不放 `mock-api`，實驗輸出不放 docs 根目錄，下載／暫存放忽略版控的 `tmp/`。歷史論述與來源保持原文，用搬移表定位舊路徑，不將過去證據改寫成目前結果。
