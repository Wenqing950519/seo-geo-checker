# 2026 年 12 月信義區餐廳缺測查核與補測

12 月 4 日逐站查核 25 個缺測網址。使用已核准的替代頁，為**樂軒松阪亭信義 A4 店**與**樂天皇朝微風信義店**各重收三題，共補到 **6／75 筆完整回答**。12 月資料對照表內，72 筆原波完整回答加上 6 筆補測，合計 78／147 筆，仍缺 69 筆。補測欄附實際網址、採集時間與回答，原波資料仍可從封存紀錄查回。[12 月逐題資料與補測 CSV](december-with-recovery.csv) · [25 站缺口與候選頁 CSV](gap-sites.csv)

| 查核項目 | 實際結果 | 證據 |
| --- | --- | --- |
| 原網址重試 | 9 站仍在原階段失敗，付費請求 0 次 | [逐站結果](same-url/results.jsonl) |
| 公開頁面 | 查核 59 個網址，30 個回傳 HTTP 2xx。另對 8 個頁面使用已安裝的 Edge 渲染與查核 | [直接抓取](public-evidence/fetch-events.jsonl) · [渲染紀錄](render-evidence/events.jsonl) |
| 已核准替代頁 | 主批次量測 3 個頁面。海底撈的台灣入口最終抓到集團首頁，三筆截斷回應保留為查核證據 | [替代頁選擇](alternate-selection.json) · [主批次逐題紀錄](primary-query-runs.json) |
| 完整回答 | 16:30:05–16:30:16（台北時間）補測 6 題，6 筆均完整 | [補測規格](completion/protocol.json) · [請求與回答索引](summary.json) |

紫艷中餐廳公告因整修暫停營業，預計 2027 年 6 月恢復。La Farfalla 核准頁導到酒店首頁，酒店公告六樓餐飲空間升級。兩筆店點狀態已記入缺口表。 [W Taipei 公告](https://www.marriott.com/en-us/hotels/tpewh-w-taipei/dining/) · [台北艾麗酒店](https://www.humblehousehotels.com/zh-tw/)

部分店點已有可審核的新頁，例如辻半微風信義店、心潮飯店與夜上海。對照表的 `candidate_replacement_url` 列出已找到的候選網址。共用根網址仍有多個店點的情形，表內逐筆列出店點 ID，供確認後選定量測入口。[辻半品牌頁](https://tsujihan.kingoshou.com/) · [微風心潮飯店](https://www.breeze.com.tw/zh_tw/stores/5078) · [夜上海品牌頁](https://www.elite-concepts.com/zh-hk/our-concepts/taipei/ye-shanghai/)

主批次的探索請求沿用 12 月原本的 260 token，完整回答補測沿用 4,096 token。這輪共有 21 次 API 請求，Sonar 回報 USD 0.06526，DeepSeek 未回報金額。補測與原波合計 108 次主批次 Sonar、27 次 DeepSeek、78 次補測 Sonar，均在原先上限內。補測的品牌詞及引用仍需語意複核。 [補測統計與實際用量](summary.json)

在 repo 根目錄執行 `node research/outputs/xinyi-dining-h2-2026-wave3-gap-recovery/build-recovery.mjs` 可離線重建兩張對照表。執行 `node research/outputs/xinyi-dining-h2-2026-wave3-gap-recovery/seal-recovery.mjs --verify` 可核對封存。[逐檔雜湊清冊](manifest.json) · [12 月原波紀錄](../xinyi-dining-h2-2026-wave3/README.md)
