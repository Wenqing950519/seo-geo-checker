// Report page and Markdown export for an MCAC GeoCheck report:
// - Dark tech-navy SaaS canvas with multi-accent MCAC cues and 0-100 AI 可見度 ring gauge upfront
// - Structured A-E first screen (Identity, Score + 4 concise MCAC blocks, 1-sentence conclusion,
//   1-3 genuine priorities, detail navigation anchors) with restrained scannable copy
// - Visual 4-module evidence grid, role-grouped collapsible site checks, raw AI transcripts & Markdown/PDF
// Every model-written string is HTML-escaped.

const {
  FLAG,
  FIELD,
  SOURCE,
  ENTRY,
  PROBE,
  MISMATCH_ADVICE,
  resolveScore,
  isDemoReport,
  probeScopeText,
  countPassed,
  formatFactValueList,
  hasMismatch,
  pipelineLabel,
  taipeiTime,
  entryNote,
  safeHost,
  esc
} = require("./mcac-report-shared.js");
const { REPORT_STYLES, REPORT_SCRIPT } = require("./mcac-report-styles.js");
const { buildNaturalConclusion, buildPriorityItems, heroSheetHtml } = require("./mcac-report-summary.js");
const {
  mentionCardHtml,
  citationCardHtml,
  accuracyCardHtml,
  conversionCardHtml,
  resolveBrandTerms,
  probeBlock
} = require("./mcac-report-evidence.js");
const { buildSiteChecklist, checklistTableHtml } = require("./mcac-report-checks.js");

function mcacReportHtml(report) {
  const m = report.mcac || {};
  const probes = Array.isArray(m.probes) ? m.probes : [];
  const checks = report.siteChecks || {};
  const host = safeHost(report.finalUrl || report.url);
  const brandTerms = resolveBrandTerms(report, m);
  const checklist = buildSiteChecklist(checks, report.limited);
  const passCount = countPassed(checklist);

  return `<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>AI 可見度健檢報告｜${esc(report.entity?.name || host)}｜LS-Labs GeoCheck</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=lslabs-20261023">
<link rel="icon" type="image/png" href="/favicon.png?v=lslabs-20261023">
<link rel="stylesheet" href="/assets/tokens.css">
<style>
${REPORT_STYLES}</style>
</head>
<body>

<header class="gc-header">
  <div class="wrap gc-header__inner">
    <a class="gc-brand" href="https://lslabs.tw/" aria-label="LS-Labs 首頁"><img src="https://geocheck.lslabs.tw/entry/favicon.svg?v=geocheck-1" alt="" width="40" height="40">GeoCheck</a>
    <div class="top-actions">
      <a class="btn btn-header-ghost" href="/report/${encodeURIComponent(report.id || "")}/markdown" data-track-action="download_report">下載 Markdown</a>
      <button type="button" class="btn btn-header-ghost" onclick="window.print()" data-track-action="download_pdf">下載 PDF</button>
      <a class="btn btn-primary" href="https://geocheck.lslabs.tw/">再檢查一次</a>
    </div>
  </div>
</header>

<main class="main">
  <div class="wrap">
    <!-- First Screen: A-E Consultant Health-Check Sheet -->
    ${heroSheetHtml(report, m, probes, checklist, checks)}

    <!-- Detailed Evidence 1: Four MCAC Dimensions -->
    <div class="sec-head" id="detail-mcac">
      <h2>四項檢測證據明細</h2>
      <span class="sec-head-meta">各構面獨立判讀，點連結直接展開對應原始回答</span>
    </div>
    <section class="dim-grid">
      ${mentionCardHtml(m, brandTerms)}
      ${citationCardHtml(m)}
      ${accuracyCardHtml(report, m)}
      ${conversionCardHtml(report, m)}
    </section>

    <!-- Detailed Evidence 2: Raw Probe Transcripts -->
    <div class="sec-head" id="detail-probes">
      <h2>每一題的原始回答與來源</h2>
      <span class="sec-head-meta">展開查看對應問題、支持結論段落與引用網址（無網址不另編造）</span>
    </div>
    <section>
      ${probes.length ? `<div class="probes-group">${probes.map((probe, index) => probeBlock(probe, index, brandTerms, m, report)).join("\n")}</div>` : `<div class="card"><p style="margin:0;color:var(--text-muted)">這次沒有可顯示的回答。</p></div>`}
    </section>

    <!-- Detailed Evidence 3: Unscored Role-Grouped Collapsible Site Checks -->
    <div class="sec-head" id="detail-checks">
      <h2>網站基礎檢查（不計入 AI 可見度分數）</h2>
      <span class="sec-head-meta">${checklist.length ? `<span class="checks-summary-badge">已通過 ${esc(passCount)} / ${esc(checklist.length)} 項</span>` : ""}<span>網站體質良好不保證一定被推薦，僅用於排除讀取障礙</span></span>
    </div>
    <section class="checks-groups">
      ${checklistTableHtml(checklist)}
    </section>

    <!-- Method Definition & Boundary Note (replaces duplicate bottom sheet) -->
    <section class="card method-card" id="method-note">
      <h2>檢測方法與評估範圍說明</h2>
      <p class="method-lead">首屏的 0–100「AI 可見度」由 MCAC 四項結果（提及、引用來源、資訊正確性、行動資訊）依固定配分合成，四項都量到才給分。分數只是總覽，要改善什麼請看四項結果與原始回答。配分與限制見 <a href="https://geocheck.lslabs.tw/whitepaper#mcac-score">方法說明</a>。</p>
      <ul class="limits-list">
        <li>每次檢測為 1 到 2 題的單次快檢快照（推薦題、事實題、行動題），隨時間、問法或地區語境不同，AI 回答結果可能變動。</li>
        <li>「被提到」不等於推薦順位第一，也可能是比較或條件性提及；引用來源出現次數不代表模型內部的排序權重。</li>
        <li>「和你的頁面不一致」僅代表 AI 回答與受測頁面文字不同，可能是外部平台尚未更新，也可能是網站本身資訊過時。</li>
        <li>「網站基礎檢查」為固定結構與內容條件掃描，不計入任何分數；規則為 v0 暫定（${esc(m.flag_rules_version || "mcac-flags-v0")}），未量測實際來客轉換。</li>
      </ul>
    </section>

    <p class="foot">GeoCheck by LS-Labs · MCAC v${esc(String(m.method_version || "0.2.0"))} · ${esc(pipelineLabel(report))} · 報告識別：${esc(report.id || "—")}<br>方法依據：<a href="https://lslabs.tw/blog/AI搜尋時代的檢索機制報告/" target="_blank" rel="noopener noreferrer">AI 搜尋時代的檢索機制報告</a></p>
  </div>
</main>
<script>
${REPORT_SCRIPT}</script>
</body>
</html>`;
}

function summaryRows(report) {
  const m = report.mcac || {};
  const mention = m.mention || {};
  const citation = m.citation || {};
  const accuracy = m.accuracy || {};
  const conversion = m.conversion || {};
  const ranks = (mention.ranks || []).filter((rank) => Number.isFinite(rank));
  const byType = Object.entries(citation.by_type || {}).sort((a, b) => b[1] - a[1]).map(([type, count]) => `${SOURCE[type] || type} ${count}`).join("・");
  return [
    {
      label: "提及（Mention）",
      hint: "顧客沒說店名時，AI 有沒有主動講到你",
      flag: mention.flag,
      resultHtml: mention.n ? `${esc(mention.hits)} / ${esc(mention.n)} 題推薦題提到你${ranks.length ? `<br><small>回答列出位置：${esc(ranks.map((rank) => `第 ${rank} 項`).join("、"))}（單次列出順序）</small>` : ""}` : "沒有可判讀的推薦題回答"
    },
    {
      label: "引用來源（Citation）",
      hint: "回答列出的來源裡，有沒有你的官網",
      flag: citation.flag,
      resultHtml: citation.n ? `官網出現在 ${esc(citation.official_probes)} / ${esc(citation.n)} 題${byType ? `<br><small>${esc(byType)}</small>` : ""}` : "沒有可判讀的回答"
    },
    {
      label: "資訊正確性（Accuracy）",
      hint: "AI 給的地址、電話跟你的頁面一不一致",
      flag: accuracy.flag,
      resultHtml: `電話：${esc(FIELD[accuracy.fields?.phone] || "未知")}・地址：${esc(FIELD[accuracy.fields?.address] || "未知")}`
    },
    {
      label: "行動資訊（Conversion-readiness）",
      hint: "AI 有沒有給出電話、網址、地圖或訂位等下一步",
      flag: conversion.flag,
      resultHtml: conversion.entries?.length
        ? `${esc(conversion.entries.map((entry) => ENTRY[entry] || entry).join("、"))}<br><small>官網入口：${conversion.official_entry ? "有" : "沒有"}</small>`
        : (conversion.flag === "unknown" ? "沒有可判讀的行動題回答" : "沒有可執行的下一步")
    }
  ];
}

// The score as one line of text, or why no score is given.
function markdownScoreLine(score) {
  return Number.isFinite(score.value)
    ? `${score.value} / 100（${score.label}）`
    : score.status === "partial"
      ? `不給分（${score.label}，四項都量到才給分；未知不等於 0）`
      : "尚無可判讀資料（未知不等於 0）";
}

// The two rows of the accuracy table: what the page says against what the AI said.
function markdownFactRows(report, acc) {
  const truthPhone = formatFactValueList(report.truth?.phone?.values || (report.truth?.phone?.value ? [report.truth.phone.value] : []), "頁面沒有寫");
  const truthAddress = formatFactValueList(report.truth?.address?.values || (report.truth?.address?.value ? [report.truth.address.value] : []), "頁面沒有寫");
  const aiPhone = formatFactValueList(acc.claimed?.phone, "沒有提供");
  const aiAddress = formatFactValueList(acc.claimed?.address, "沒有提供");
  return [
    `| 電話 | ${truthPhone} | ${aiPhone} | ${FIELD[acc.fields?.phone] || "未知"} |`,
    `| 地址 | ${truthAddress} | ${aiAddress} | ${FIELD[acc.fields?.address] || "未知"} |`
  ];
}

function mcacReportMarkdown(report) {
  const m = report.mcac || {};
  const score = resolveScore(m);
  const scoreLine = markdownScoreLine(score);
  const checks = report.siteChecks || {};
  const checklist = buildSiteChecklist(checks, report.limited);
  const priorities = buildPriorityItems(report, m, checks);
  const conclusion = buildNaturalConclusion(report, m);
  const acc = m.accuracy || {};

  const lines = [
    `# AI 能見度檢測單（MCAC）`,
    ``,
    ...(isDemoReport(report) ? [`> **示範資料**：本份報告為系統示範範例，非實際即時檢測結果。`, ``] : []),
    ...(report.entity?.name ? [`- 受檢店家／品牌：${report.entity.name}`] : []),
    `- 受檢網站：${safeHost(report.finalUrl || report.url)}`,
    ...(entryNote(report) ? [`- ${entryNote(report)}`] : []),
    `- AI 可見度：${scoreLine}`,
    `- 方法與範圍：MCAC v${m.method_version || "0.2.0"}・${probeScopeText(m.probes)}`,
    `- 檢測時間：${taipeiTime(report.createdAt)}`,
    ``,
    `## 一句話檢測結論`,
    ``,
    conclusion,
    ``,
    `| 項目 | 結果 | 判讀 |`,
    `|---|---|---|`,
    ...summaryRows(report).map((row) => `| ${row.label} | ${row.resultHtml.replace(/<br>/g, "；").replace(/<[^>]+>/g, "")} | ${(FLAG[row.flag] || FLAG.unknown)[0]} |`),
    ``,
    ...(priorities.length ? [
      `## 建議優先處理事項`,
      ``,
      ...priorities.flatMap((item) => [`- **${item.title}**（${item.basis}）：${item.summary}`]),
      ``
    ] : []),
    `## 資訊正確性對照`,
    ``,
    `| 欄位 | 你的頁面 | AI 回答 | 判定 |`,
    `|---|---|---|---|`,
    ...markdownFactRows(report, acc),
    ``,
    `## 每一題的原始回答`,
    ...(m.probes || []).flatMap((probe) => [``, `### ${PROBE[probe.type] || probe.type}：${probe.query || ""}`, ``, probe.answer || "（沒有回答）", ``, ...(probe.sources || []).map((source) => `- ${SOURCE[source.type] || source.type}：${source.url}`)]),
    ``,
    ...(checklist.length ? [`## 網站基礎檢查（不計分）`, ``, ...checklist.map((item) => `- [${item.status === "pass" ? "✓" : " "}] ${item.label}：${item.detail}`), ``] : []),
    ...(hasMismatch(m) ? [`> ${MISMATCH_ADVICE}`, ``] : []),
    `判讀限制：每項只有 1 到 2 題；被提到不等於被推薦；來源出現次數不是 AI 的信任權重；規則為 v0 暫定。`
  ];
  return lines.join("\n");
}

module.exports = { mcacReportHtml, mcacReportMarkdown };
