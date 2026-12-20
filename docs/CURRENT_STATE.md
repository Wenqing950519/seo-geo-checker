---
type: current-state
project: GeoCheck
last_updated: 2026-12-21
tags:
  - geocheck
  - current-state
---

> [!note] 本檔原名 `CURRENT_OPERATIONAL_STATUS.md`，2026-07-25 移入 `docs/` 成為 Contract 指定的 `CURRENT_STATE.md`。
> 內容未經改動。此檔為營運現況的共同事實來源；狀態變更時必須更新此處，不得只寫在對話或記憶中。

# GeoCheck 當前運作狀態

<a id="render-retirement"></a>

## 2026-12-21 Render 專案已永久刪除

依 [D-055](DECISION_LOG.md#d-055-render)，Classic Node 服務僅保留本機執行與研究用途。Render 於台北時間 00:42 暫停，隨後整個專案永久刪除。沒有可恢復的 Render 服務、後台、研究代理或自動部署。較早段落中的 Render 設定、金鑰與實測皆為歷史紀錄。

| 入口 | 現行處理位置 | 00:48 刪除後 GET 驗收 |
|---|---|---|
| `geocheck.lslabs.tw` | 首頁由 `geocheck-public` 提供，公開快檢及報告由 [`geocheck-audit-api`](../services/cloudflare/audit/wrangler.jsonc) 處理，報告使用 D1 `geocheck-reports` | 首頁 200，查詢不存在的工作回 404 JSON。未送出付費檢測 |
| `geocheck.tungowo.com` | Cloudflare 代理 AAAA `100::` 搭配 Single Redirect，精確比對主機名稱。兩者需一併保留 | 首頁、`/privacy` 和 `/report/x` 直接 301 到正式站，保留路徑和查詢字串 |
| `geocheck.lisheng.cv` | Cloudflare 代理 CNAME 指向 `geocheck-web.pages.dev` | 首頁 308 到正式站 |
| `seo-geo-checker.onrender.com` | 原服務已刪除 | 首頁 404，舊書籤無轉址 |

本機 `LEGACY_HOST` 只影響 Node 的轉址測試。正式站健康檢查請依上表區分首頁與 API。本機 `/healthz` 不適用於正式網域。完整步驟見 LS-Labs 工作區 `work/2026-12-21-render-retirement/README.md`。

## 2026-12-19 sitemap 列入日文入口（已部署）

GeoCheck 入口的日文版 `https://geocheck.lslabs.tw/ja/` 由 ls-labs 的 `geocheck-public` Worker 提供（ls-labs `2b1a3769`），2026-12-19 查核線上回 200，頁面自帶四語 hreflang 與指向自身的 canonical。入口頁不在本 repo，但這個網域的 `robots.txt` 與 `sitemap.xml` 仍由本 repo 的 Pages 專案 `geocheck-web` 提供，所以 `apps/web/public/sitemap.xml` 新增 `/ja/`，四個入口語版互列 `zh-Hant-TW`、`zh-CN`、`en`、`ja` 與 `x-default`。白皮書與法務頁沒有日文版，條目不變。`tests/cloudflare-pages-build.test.js` 會擋住入口語版漏列，以及入口以外的日文網址。

改動前線上 `https://geocheck.lslabs.tw/sitemap.xml` 與舊檔逐字相同，沒有 `/ja/`。`geocheck-web` 連接 GitHub：正式版來自 `main`，推送其他分支會產生預覽部署，合併進 `main` 即自動部署正式版。`main` 要求 `verify` 檢查通過，不能直接推送；本次依使用者授權經 #31 合併（`180150b`）。合併後同日查核，線上 sitemap 與 `main` 的檔案逐字相同，共七個網址、含 `/ja/`。入口日後增減語版時，這份 sitemap 要同批修改。

## 2026-12-06 移除暫停的 Dashboard 程式

依 [D-054](DECISION_LOG.md)，Product A Dashboard 的前端、後端、Worker 設定與專屬測試已自本 repo 移除，共 72 個檔案；`services/api/server.js` 不再掛載 `/app-api`、Google 登入與 `/app` 靜態檔。2026-10-21 段落所列「本分支保留」的 `google-oauth-http.js` 與 `payments/newebpay-periodic.js` 也一併移除，其餘保留項不變。下方各段關於 Dashboard 的敘述均為當時的歷史紀錄，不再代表本 repo 的程式現況。

移除後 `npm.cmd test`（55 段、60 個測試檔）、`npm.cmd run typecheck`（基準由 75 降為 64）、`npm.cmd run test:coverage`、`npm.cmd run test:pages` 與 `npm.cmd run build` 全數通過。`npm run build` 現在只產生 Pages 成品，不再產生 `dist/dashboard`。

線上部署本次沒有變更，也沒有查核。`geocheck-dashboard` Worker、Pages 專案 `ls-labs-app`、Dashboard 的 D1 資料庫與 secrets 是否下線，以及 `app.lslabs.tw`、`/app` 轉址、Google OAuth 回呼登錄與隱私權頁文字的處置，都待使用者決定。最後包含 Dashboard 程式的提交是 `63b29dd`。

## 2026-12-05 信義區白皮書研究：四波收數完成與整包校驗

D-022 的四波收數已完成：9 月 9 日、10 月 15 日、11 月 10 日、12 月 4 日。49 個網站輸入中，完成主批次的站數依序為 37、23、22、24；10 月起改採精確店點對應，16 個共用根網址每月保留為 unknown。10 至 12 月另以 4,096 token 重收完整回答 69、66、72 筆，12 月再以核准替代頁補到 6 筆。各月紀錄見 [11 月](../research/outputs/xinyi-dining-h2-2026-wave2/README.md)、[12 月](../research/outputs/xinyi-dining-h2-2026-wave3/README.md)、[12 月缺測補查](../research/outputs/xinyi-dining-h2-2026-wave3-gap-recovery/README.md) 與 [四波對照](../research/outputs/xinyi-dining-h2-2026-waves0-3-aligned/README.md)。

12 月 5 日離線重算四波，各月 README 的數字全部重現，0 項不符。10 月清冊有 18 個網頁原始檔因提交時的換行轉換對不上，與既有更正紀錄一致，沒有新增差異。重算另確認兩件影響解讀的事：同一波內每一題的所有重複提問都拿到相同的引用清單，所以每月實際是三次獨立檢索；以 63 家店點比對同一批回答，10、11、12 月各有 5、6、10 家出現在某一題的過半回答，其中數家因網站缺測而不在原本以網站為單位的表內。四波引用的 63 個網址沒有一個落在納入店點的官方網域。店點層結果為候選分析，34 組文字命中仍待人工複核。詳見 [整包校驗紀錄](../research/outputs/xinyi-dining-h2-2026-audit-2026-12-05/README.md)。

11 月、12 月、補查、對照表與校驗資料夾尚未提交進 Git。研究登錄的狀態列與閘門仍停在收數前，未改動。白皮書全文、分組比較與對外發布均未開始。

## 2026-10-22 雲端出口隔離（已部署並完成容器內實測）

安全修補 `781f1b8` 與後續修正 `719fb65` 已上線。audit Worker 最終版本為 `bc2c8fa4-2c75-41f8-9847-5363a0a67d6a`，2026-10-22 13:22Z 起承接 100% 流量。容器一般 Internet 出口關閉，指定主機交由 ContainerProxy 的受控 gateway／provider 路由，其餘請求明確回 `403 egress_denied`；真實 provider 金鑰留在 Worker。修正 Workers 不支援的 DNS fetch `redirect: "error"`，改為 `manual` 並拒絕轉址回應。

21:20（台灣時間）在正式 `audit-report-render` 與 `audit-runner` 容器內以同一固定探針完成實測：受控 robots 抓取 200；直接 HTTPS、直接 IP 連線及 provider 禁止路徑均明確 403；容器僅持有 provider 佔位值。兩者探針 SHA-256 均為 `6517b41b77084d9115f00095c83b33d4e2cdf836de21095bd64c55cb7b01001d`、退出碼 0。一般 timeout／連線重設不計為通過。SSH 在容器狀態恢復後仍出現握手 400；本次改以私有 service binding 呼叫原生 container exec 完成，未將任意命令或診斷介面公開。

21:22 已移除臨時 RPC 方法與診斷 entrypoint，正式 Worker 內容及 19 項健康／既有報告／不存在診斷路徑檢查通過；容器映像與應用設定維持原值，SSH 公鑰數 0、queued／running 工作均為 0。完整 GeoCheck 測試（含 26 項出口安全測試）、實際 workerd 回歸與 home 235 項測試通過。本輪未新增付費檢測或呼叫付費 provider，不能替代付費工作端到端驗收。原始收據與前輪 SSH 失敗歷史統一見 [跨站審計報告](../../docs/audits/2026-10-22-site-security-seo.md)。

## 2026-10-21 audit 失敗明細與入口網址轉址（已部署）

- **合併**：#15（audit 失敗時把實際錯誤的 message／stage 寫進 D1 `diagnostics_json.failure`，`2eb0317`）、#16（送檢前探測可達入口網址：apex↔www、https↔http，每一跳都做 SSRF 檢查，`82c2d23`）。
- **部署**：audit Worker 版本 `f6982898-d41f-4460-a1e0-6f7f7cb1fcfa`，100% 流量（2026-10-21 12:20Z）。回復：`npx wrangler rollback 2308688f-c77d-44ff-843f-19031694289f --name geocheck-audit-api`。
- **驗證**：noodle3.com.tw 的 `entry_url` 為 `https://www.noodle3.com.tw/`，`browser_run` 成功，不再是 `translate_fetch`；www、http、帶斜線三種寫法命中同一份報告。

## 2026-10-21 Platform 程式移交 ls-labs（已切換）

> [!note] 本段原屬分支 chore/platform-moved-to-ls-labs-2026-10-21，已由 #19 於 2026-10-21 合併（`413b3f7`）。`platform.lslabs.tw` 已改由 ls-labs 的 `lslabs-platform` 服務（LSL-D-009「上線」段）；舊 Worker `geocheck-developer-api` 已退役、Workers Builds 已斷開，Worker 本身保留。

依 ls-labs LSL-D-009（使用者 12 項決定），Platform 的程式、測試、D1 migration、SDK、scripts、文件與公開頁已複製到 ls-labs `products/platform/`（PR #11），新 Worker 名稱 `lslabs-platform`。來源是本 repo `f94ee85`，不帶 Git 歷史；歷史與 blame 留在本 repo，要追就從 `f94ee85` 往回看。

- **本分支刪除**：`services/cloudflare/developer-api/`、`services/developer-d1-gateway/`（Worker 已退役，決定 6）、`apps/developer-console/`、`packages/sdk/`、`services/api/developer-api-migrations/`、`scripts/developer-api/`、`docs/developer-api/`（改成一頁指向 ls-labs 的 README）、Developer API 程式樹（`developer-api-http.js`、`developer-api-prototype`、`developer-platform-service`、`developer-points-service`、`developer-mcp-research`、四個 store、`developer-credentials`、`portaly-*`）、`apps/web/public` 的 Platform 頁與 logo／字型、20 個 Platform 測試檔（其中 4 個把 Classic 部分拆出另存）與 `tests/fixtures/portaly/`，以及對應的 npm scripts 與只給 Platform 用的依賴（`zod`、`@modelcontextprotocol/*`、`agents`、`typescript`、`esbuild`）。`services/api/server.js` 不再掛載 Developer API 與 Platform 頁。
- **本分支保留（Classic、MCAC、Dashboard 仍用）**：`services/api/google-oauth-http.js`（Dashboard Worker）、`services/api/payments/newebpay-periodic.js`（Dashboard 計費測試）、`packages/geo-core/evidence/brand-match.js`、`packages/shared/env.js`，以及 MCAC 用的 provider 層四檔：`application/official-search-providers.js`、`official-engine-profiles.js`、`provider-costs.js`、`ports/search-provider.js`。
- **兩邊各有一份 provider 層**：ls-labs `products/platform/api/` 有同名四檔，本 repo 的四檔檔頭已註明。Platform 模型與價格依 LSL-D-002、MCAC 依 LSL-D-006 各自變更，兩邊不會自動同步；等 MCAC 移進 ls-labs 時再合成一份。
- **測試拆分**：Platform 頁的斷言（`public-surface-claims`、`favicon-version`、`design-tokens`、`cloudflare-pages-build`、`dashboard-frontend` 的 Console 段）已移到 ls-labs `tests/platform/public-surface.test.js`，這裡保留 Classic 部分；Classic 伺服器路由、audit Worker 設定、公開頁信箱掃描與 Pages Worker `/terms` 拆成 `tests/server-private-routes.test.js`、`tests/cloudflare-audit-worker-config.test.mjs`、`tests/classic-public-pages.test.mjs`。
- **`apps/web/public/_redirects`**：被刪的 Platform 路徑全部 308 到 `https://platform.lslabs.tw/` 的新路徑。這個檔案原本和 Developer API Worker 共用資產目錄所以只能寫相對路徑，Platform 搬走後只剩 Pages 使用。
- **切換前提與回復**：合併前須先完成 ls-labs 的 cutover runbook（新 Worker 部署、secrets、無流量驗證、Workers Builds 綁定、queue consumer 與網域切換）並在 Dashboard 斷開 `geocheck-developer-api` 的 Workers Builds，否則本 repo main 的建置會因 `services/cloudflare/developer-api` 不存在而失敗。合併後若需要回復舊 Worker，從 `f94ee85` 部署（本分支之後的 main 不含 Platform 程式）。
- **仍待辦**（流量切換已完成）：`geocheck-developer-d1-gateway` 退役。2026-11-29 已移除退役 Pages 專案 `ls-labs-developers` 的本機轉址設定；GeoCheck 既有網址的接手規則見 [Pages 路由](../services/cloudflare/pages/README.md)。`docs/DECISION_LOG.md` 與 `docs/research/`、`docs/strategy/` 的歷史內文提到的舊路徑可從 `f94ee85` 追溯。

## 2026-10-21 公開快檢改用 MCAC（已上線）

依使用者授權與 LSL-D-006（ls-labs repo），公開快檢從 Classic（AI Trust Index v1）改為 MCAC 0.2.0：每次問 AI 推薦題 2、事實題 1、行動題 1，四項分開判讀，未知不等於 0。規格正本為 `docs/MCAC_V0.md`。2026-11-15 起（LSL-D-011）報告首屏另給 0–100 的 AI 可見度總覽分，四項都量到才給分，配分見規格的 Overview score。

- **合併**：#9（報告頁與 llms.txt 不寫模型名稱）、#10（`AUDIT_ADMISSION_ENABLED=true`）、#6（MCAC 版首頁與白皮書，拿掉「檢測改版中」提示）、#11（檢測共用一個容器）。
- **部署**：audit Worker 版本 `bda73130-2048-47e0-a600-f4dcd680fa10`，100% 流量，`/healthz` 的 `admission_enabled`、`limits_configured` 都是 true。
  - 回復：`npx wrangler rollback 55470fbd-4019-4d7e-a405-117e0d20b23a`（同一套程式，開關關閉）。
  - 之後的版本：#13 拿掉 `geocheck.lisheng.cv/report/*` 路由後為 `5592ab2b`；#15、#16 部署後為 `f6982898`（現行，見最上段）。
- **實測發現**：
  - 每份檢測原本各開一個容器，結束後不會馬上釋放，連續檢測會碰到容器上限而失敗。#11 改為共用一個容器，上限調為 3。
  - 天下三絕在正式環境讀不到網站，四項都是未知、沒有問 AI。雲端瀏覽器回 422，容器的其他抓取方式也都失敗，可能是網站擋雲端 IP。
  - 失敗的檢測也算入單一 IP 的次數。
- **新版入口**：ls-labs `products/geocheck` 的 `geocheck-public` Worker 會用 zone 路由擋在 geocheck-web Pages 前面。
  - 白皮書、法務頁與 `/assets` 仍由本 repo 的 Pages 提供。
  - 切換狀態以 ls-labs 的 `products/geocheck/README.md` 為準。
- Classic 程式與 AI Trust Index v1 保留給研究批次與舊報告；以下 2026-09-02 起的 AI Trust Index 段落是歷史紀錄。

## 2026-10-19 Platform Claude 改用 Haiku 5.5（已部署）

依 LSL-D-002，`anthropic-web` 改用 `claude-haiku-5-5`（effort `low`、輸出上限 4,096）。同日第三輪受控驗收 plan v3 以 19／20 通過門檻，唯一失敗為 Claude 一輪 `citation_missing`；證據見 [smoke](developer-api/evidence/official-smoke-2026-10-19.json) 與 [benchmark v3](developer-api/evidence/controlled-benchmark-2026-10-19-v3.summary.json)。使用者推送 main（`0663ba2`）後，Workers Builds 版本 `bba243c5-61bc-44e1-bc1a-6398703d8d02` 為 100% 流量，取代 `091c3d90-5458-49e7-951c-5fb522bb604d`。

部署後線上第一方模組與 `0663ba2` 一致，secret 名稱、bindings、環境變數與前一版相同，日／月客戶預算仍為 NT$200／2,500、內部 NT$500／3,000、單工作上限 NT$12；Platform 首頁與文件顯示 `claude-haiku-5-5`，`/healthz` 就緒，未授權請求照舊拒絕。未做部署後真實量測，正式路徑尚無 Haiku 5.5 量測觀測。下方各段「正式仍為 Haiku 4.5」為當時狀態。

## 2026-10-16 Platform MCP provider 回應排錯

正式維護版本 `31584707-658c-402e-bffb-6a5b2c394f93` 已取代下方 10/15 初版，100% 流量。Grok 抽測兩筆指定失敗量測共五個引擎均記錄搜尋 0 次，舊驗證器卻標 `provider_invalid_response`；現改為 `provider_search_not_executed` 並保存未成功的 `response_observation`，保持失敗／扣量與成本規則。Claude 解析器另修正只保存搜尋前開場白的問題。修補未改模型、提示詞、搜尋選擇、輸出上限或預算；正式仍為 Haiku 4.5。歷史沒有完整上游 raw，不能補回丟棄的回答或把舊 Claude 成功視為完整答案。操作及受控驗收見 [MCP 排錯紀錄](developer-api/MCP_RESEARCH.md#2026-10-16-未搜尋誤分類與-claude-答案解析修補) 與其證據。使用者已回報 Grok Bot 實際提交研究量測，10/15「尚未設定」僅為當時狀態。

## 2026-10-15 Platform 研究 MCP（已部署、研究通道已啟用）

依本次使用者授權與 LSL-D-004，現有 Developer Worker 新增 `/mcp`、專用研究 token 的管理端、D1 研究授權與工作歸屬、預設關閉的 MCP 開關及每研究身分一筆 active job 的原子限制。研究工作走 `agent` 內部通道，不建立客戶額度預留，仍記錄供應商成本並受內部預算限制；一般使用者的 MCP 執行尚未開放。

正式版本 `d3976e10-3245-4d0d-83a7-62b7505fb36e` 為 100% 流量；`0006` 已套用，MCP 已啟用。部署包取正式 source map 的 provider 程式，保留 Haiku 4.5、所有公開資產及既有 bindings／預算，未發布本機 Haiku 5.5 或定價草稿。Cloudflare 擁有者以獨立研究 pepper 建立專用 token，憑證只存本機忽略的 `.env`，沒有讀取／輪替既有應用程式管理員 key。內部預算仍為日 NT$500、月 NT$3,000、單工作預留 NT$12。

真實量測 `msr_1c4f6ad6-42c9-451d-a53a-bba074cc3628` 四引擎均成功、有回答及引用，成本記錄 NT$3.329724、未知成本 false、客戶扣量 0。標準 MCP client 驗證三項工具、去重重送不新增請求（總計 4 provider attempts）、匿名／錯誤／客戶 key 拒絕、唯讀權限、跨研究身分隔離及撤銷。前後客戶額度與成本彙總一致，公開頁及客戶 API 回應雜湊一致。證據見 [部署驗收](developer-api/evidence/mcp-release-2026-10-15.json) 與 [真實量測](developer-api/evidence/mcp-research-smoke-2026-10-15.json)。服務與標準 client 已驗證；使用者 Grok Bot 連接器尚未設定，不得稱 Grok 已接通。操作與可直接交付的接入 prompt 見 [研究 MCP](developer-api/MCP_RESEARCH.md)。

## 2026-10-15 白皮書 Wave 0 重新驗證與 Wave 1 收數

9 月資料集的 111 筆探索判定與 37 個分數已離線重現，但原報告抽核的 11 個品牌頻次中有 5 個與原始答案不符。49 個根網域實際映射 60 家店點，另有 3 家納入店點沒有官方網域映射；舊共用網域前置檢查會消掉路徑，修正後 16 個根網址需重新確認實體歸屬。下方歷史「Wave 0 正式完成／霸榜／WAF」等文字不得直接用作已驗證研究結論。原始資料保留，更正與逐項來源見 [Wave 0 更正紀錄](../research/outputs/xinyi-dining-h2-2026-wave0/ERRATA-2026-10-15.md)。

10 月已採集 103 個公開網址，保存 87 份 HTTP 回應及 16 筆連線失敗紀錄。Wave 1 維持原 49 個網站輸入：23 個 pipeline 成功、10 個抓取失敗、16 個實體對應未決。原批次 69 筆探索回答中 55 筆截斷；另以相同核准三題與提示詞、僅提高輸出上限至 4096，重收全部 23 站共 69 筆完整回答，另存 completion-supplement，不覆寫原分數。兩批合計 184 次實際 AI 請求；來源、參數、回應 ID、完成狀態與部分費用均保存。自動品牌命中仍需分店語意複核，不能把補測與 9 月直接合併為趨勢。完整性與人工複核缺口見 [10 月資料紀錄](../research/outputs/xinyi-dining-h2-2026-wave1/README.md)；本月觀測檔已形成，不表示全文可發布或所有網站量測成功。

## 2026-10-02 公開 SEO 修復（已部署，三個 LS-Labs Ahrefs 新掃描驗收通過）

Geo 原始修復 `358265367607492e5cd06986dbb199af98a9af7f` 與 demo 內鏈 `4e0ab9c82f10eb11249cd81565f6034b3acb640b` 已推送正式 main，GitHub Cloudflare Pages／Workers Builds success。最新 Platform Worker `6204b967-2b1d-48d0-8a14-4ea96f8bc9f1` 為 100% 流量；Geo Pages `6fb0936e-10ff-4981-8c2f-97dd9c51f9c3` success，精確來源為 `4e0ab9c`。

Platform 公開 GET／HEAD 的 HTTP 版本 301 到相同 HTTPS path/query；首頁／文件別名 canonical 收斂，sitemap 只列 `/`、`/docs`，OG／Twitter 齊備。API POST、OAuth、Console 路由與金流狀態保持既有邊界。Geo 首頁 mailto 正常，不再生成 email-protection 壞連結；demo／歷史白皮書 metadata 與首頁「介面示範」入口已驗收。法務頁保留 noindex,follow 並移出 sitemap，白皮書保留歷史 65/35 方法。

10/2 Ahrefs GeoCheck、Platform、LS-Labs Public Web 均 Completed、Health Score 100、errors 0。原生 export 確認舊 Geo orphan 是 `/demo`、舊 Platform orphan 是兩個 developers 別名；新掃描已無這些警報。Public Web 補上兩個子站的 sitemap URL sources 後，6 個 sitemap 假警報消失，最新 12:58 crawl 完成。100 分不代表 warning／notice 為零，索引意圖不為追分而變更。

GSC `sc-domain:lslabs.tw` 基線選定 9/2–9/29：5 點擊／175 曝光；日期表只含 9/11–9/29 共 19 列，未補零。明確頁面篩選查詢支持 Jev 與 CTR 摘要修訂；Home commit `297eff29663e3affcacf8a6b3d2fc50b516dce09`、Pages `62e9522f-0743-465c-b5c7-b6fa5268f910` success，正式摘要／OG 一致。先重現兩項失敗，再修復；完整 Home 115 tests 通過。Geo 原始成品 10 項、內鏈相關 3 項、ASSETS 15 路由、既有 Geo 回歸與 50 組正式 URL／method 驗收已保存。保留正本其他 dirty 修改，未建立第二份 LS checkout。

整體五項工單尚未全部完成：chain.tw HTTP 裸網域仍 522，現有 Cloudflare 帳號無該 zone；黑客松 Vercel 子站 robots／sitemap 404，缺正本及部署存取。兩項未部署修復成品已備妥。Ahrefs 原生 affected-URL、四專案 completed crawl、GSC 原生 ZIP／頁面篩選觀測已取得，不能沿用「未登入」的中間狀態。尚無修復後排名／流量／AI 引用提升證據，各專案資料不可相加。證據正本：`C:/Users/eason/Documents/Codex/2026-10-02/new-chat/outputs/seo-repair-progress-2026-10-02.md` 與同目錄 ZIP／JSON／CSV。

## 2026-09-26 所有權與改版準備

依 [LSL-D-001](../../home/docs/DECISION_LOG.md)，本 repo 擁有 **GeoCheck Core Classic** 研究通道，保留暫停 Dashboard。新版 MCAC、公開產品與 Platform 的維護歸屬為 `ls-labs`。Platform 程式、資料與正式部署尚未移交；目前僅建立治理、遷移清單與本機新版入口。未執行付費 API、未更改 admission、未切換正式流量。來源與部署擁有者見 [ownership.json](../../home/products/geocheck/ownership.json)。

## Platform 改用 Portaly（2026-10-15，四頁已部署）

依 [LSL-D-003](../../home/docs/DECISION_LOG.md)，金流改為 Portaly Payment、預付點數（1 點＝NT$1）。Platform 計費頁已在本機改為儲值方案頁（自訂金額 NT$100–10,000，完整觀測扣 8 點；定價已於 2026-10-15 確認），條款新增點數規則，退款與隱私頁對應更新；付款仍關閉。四頁已於 `dead736` 部署，Worker `8c4a4f0a` 正式站 15 項驗收通過；未註冊、寄信、上架或收款。人工步驟與 Email 草稿見 [Portaly 送審準備](developer-api/PORTALY_READINESS.md)。下段綠界紀錄保留為歷史。

## Platform 金流準備（2026-09-20，公開草案已部署）

依使用者授權，Platform 專用計費／條款／隱私／退款草案、首頁／文件／Console 入口與手機導覽修正已部署。原始碼 `7d52188`、`d7e32fa` 已推送，正式站七頁內容一致；29 項網址檢查及桌面／手機瀏覽器驗收通過，完整 geocheck 測試與 home 66 項測試通過。D-053 已確認個人一般賣家與預付優先。付款維持關閉，尚未送件、付款交易、退款或金流開通；人工申請由使用者接續。尚缺單價及交付條件、個人預付承作及履約保障答覆、KYC，以及帳本／退款／清理的實作驗證。版本與證據見 [綠界送審準備](developer-api/ECPAY_READINESS.md)。

## 最新產品方向（決策不等於實作）

> [!important] 2026-09-14 起以 D-051 為準
> LS-Labs 已由 SaaS 營利路線重設為研究室定位。本節以下所有 SaaS 商業路徑的描述均已被 D-051 取代，保留僅供追溯。
> 目的優先序：**1. 持續發表衝流量、以後台數據為成果 ｜ 2. 學習與實踐 SEO／GEO 的場所、對外對話的媒介 ｜ 3. 在不影響 1、2 的前提下迭代 GeoCheck 與 Platform 作為 MVP 能力佐證**。
>
> - `lslabs.tw` 研究發表 = 主軸；`geocheck.lslabs.tw` 與 `platform.lslabs.tw` = 續行迭代；`app.lslabs.tw` Dashboard = **暫停推進，程式碼保留不刪**。
> - Platform 未來計費改 **usage-based**，實際開通取決於金流審核；審核通過前不得宣稱可購買。
> - **不封存 Platform、不刪除 Dashboard 程式碼、不停用任何網域。**
> - 完整決策與邊界見 `DECISION_LOG.md` D-051；跨 repo 的方向正本見 `../DIRECTION.md`。

`[已被 D-051 取代]` 依 D-040／D-041／D-046，產品方向曾確認為「短測引流 → SaaS Dashboard → 診斷型 Agent」，Developer API 作共用四引擎量測基礎並可作外部技術產品；未來台灣付款優先採藍新金流。Dashboard Paid Beta 契約為 TWD 330／訂閱週年月、6 個 active Projects、每期共享 24 次手動更新與固定 Asia/Taipei 每日最多 6 次；Free 為 2 個 active Projects、每週自動追蹤、無手動更新。這是待驗證的 Beta 商業契約，不是實收、毛利或留存證據。付款、排程與 provider runner 均必須預設 admission closed；目前沒有可據此新增的遠端 D1、Worker、藍新商店、正式扣款或公開流量證據。

`[待執行 2026-09-14]` D-047 階段 2 後 A 的排程 admission 為 `true`，remote D1 有一筆 `next_run_at=2026-09-18T05:38:05.804Z` 的 tracking plan（`dashboard_question_sets` 為 0 筆，故目前不會產生 provider 呼叫）。依 D-051 Dashboard 已暫停推進，`DASHBOARD_ADMISSION_ENABLED` 與 B 的 `internal_admission_enabled` 應關回 `false`。此為使用者操作，**尚未執行**。

`[全站三層品牌系統改版與正式發佈 2026-09-12]` 依 D-048、D-049 與品牌手冊規範，全站完成品牌層（LS-Labs）、能力層（GeoCheck）、交付層（Audit、Monitor、Platform）重構。
- 程式碼已合併至 `main`（commit `e3935c4`）並推送至 GitHub origin。
- 靜態 Pages 成品已部署至 Cloudflare Pages：
  - `geocheck-web`（`geocheck.lslabs.tw`、`geocheck.lisheng.cv`）更新為含全新規範頁（`brand.html`，三 Tab、色碼複製）、新版深色雷達 Hero 之免費速測頁與全站法務頁面。
  - `ls-labs-app`（`app.lslabs.tw`）更新為獨立構建之 Dashboard 成品（`dist/dashboard`）。
  - `ls-labs-developers`（`developers.lslabs.tw`）更新為新版 Platform 品牌靜態資源。
- Cloudflare Workers 已部署更新：
  - `geocheck-developer-api`（version `50489e7b`）綁定新靜態資源並啟用 `platform.lslabs.tw` 路由；`https://platform.lslabs.tw/healthz`、`/`、`/docs`、`/console` 實測均回 HTTP 200。
  - `geocheck-dashboard`（version `ebd8a85e`）掛載 `app.lslabs.tw/app-api/*` 路由。
- 本機 51 項回歸測試與 SDK 建置 100% 通過。

`[本機後端 foundation 2026-09-10]` Product A Dashboard 已新增 feature-gated 的 `/app-api/v1` 契約、Project membership、週追蹤 Run／evidence schema、SQLite 測試 store 與隔離測試；它使用獨立 `gds_` session、Dashboard admin credential 與 `dashboard_*` tables，不能存取 Developer API key、tenant、quota、cost 或 `/v1/console`。Tracking Run 寫入仍只允許可信的 Product A orchestration，而非 browser client。

`[Google Cloud 設定進度 2026-09-10]` 已建立獨立 GeoCheck Google Cloud project（Themap project 未變更）、啟用 Search Console API、建立 external consent screen 與單一 Web OAuth client，並登錄 A normal／A GSC／B 三個固定 callback URI 及 `webmasters.readonly` scope。Google branding 已保存正式首頁、隱私政策與服務條款 URL；授權網域為 parent domain `lisheng.cv`，可涵蓋 `geocheck.lisheng.cv`。GSC callback 只呈現可匹配 Project 網域的 property，待使用者明確選擇才建立 connection。B 的跨 Worker PKCE state migration 已套用到獨立 B D1，並已部署同源 `https://api.geocheck.lisheng.cv/developers-console`（HTTP 200）；未設 OAuth secret 時 B login start 確認回 503／`no-store`。A 的 runtime persistence、OAuth runtime secrets、網域驗證／scope verification 與受控 live smoke 尚未完成。現有 OAuth client secret 曾出現在自動化觀察中，必須先人工旋轉後才可存入 secret store；故 A GSC 仍 feature-gated，沒有 Google 核准或公開可用的證據。

`[公開頁驗證 2026-09-10]` 正式 `https://geocheck.lisheng.cv/privacy`、`/terms` 與 `/refund` 曾回 HTTP 404；根因是既有 Cloudflare Pages artifact 沒有包含新靜態檔，而非 Render 發佈問題。已將可重現的 Pages artifact（`apps/web/public` 加上 `apps/web/app`）部署至既有 `geocheck-web` Pages project；三個法務 URL 均直接回 HTTP 200，`/app/` 回 Dashboard HTML，`/app/app.js` 回 JavaScript。`/api/*` 與 `/report/*` 仍保留給 audit Worker。這使 Google branding URL 可被驗證，但不代表 OAuth scope 已獲核准。

`[B Console 同步 2026-09-10]` `https://api.geocheck.lisheng.cv/developers-console` 已部署 version `02480ab7-4500-467a-b33b-abf625aeb592` 並回 HTTP 200、HSTS 與 `nosniff`。Console 不再接受手動任意 session、建立瀏覽器本機 API key 或顯示假任務；Google callback 寫入的 B session 會再經 `/v1/console/usage`、`api-keys`、`jobs` 驗證，所有試用、額度、金鑰建立／撤銷與任務清單改走 B API。B Google OAuth 的 readiness 現只依賴 B platform 與 OAuth secrets，不再錯誤依賴四家 provider key；未設定這些 OAuth secrets 時，live `/v1/auth/google/start` 已確認回 503／`no-store`／`Google sign-in is not ready`，不能宣稱可登入或可量測。

`[A Dashboard 同步 2026-09-10]` A browser app 的 fixture mode 已改為預設關閉；網路或 API 失敗會顯示失敗，不再靜默改以 fixture 偽裝為真實 Dashboard。已登入時，Project、entitlement、overview、performance、questions、citations 與 data-quality 皆從 `/app-api/v1` 讀取；新增 Project 走 server API，單題本機模擬與 evidence fixture fallback 已移除。此介面已隨 Cloudflare Pages 主站發佈；A dashboard Worker 也已部署為 version `e69b38d0-71d7-48f8-9e88-ffcc68665254` 至 workers.dev，health endpoint 回 200、`admission_enabled:false` 與 `no-store`。但它仍是 feature-gated skeleton，尚未有等價 D1 store、正式 `/app-api/v1` route、runtime persistence 或 OAuth secrets。因此公開 `/app/` 是真實前端而非可用 Dashboard，不得宣稱 A login、Project API 或 GSC 已可公開使用。

`[A Search Console 連線修復並上線 2026-09-11]` 掛載 GSC 連線至 A Worker 時發現兩個缺陷，皆已修復。(1) 連線流程分兩步（Google 回呼取得 refresh token 與可選 property → 使用者選擇），中間狀態原本存在記憶體 Map，於 Cloudflare 會跨 isolate 遺失；改為持久化於 `dashboard_gsc_pending_connections`，整包以保護既有連線的同一把 `GSC_TOKEN_ENCRYPTION_KEY` 與 AES-256-GCM 加密，選擇完成即刪除。(2) 回呼以 `getOverview({weeks:1})` 取得專案網址，但 `normalizeRange` 僅接受 4／12／26，**因此 GSC 連線在任何環境從未成功過**；改為直接查專案。此缺陷在 Node server 同樣存在，一併修正。

新增 `tests/dashboard-gsc-connect.test.js` 以模擬 D1 與 stub 過的 Google 走完擁有者路徑：授權要求 offline access、PKCE 與 `webmasters.readonly` scope 且 callback 與 Google Cloud 登錄值一致；只提供與專案網域相符的 property；pending 記錄跨 isolate 存活、資料庫中讀不到 refresh token 明文、具到期時間；他人 session 無法冒領；選擇為一次性；匯入指標可經 Dashboard API 讀回。

線上狀態：A Worker version `044aa6cf-d23c-479f-856b-a51222a641a1`，remote D1 已套用 `0006_dashboard_gsc_pending.sql`。`/app-api/v1/healthz` 回 `tracking_ready:false`、`search_console_ready:false`——兩者皆為預期，分別缺 `DASHBOARD_INTERNAL_CALLER_SECRET` 與 `GSC_TOKEN_ENCRYPTION_KEY`，屬使用者操作。在其設定前，排程 tick 直接返回、GSC 路由回 503 `configuration_incomplete`，不可能產生付費呼叫或儲存未加密憑證。

`[A 追蹤排程接通內部通道 2026-09-11]` D-047 階段 2 已實作並部署。A Worker 的 `scheduled()` 不再是空 stub：每次 tick 認領到期的 `dashboard_tracking_plans`、依題組拆成每題一筆 dispatch、送入 B `/internal/v1/measurements`、輪詢取回結果，待該 job 的所有 dispatch 皆終局後組成一次 Tracking Run。採輪詢而非 B 回呼 A，以免多開一個需要保護與維運的反向通道。新增 `dashboard_tracking_dispatches` 表與 `dashboard_tracking_jobs.run_id／question_set_id／scheduled_at`。

線上狀態：A Worker version `62b9d865-be2f-4e4b-a20d-ccd712d1f6a5`、B Worker version `db7785d9-4381-4704-80f0-aaf88217da43`；A remote D1 已套用 `0005_dashboard_dispatches.sql`。線上唯讀驗收：A `/app-api/v1/healthz` 回 `ok:true`、`d1:true`、`tracking_ready:false`；B `/healthz` 回 `ok:true`、`queue:true`；`/internal/v1/*` 無憑證與錯誤憑證皆回 401；兩個 admission 開關皆為 `false`；`/app/` 200、A 無憑證 401、A Google 登入 302 均未受影響；dispatch 表存在且為 0 筆。

`tracking_ready:false` 是預期狀態且為刻意設計：`DASHBOARD_INTERNAL_CALLER_SECRET` 尚未設定，`scheduled()` 因此直接返回，不可能意外送出付費呼叫。設定該 secret 需要 B 的 `ADMIN_TOKEN` 輪替一把 caller secret，屬使用者操作。

測試以模擬 D1 與 stub 過的 B client 覆蓋：開關關閉時零呼叫、認領到期計畫與 dispatch 皆為原子且不重送、idempotency key 依 job 與 question 固定、送出重試有上限且放棄不計為一次嘗試、失敗或未送達的題目仍補滿四筆 `failed` 觀測以免分母縮小、失敗觀測維持 `null` 不寫 0、mention 與 first-party citation 直接採用 B 的 analysis 不另行重算。**尚未驗證**的是真實資料的端到端跑通：需要使用者設定 caller secret、建立 Project 與題組，並開啟兩個 admission 開關；這會產生真實付費呼叫。

`[內部量測通道付費驗證通過 2026-09-11]` 依 D-047 實作的 B 內部通道已部署並完成一次真實付費驗證。remote D1 已套用 `0005_internal_channel.sql`。單次內部量測 `job_1784de66-d5ff-43e0-8894-a928302843c5`／`msr_6cdf92d2-7b67-40fc-bd6c-2fcfc46a9169` 結果：

| 觀察 | 值 |
|---|---|
| 工作狀態 | `succeeded` |
| provider attempt | 4 次、4 個 engine、4 成功（符合 D-029 全成才成功） |
| 來源歸屬 | `caller='dashboard'`、`tenant_id='tnt_internal_dashboard'` |
| 成本預留 | `scope='internal'`、`status='charged'` |
| 預扣 → 實際 | TWD 12 → **TWD 2.769745**，差額已釋放（`reserved` 歸零） |
| 內部帳本 | daily 2.769745／500、monthly 2.769745／3000 |
| **客戶預算列** | **0 筆** |
| **客戶配額視窗／預留** | **0 筆／0 筆** |
| 結果保存 | 1 筆，可供 A 讀取 |

實際成本 TWD 2.77 低於 D-036 的 P95 TWD 3.490287，屬合理範圍；這是單次觀測，不足以取代新的 P95 統計。**這證明**內部通道的身分、歸屬、獨立預算與客戶隔離在正式環境成立。**這不證明**排程、A 的送單與寫回可用——A 仍未呼叫此通道。驗證後通道已改回 `internal_admission_enabled='false'`。

`[憑證盤點與輪替 2026-09-11]` 使用者盤點密碼管理器後補齊三把先前以管線寫入、從未留存的 secret：`DASHBOARD_TOKEN_PEPPER`、`DASHBOARD_GOOGLE_OAUTH_STATE_KEY`、`DEVELOPER_GOOGLE_OAUTH_STATE_KEY`，全部重新產生並存檔。選在此時輪替是因為系統僅有 1 個 Dashboard 帳號，pepper 變更的代價最低。輪替後線上驗收：A `google_sign_in_ready:true`、A 與 B 的 `/auth/google/start` 均回 302、Dashboard 帳號仍為 1 筆未受影響。`DEVELOPER_API_PROTOTYPE_KEY` 經確認只用於本機雛型模式，兩個 Worker 皆未設定，屬已淘汰憑證。內部通道 caller secret 前綴已由 `gci_int_`（與 B 邀請碼 `gci_` 混淆）改為獨立的 `gcint_`。

`[A Dashboard Google 登入上線 2026-09-11]` A Dashboard Worker 已掛載 Google 登入並部署。remote D1 已套用 `0004_dashboard_oauth_state.sql`（`dashboard_google_oauth_states` 已存在），A Worker secrets 為 `DASHBOARD_TOKEN_PEPPER`、`DASHBOARD_ADMIN_TOKEN`、`DASHBOARD_GOOGLE_OAUTH_STATE_KEY`、`GOOGLE_OAUTH_CLIENT_ID`、`GOOGLE_OAUTH_CLIENT_SECRET`。線上唯讀驗收：`GET /app-api/v1/healthz` 回 `ok:true`、`d1:true`、`configuration_ready:true`、`google_sign_in_ready:true`、`admission_enabled:false`、`missing:[]`；`GET /app-api/v1/auth/google/start` 回 302 導向 Google，帶正確 client ID、`redirect_uri=https://geocheck.lisheng.cv/app-api/v1/auth/google/callback`、`scope=openid email profile`（未要求 GSC scope）、PKCE `S256` challenge 與 `HttpOnly; SameSite=Lax; Secure` nonce cookie；該次 start 在 remote D1 留下一列 `audience='dashboard'`、`session_token` 與 `project_id` 皆為 NULL、具未來 expiry 的 PKCE state，證明跨 isolate 的狀態保存在雲端實際運作。產品隔離仍成立：以 `gck_`、`gcs_` 或無憑證存取 `/app-api/v1/projects` 皆回 401；B `/healthz` 不受影響回 200。

**限制**：Google 登入不會自動建立帳號，`loginGoogleAccount` 僅接受既有 verified 帳號，未受邀 email 回 403（已由 `tests/dashboard-google-login.test.js` 覆蓋）。GSC 連接路由未掛載於 A Worker，仍不可用。**尚無任何真人完成登入**，且 `scheduled()` 仍為空 stub、量測閉環未接、admission 維持 `false`，不得宣稱 Dashboard 已可交付使用者。

`[開發者入口路由修正 2026-09-11]` `/developers/console` 與 `/developers/docs` 之前在 Cloudflare 上都不存在（Node server 有、雲端沒有），使用者完成 Google 登入後會落在 404。已修正並部署：Console 由 B API 同源提供（`api.geocheck.lisheng.cv/developers/console`，連字號版同頁 200），文件頁改為實體檔案 `apps/web/public/developers/docs.html`，公開站 `/developers/docs` 直接回 200、`/developers-docs` 一跳轉入。修正過程中曾兩度造成正式站轉址迴圈，根因有二：(1) `apps/web/public/_redirects` 同時是 Pages 設定與 B Worker 的 assets 設定，指向絕對 origin 的規則會在該 origin 上轉向自己；(2) Pages 會把 extensionless 路徑對應到 `.html`，因此以 `.html` 為目標的規則會退化成轉址並與反向規則互踢。兩者都已加測試阻擋。最終線上驗收：公開站 `/`、`/developers`、`/developers/docs`、`/developers-docs`、`/app/`、`/privacy`、`/terms`、`/refund` 全部最終 200 且最多一跳；B `/developers/console`、`/developers-console`、`/healthz` 皆 200 零跳。

`[B Google 登入就緒 2026-09-11]` 使用者已人工旋轉曾外露的 Google OAuth client secret，並設定 `GOOGLE_OAUTH_CLIENT_ID`、`GOOGLE_OAUTH_CLIENT_SECRET` 與 `DEVELOPER_GOOGLE_OAUTH_STATE_KEY`。`GET /v1/auth/google/start` 已從 503 `Google sign-in is not ready` 變為 302 導向 Google，帶正確 client ID、callback 與 PKCE challenge。另確認 B 的四家 provider secret（OpenAI、Gemini、Perplexity、Anthropic）與 `ADMIN_TOKEN`、`DEVELOPER_API_TOKEN_PEPPER` 皆已設定，`/healthz` 回 `ok:true`、`d1:true`、`queue:true`、`missing:[]`。這代表 B 的登入路徑技術上可用，**但尚無任何真人登入 smoke**，admission 仍為 `private beta not released`。A Dashboard 的 Google 登入仍未接入 Cloudflare Worker，A 端無法登入。

`[A Dashboard 遠端 runtime 2026-09-10]` Product A Dashboard Worker 已由 30 行 skeleton 改為實際掛載 `/app-api/v1`：新增 `services/api/storage/dashboard-d1-store.js`（綁定 `DASHBOARD_DB` D1，與 `dashboard-store.js` 同一組 38 個方法），Worker 改用共用的 `dashboard-api-http.js` handler 而非第二份路由表。`dashboard-api-http.js` 的本機 SQLite store 改為注入（`createSqliteDashboardStore`），使 Workers bundle 不再含 `node:sqlite` 或 `__dirname` migration 讀檔；wrangler dry-run bundle 98.81 KiB 已驗證。D1 沒有互動式交易，原本 `BEGIN IMMEDIATE` 保護的邀請碼消耗與手動更新配額改以單一 `batch()` 內的條件式寫入表達，並以真實 SQLite 模擬 D1 binding 的契約測試覆蓋：邀請碼只能消耗一次、過期邀請不可用、期間配額與 Asia/Taipei 每日 6 次上限由寫入本身把關、job 結算冪等且 reservation 只計費一次、NewebPay 事件重放被忽略、撤銷 GSC 連接會刪除已匯入指標；另以四個讀模型比對 D1 與 SQLite store 輸出一致。`wrangler.jsonc` 新增 route `geocheck.lisheng.cv/app-api/*`（Pages 仍持有 `/app/*`，audit Worker 仍持有 `/api/*` 與 `/report/*`），並新增 `/app-api/v1/healthz`。`npm.cmd test` 全綠（含新增的 `dashboard-d1-store` 與 `cloudflare-dashboard-worker-bundle`）。

`[A Dashboard 上線驗收 2026-09-10]` 使用者已部署 version `a2a65e6b-42c8-4f02-8df1-6e0657388df7` 並設定 `DASHBOARD_TOKEN_PEPPER` 與 `DASHBOARD_ADMIN_TOKEN`。線上唯讀驗收：`GET /app-api/v1/healthz` 回 200 且 `d1:true`、`configuration_ready:true`、`admission_enabled:false`、`missing:[]`；無憑證存取 `/app-api/v1/projects` 回 401；錯誤 admin token 回 401；以 `gck_` Developer API key 存取 A 路由回 401（產品隔離成立）；`/app/` 仍回 200。`geocheck.lisheng.cv/healthz` 回 404 屬既有狀態，非本次變更造成。完整證據見 `docs/product/dashboard/CLOUDFLARE_RELEASE.md` §8。

**這仍不是可用的 Dashboard。** `scheduled()` 仍是空的 admission-gated stub、provider runner 未接、A 的 Google OAuth 未設定、admission 維持 `false`。部署與人工驗收步驟見 `docs/product/dashboard/CLOUDFLARE_RELEASE.md`（所有指令皆尚未執行）。

`[本機前端 client 2026-09-10]` Product A Marketing Dashboard 前端已於 `apps/web/app/` 完成建置（參照 Themap 專案之分頁獨立子資料夾架構：`overview/`、`performance/`、`questions/`、`citations/`、`quality/`、`evidence/`、`auth/`，共用模組於 `shared/`）；透過原生零構建 ES Module 提供高效能 SPA，對標 Ahrefs / GA4 / Brandlight / Weimob GEO，完全符合 `DASHBOARD_UI_SPEC` 與 `FRONTEND_ACCEPTANCE`（4 項明確分子分母率值、跨期題組版本斷點隔離、不可變題組版本升級、五大驗收情境沙盒、事證抽屜 30 秒查閱、全無 Developer 概念洩漏）。這不是遠端部署、排程 worker 或金流完成的證據。

`[主分支合併與接口串聯 2026-09-10]` `codex/cloudflare-full-migration` 已全數快進合併（ff-only）至 `main`（commit `cf613e9`）。已完成產品 A（行銷儀表板 `/app`）與產品 B（開發者平台 `/developers`、`/developers/docs`、`/developers/console`）的前後端接口路由掛載、跨產品導航串聯、`/developers-console` 路由別名掛載，以及 Google OAuth redirect 統一指向 `/developers/console`；全域 46 項測試套件全數通過（100%）。

`[A 追蹤排程 admission 開啟 2026-09-12]` 使用者拍板把 Product A 從「暫停」改為排程運轉。先前 A 停著的原因不是缺陷，而是兩道各自獨立的 fail-closed 閘門：A Worker 的 `DASHBOARD_ADMISSION_ENABLED="false"` 讓 `scheduled()` 直接返回，B remote D1 的 `developer_runtime_controls.internal_admission_enabled='false'` 讓任何內部送單被回 503。兩道都已開啟；A Worker 部署 version `b68d261e-b97e-4ca7-a3d1-90f27e1f4af1`。

範圍只有排程。B 的對外 `admission_enabled` 維持 `false`，A 的藍新 notify 仍是無條件 503 `admission_closed`（該路徑硬性關閉，不受此開關影響），因此沒有開放公開註冊或正式扣款。

另更正本檔先前記載：`tracking_ready` 與 `search_console_ready` 已非 `false`。線上實測 A `/app-api/v1/healthz`（`geocheck.lisheng.cv` 與 `app.lslabs.tw` 皆同）回 `ok:true`、`d1:true`、`configuration_ready:true`、`google_sign_in_ready:true`、`tracking_ready:true`、`search_console_ready:true`、`admission_enabled:true`、`missing:[]`；使用者已補上 `DASHBOARD_INTERNAL_CALLER_SECRET` 與 `GSC_TOKEN_ENCRYPTION_KEY`。B `platform.lslabs.tw/healthz` 與 `api.geocheck.lisheng.cv/healthz` 回 `ok:true`、`d1:true`、`queue:true`、`missing:[]`；`/internal/v1/measurements` 無憑證仍回 401。

**開啟當下花費為零，且短期內也不會花錢。** remote D1 現況：1 個 Project、1 筆 `dashboard_tracking_plans`（`next_run_at=2026-09-18T05:38:05.804Z`）、**0 筆** `dashboard_question_sets`。`startDueRuns()` 對沒有題目的 Project 直接跳過，所以在建立並核准題組前不可能產生 provider 呼叫。**尚未驗證**的仍是真實資料的端到端跑通；最快的真實付費發生在 2026-09-18，成本約「題數 × 四引擎」，單次觀測 TWD 2.769745、D-036 P95 TWD 3.490287，內部帳本上限 daily 500／monthly 3000 TWD。證據與回滾方式見 `docs/product/dashboard/CLOUDFLARE_RELEASE.md` §9。

## 本機目錄整理（2026-09-08，尚未部署）

依 D-026，主程式改為 `services/api/server.js`，A 資源／報告組裝在 `apps/web`，核心與 adapters 在 `packages`，測試在 `tests/regression`，研究資料集中 `research/inputs`、`outputs`、`sources`、`work`。`mock-api` 保留啟動與 import 相容 wrapper，以及既有 env／ledger 路徑。根目錄 README 與搬移表是新位置索引。

搬移前後完整測試通過；另驗證新舊 HTTP 入口、首頁／資源位元一致及 mock 報告 JSON／HTML／Markdown，未連外量測。本次沒有新增 SDK、Developer Console、Account／Project 或 Monitoring，沒有改 scoring／query policy，也沒有部署。以下歷史線上驗證紀錄仍按其原日期解讀。

依 D-027／D-028，Developer API 的搜尋供應商為 OpenAI、Google Gemini、Perplexity、Anthropic 官方 API 直連，不採 OpenRouter 作為正式量測路由。GPT-5.6 Luna、Gemini 3.5 Flash-Lite、Perplexity Sonar、Claude Haiku 4.5 已於 2026-09-09 以同一固定 prompt 各完成一次本機帳號 smoke，四家都回成功、搜尋執行證據與至少一筆引用；這只證明當次帳號、model ID、request／parser 可用。將 `DEVELOPER_API_MODE=official` 時，程式要求四家 server-side API key；缺任一把即以 `missing_provider_api_keys` 停止。DeepSeek 只保留為未決的統合輸出選項，不是量測 engine，也不參與分數。

依 D-029／D-037／D-038，Developer API 是不影響產品 A 的附屬產品：每個已接受的分析固定執行四家，不提供客戶逐次選擇。四家全數完成才是 `succeeded` 並向客戶計一次完整 request；任一家最終失敗則整體 `failed` 且不向客戶計費，但回傳其他已完成供應商的 `partial_results`。B0～B2 後臺已有帳戶邀請／登入、API key、tenant 隔離、SQLite／獨立 D1 store、持久 job、lease/fencing、原子配額、provider attempt、成本／安全 ledger、結果 expiry／刪除，以及 customer／console／admin API；本機與 HTTP 測試已通過。沒有視覺前端、金流、正式寄信服務、任意 URL 抓取或公開 customer API。

依 D-030，Developer API 的 Beta 商業方向為無綁卡 7 天試用，每天最多 3 輪，期滿不自動訂閱；暫定 Basic TWD 660／80 輪、Premium TWD 1,390／170 輪。只有四家全成才扣輪數。D-036 的 20 輪受控 benchmark 於 2026-09-09 完成：20／20 四家全成、P95 單輪成本 TWD 3.490287、最高 TWD 3.69144、最慢回合 12.948 秒，保守總成本 TWD 53.304851，四項門檻全數通過。使用者同日回報自接入後四家供應商後台累計 USD 1.093／TWD 34.467755；此值可能包含 benchmark 前 smoke 且未附帳單匯出，只能核對總預算，不能取代每輪 P95。這仍未包含 retry、失敗輪、基礎設施、金流、支援或真實客戶價值，不能直接確認毛利或 SLA。目前沒有串金流、建立訂閱或啟用免費流量。Platform mode 必須明確選本機 SQLite 或獨立 B D1。`geocheck-developer-api` D1 已以 APAC hint 建立並套用三個 migration；`geocheck-developer-d1-gateway` Worker 只綁定該資料庫，使用獨立 secret 驗證，當時 Render 已保存 gateway URL／secret，未建立帳戶級 D1 token。線上唯讀 schema probe 經 gateway 成功看到 17 個 `developer_*` tables；未驗證正式 customer API，因當時 Render 線上版仍是舊 commit。客戶結果序列化大小上限為 512 KiB。

線上 gateway 授權 batch write／read 亦已驗證；全域 admission 已設為 `false`／`private beta not released`，避免後臺正式發布前接單。

2026-09-09 另完成 API／IT／資安審計：付費 probe 與營運狀態端點改為強制 admin token；`/v1` 禁快取與 wildcard CORS、遮蔽 tenant／上游成本／原生 metadata；token 固定時間比較；Gemini 關閉預設保存；provider response 限 2 MiB；URL 輸入拒絕 localhost、IP literal 與非預設埠；服務回應加入基礎安全標頭。完整證據、限制與人工門檻見 `developer-api/AUDIT_2026-09-09.md`。`packages/sdk` 仍只有邊界文件，沒有可安裝 client。

D-036 benchmark 的固定題組、append-only 事件、獨立 summary 與重算工具均已保存；只記錄問題 hash、公開 reference URL、模型、usage、成本、延遲與數量，不保存回答或引用正文。完整報告見 `developer-api/BENCHMARK_2026-09-09.md`。技術前置門檻已通過，可進入前端／技術文件／API 管理 dashboard 的規劃，但尚未授權部署或公開營運。

更新日期：2026-09-10

附屬 API 的設計交接已整理至 `developer-api/HANDOFF.md`、`BLUEPRINT.md`、`SECURITY.md`，含候選客群、使用者流程、輸入／輸出、成功與扣量、配額／成本帳本、防濫用、資安與驗收案例。D-036 已授權並完成 20 輪付費前置驗證；除此之外，客群、配額窗、保存期限與付費週期仍依交接表待人工確認，沒有新增帳戶、金流、前端、部署或公開流量。舊單引擎 B／客戶選引擎草案由 D-029 固定四家決策取代。

## 已完成

- `[白皮書研究 Wave 0 基準波已完成 2026-09-09]` **〔歷史文字。其中「100% 通過」「WAF/SPA」「重大發現」「霸榜心智」已由 [9 月更正紀錄](../research/outputs/xinyi-dining-h2-2026-wave0/ERRATA-2026-10-15.md) 撤回，現況見上方 2026-12-05 段。〕** 信義區餐廳追蹤研究（xinyi-dining-h2-2026-wave0）正式收數與基準報告完成。以 Reviewed Entity Master（63 家門市實體）映射至 49 個去重官方根網域，100% 通過 `assertReviewedEntityCoverage` 契約驗證。採用經核定凍結之三大真實情境題組（v2.0，SHA-256 `8b30d91a3a74b46d29338fd4034fe68feb44a338d2c98530b51109b7be3c5954`）。37 站完整量測成功，12 站技術受限（WAF/SPA）標記 `unknown` 不補 0。全域 111 次獨立查詢驗證了官方網域引用率 0% 的重大發現，以及三大情境破零代表（WILDWOOD、饗食天堂、合‧shabu）與霸榜心智。資料集 SHA-256：`03a0f5eb0053e45e40bbd86ce695e04e35fb0c4d087a132cdc1b689143d84907`。完整基準報告位於 `research/outputs/xinyi-dining-h2-2026-wave0/wave0-baseline-report.md`。
- `[正式站已驗證 2026-09-02]` AI Trust Index v1.0.0 已取代產品／報告的主分數：可見答案採用率 65%、已驗證第一方官方 URL 來源證據 35%。GEO Core 保留兩層、query-run 分母與原始證據；站內準備度與建議不進入此分數。
- `[正式站已驗證 2026-09-02]` 無有效可見回答時，AI Trust Index 為 `unknown`／`null`，不補成 0；少於兩個有效 query-run 時封頂 69。API、HTML 報告與 Markdown 已共同呈現此狀態、provider/model 與限制；舊 GEO V3 僅存 `legacy_geo_score` 供歷史追溯。

- `[歷史 V3]` Algorithm V3.0.0 曾採 GEO-first：Perplexity 搜尋觀測 50%、內容可引用性 30%、必要技術存取 20%。既有 V3 資料保留追溯，不併入 AI Trust Index v1 或新白皮書統計。
- `[歷史 V3]` Perplexity 無法量測時，整體 GEO 分數為未知；站內準備度不得冒充 GEO 分數。
- `[已確認 2026-09-06]` DeepSeek 不參與計分。單站報告由 DeepSeek 先辨識產業並產候選題，再由後端選四題交給 Perplexity；若首輪候選不合格會重產一次，仍無法選出四題時停止 Perplexity 並正確標示 `unknown`。這個保守路徑已驗證，但「自動題型備援是否可進入產品量測」尚待使用者決策。
- `[已啟用 2026-09-06]` 專用 `geocheck-reports` D1（APAC；`audit_reports` migration 已遠端驗證）保存單站成功報告，並以網站、題組模式／內容與 pipeline 版本作為快取身分；同題組且未過期才重用，避免不同自訂題或版本誤用舊結果。當時 Render 已使用帳戶範圍的最小 D1 編輯權限 token 啟用持久保存；公開唯讀狀態端點已確認 `reportStore.enabled: true`，未以付費稽核作為驗證。
- 網站與 Skill 共用 `mock-api/lib/geo-measurement.js`，並由同步測試阻止權重漂移。
- 白皮書先由 DeepSeek 草擬候選題並強制人工審核凍結；使用兩題題庫時每站 Perplexity 3 次、DeepSeek 描述 1 次，並保留獨立硬上限、JSONL 續跑與資料集雜湊。正式 batch 會在任何 provider 設定或付費呼叫前，拒絕未覆蓋、pending、缺品牌／官方網域，或共用網域未明確對應 owned URL 的 entity-master 樣本。
- DeepSeek 改採官方 API 直接呼叫；單站結構化判讀的備援順序為 DeepSeek → GPT-5.6 Luna → Gemini，並記錄實際 provider。白皮書批次明確禁用備援，避免同一 cohort 靜默混用模型；部署後仍須以健康檢查驗證金鑰與連線。
- 後台維持無公開入口的 `/<ADMIN_PATH_TOKEN>`，並以 `ADMIN_TOKEN` 驗證用量與研究代理請求。
- GA4 使用者旅程 tracking schema v1.0 已在 repo 完成：涵蓋 landing、CTA、URL submit、分析開始／完成／失敗、報告查看、下一步、第二次分析與 lead submit；UTM 於同一 browser session 跨首頁／報告頁保留，受測網址與聯絡個資不送入自訂事件。已完成本機流程與去重測試；正式站部署後仍須以 GA4 DebugView／Realtime 驗收實際收件。
- `[已確認 2026-08-14]` Product Activation 定義為 `result_viewed`，Business Conversion 定義為 `lead_submitted`，兩者為目前僅有的 GA4 Key Events。`second_analysis` 只代表 Repeat Intent；成功重複使用由 BigQuery／SQL 依同一匿名使用者後續新的 `analysis_completed → result_viewed` 流程判定。詳見 D-018。
- `[已確認 2026-08-22]` 產品層核心指數命名為 `AI Trust Index`／AI 信任度；其可觀測定義是 AI 對品牌答案的採用率與引用來源證據的真實度。詳細方法以來源可驗證、品牌實體對齊、內容相關與主張支持度操作化，不代表模型內部信任。研究層暫稱 `GEO Core`，保留來源層、答案層與原始 `query-run`。
- `[已確認 2026-08-22]` AI Trust Index／GEO Core 中，`unknown` 不等於 0；產品以特殊狀態標示目前沒有可用證據，統計上不得併入 0 的分母，也不得解讀為已證明品牌不存在。`query-run` 的重跑與分母影響須在詳細方法文件說明。

## Classic 與 Developer API 供應商歷史實測

| 服務 | 狀態 | 證據 |
|---|---|---|
| Perplexity Sonar | 舊站驗證通過（Render 於 2026-12-21 退役） | 2026-09-02 `POST /api/test-search-provider` 回傳 HTTP 200、provider `perplexity`、model `sonar`。 |
| DeepSeek V4 Flash | 舊站驗證通過（Render 於 2026-12-21 退役） | 2026-09-02 `POST /api/test-provider` 回傳 HTTP 200、provider `deepseek`、model `deepseek-v4-flash`。 |
| Developer API 固定四家 | 本機帳號 smoke 已驗證 | 2026-09-09 同一固定 prompt 各一次、無 retry；GPT-5.6 Luna、Gemini 3.5 Flash-Lite、Sonar、Claude Haiku 4.5 均回搜尋證據與引用。這不是正式站部署驗證。 |

## Render 歷史部署實測（2026-08-10 至 08-11）

以下均為 `https://geocheck.lisheng.cv` 的直接觀察，不代表 2026-08-09 個別失敗請求的確切原因：

- `[觀察]` `GET /healthz` 回傳 HTTP 200。
- `[觀察]` `POST /api/test-provider` 回傳 HTTP 200，實際 provider 為 `gemini`、model 為 `gemini-3.1-flash-lite`。
- `[觀察]` `POST /api/test-search-provider` 回傳 HTTP 200，Perplexity `sonar` 成功。
- `[觀察]` `POST /api/audit-real-lite` 以 `https://example.com` 測試，11.47 秒回傳 HTTP 200；產生的報告頁亦回傳 HTTP 200。
- `[觀察]` 線上首頁與 `llms.txt` 仍為 Gemini 舊版文案，表示正式環境尚未部署目前 repo 的 DeepSeek 版本。
- `[觀察]` 完整測試的 `crawlDiagnostics.browser` 顯示 Render 缺少 Playwright Chromium 執行檔；該次因 HTTP 抓取可用而成功退回 `selectedMethod: http`。
- `[觀察 2026-08-10 11:47]` Render 已設定 hermetic `PLAYWRIGHT_BROWSERS_PATH=0`，建置時下載 Chromium headless shell 並實際啟動驗證；Linux 建置與部署成功，缺少執行檔的故障已排除。
- `[觀察 2026-08-10 11:48]` 重新測試 `https://buna.com.tw/` 時，Render 的 HTTP 回應仍無可讀文字，Chromium 則收到防機器人驗證頁；因此該站失敗的剩餘原因是目標站對雲端抓取的驗證，不是 Gemini、Perplexity 或 Chromium 未安裝。報告 ID：`real_lite_1786333679652`。
- `[觀察 2026-08-11 08:34–08:36]` Render 的暫時 Scrapling runtime probe 曾將 Start Command 改為 Python `http.server`，導致 `/home` 回傳 404、首頁無法使用。已將 Start Command 復原為 `npm run mock-api`，Build Command 復原為安裝並驗證 Playwright Chromium headless shell；Render 顯示部署成功，`/` 與 `/home` 均回到正式首頁。此事故未整合 Scrapling 或 Patchright 至 repo 依賴。
- `[觀察 2026-08-11]` commit `e8283a3` 新增 Google Translate 最後備援：僅在原站 HTTP 與瀏覽器結果仍不足以評分時使用，並以 `google-translate` 標示抓取方式。正式驗收 `https://buna.com.tw/` 的報告 `real_lite_1786409875807` 顯示抓取品質 `complete`、站內準備度 60、Perplexity 有效查詢 2/2、GEO 50；不再是 `fetch-limited`。

**當時的結論**：線上服務不是持續性的 Gemini／Perplexity 全域故障。JavaScript 高度依賴、反爬蟲或 HTTP 內容不足的網站，可能因瀏覽器備援不可用而失敗或只得到有限證據。要判定 2026-08-09 那一次錯誤的直接原因，仍需當時受測網址或 Render request log。

## 最終演算法審計

| 網站 | GEO | 站內準備度 | Perplexity | 提及率 | 官網引用率 | 實體對齊 |
|---|---:|---:|---:|---:|---:|---|
| 壽司郎 | 65 | 63 | 41 | 0% | 50% | 是 |
| Hunterest | 41 | 87 | 0 | 0% | 0% | 否 |

結果符合產品目的：Hunterest 的站內結構雖較完整，但未因結構拿到高 GEO 分；壽司郎有實體與官網引用證據，因此 GEO 分較高。資料集 SHA-256：`83d50e17a6962342d5e1baf7c44ea3e97fb40bda0c4ff2ba7703b8304010cd6c`。

## 尚未完成的交付門檻

完整的 AI Trust Index v1 發布與正式環境驗收，見 `docs/DEPLOYMENT_RELEASE_CHECKLIST.md`。2026-09-02 已完成首頁、`/healthz`、legacy endpoint retirement、兩個 provider，以及 unknown 報告 API／HTML／Markdown 的受控驗證。

1. `[產品決策待確認]` 若 DeepSeek 兩輪後仍無法提供五題有效候選，產品要維持 `unknown`，或採用可見、版本化的固定題型備援。這會改變 query-run 的形成方式，不能由 Agent 自行決定。
2. `[白皮書後續追蹤]` **〔歷史文字。10、11、12 月三波已收數完成，現況見上方 2026-12-05 段。〕** 2026-09-09 已完成 Wave 0 基準波收數、大數據分析與基準報告（`research/outputs/xinyi-dining-h2-2026-wave0/wave0-baseline-report.md`）。下一階段為 10 月初進行之 Wave 1 縱向追蹤（追蹤推薦名單穩定度與引用漂移），以及評估 Playwright/Stealth 爬取受 WAF 阻擋大型飯店網域。
3. `[每次發布]` 執行 `npm.cmd test`；任一同步、計分或安全測試失敗都不得部署。

## 對外聲明

GeoCheck 量測的是公開網站與指定 Perplexity 查詢集下的可觀測 GEO 證據，不保證任何 AI 引擎一定引用、排名或推薦。失敗或未知證據不補零，也不由 DeepSeek 猜測。
