# GeoCheck Web A

`public/` 保存既有頁面與資源，`report/` 組裝 A 的報告資料，`analytics/` 管理 A 的 funnel。本機由 `services/api/server.js` 供應，正式站路由見[營運現況](../../docs/CURRENT_STATE.md#render-retirement)。HTML／Markdown renderer 已在 `report/report-render.js`（server 只轉匯出），這次僅整理位置，不宣稱完成 controller／presenter 重構。

Project Dashboard（Product A）的前端 `apps/web/app/` 與 `services/api/` 內的 `dashboard_*` 後端已於 2026-12-06 移除（[D-054](../../docs/DECISION_LOG.md)）。最後包含這些程式的提交是 `63b29dd`。
