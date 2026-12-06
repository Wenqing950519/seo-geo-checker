// Evidence sections of the MCAC report: one card per finding (mention, citation, accuracy,
// conversion) and one collapsible block per question with its raw answer and sources.

const { extractOptionList } = require("../../../packages/geo-core/mcac/evaluate.js");
const {
  FIELD,
  SOURCE,
  SOURCE_COLORS,
  ENTRY,
  PROBE,
  TRUTH_SOURCE,
  MISMATCH_ADVICE,
  isHttpUrl,
  highlightEscapedText,
  escapeRegExp,
  formatFactValueList,
  hasMismatch,
  flag,
  esc
} = require("./mcac-report-shared.js");

function mentionCardHtml(m, brandTerms) {
  const mention = m.mention || {};
  const ranks = (mention.ranks || []).filter((r) => Number.isFinite(r));
  const rankSet = new Set(ranks.filter((r) => r >= 1 && r <= 10));
  const allProbes = Array.isArray(m.probes) ? m.probes : [];
  const discoveryEntries = allProbes
    .map((probe, probeIdx) => ({ probe, probeIdx }))
    .filter(({ probe }) => probe?.type === "discovery");
  const optionGroups = resolveOptionsByProbe(m, brandTerms);
  let answeredIdx = 0;

  return `<article class="card dim-card" id="dim-mention">
    <div class="dim-head">
      <div>
        <span class="dim-code">M · AI 提及明細</span>
        <h3>AI 有沒有提到你？</h3>
        <p class="dim-hint">${mention.n ? `${esc(mention.n)} 題不帶店名的推薦題中，有 ${esc(mention.hits)} 題提到你。` : "這次沒有拿到可判讀的推薦題回答。"}</p>
      </div>
      ${flag(mention.flag)}
    </div>
    ${ranks.length ? `<div class="pos-bar-wrap" aria-label="單次回答列出位置示意">
      <div class="pos-grid">${Array.from({ length: 10 }, (_, idx) => {
        const slot = idx + 1;
        return `<span class="pos-slot${rankSet.has(slot) ? " hit" : ""}">${slot}</span>`;
      }).join("")}</div>
      <p class="pos-caption">單次回答列出位置：<strong>${esc(ranks.map((r) => `第 ${r} 項`).join("、"))}</strong>（僅代表當次列舉先後，非固定排名）</p>
    </div>` : ""}
    <div class="detail-subblock">
      ${discoveryEntries.length
        ? `<p class="sub-label">本次推薦測試題目與提及結果</p><ul class="mention-probe-list">${discoveryEntries.map(({ probe, probeIdx }, dIdx) => {
            const isAnswered = probe.answerStatus === "answered";
            let mentioned = false;
            let listedPos = null;
            let opts = [];
            if (isAnswered) {
              opts = Array.isArray(optionGroups[answeredIdx]) ? optionGroups[answeredIdx] : extractOptionList(probe.answer, brandTerms);
              const selfOpt = opts.find((opt) => opt.isSelf);
              const rankPos = Number.isFinite(ranks[answeredIdx]) ? ranks[answeredIdx] : null;
              listedPos = selfOpt?.rank || rankPos || null;
              const answerMatched = brandTerms.length
                ? highlightEscapedText(probe.answer, brandTerms).includes('class="brand-mark"')
                : false;
              mentioned = Boolean(selfOpt || listedPos || answerMatched);
              answeredIdx += 1;
            }
            const statusHtml = !isAnswered
              ? `<span class="f f-unknown">未取得有效回答</span>`
              : (mentioned ? `<span class="f f-yes">有提及</span>` : `<span class="f f-no">未提及</span>`);
            const posText = !isAnswered
              ? "未取得回答"
              : listedPos
                ? `列在第 ${esc(listedPos)} 項${opts.length ? `（共 ${esc(opts.length)} 項，屬單次回答順序而非固定排名）` : "（非固定排名）"}`
                : (mentioned ? "於內文中提及" : "回答未提及");
            return `<li class="mention-probe-row">
              <div class="mention-probe-head">
                <span class="mention-probe-title">推薦題 ${dIdx + 1}：${esc(probe.query || "")}</span>
                ${statusHtml}
              </div>
              <div class="mention-probe-meta">
                <span>${posText}</span>
                <a class="evidence-jump" href="#probe-${probeIdx + 1}">查看原始回答 ↓</a>
              </div>
            </li>`;
          }).join("")}</ul>`
        : `<p class="dim-hint" style="margin:0">本次未取得可列出的推薦題目與回答。</p>`}
    </div>
  </article>`;
}

function citationCardHtml(m) {
  const citation = m.citation || {};
  const allProbes = Array.isArray(m.probes) ? m.probes : [];
  const entries = Object.entries(citation.by_type || {}).filter(([, count]) => Number(count) > 0).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, count]) => sum + Number(count), 0);
  const officialCount = Number(citation.by_type?.official || 0);
  const officialUrls = Array.isArray(citation.official_urls) ? citation.official_urls : [];
  const isPlatformRoot = citation.reason === "platform_root_input";
  const showDistributionBar = total >= 2 && entries.length > 1;

  return `<article class="card dim-card" id="dim-citation">
    <div class="dim-head">
      <div>
        <span class="dim-code">C · 網站引用明細</span>
        <h3>AI 有沒有引用你的網站？</h3>
        <p class="dim-hint">${isPlatformRoot
          ? "受測網址屬共用平台網域，無法單獨判定為獨立官網引用。"
          : (citation.n ? "分別按「題目數」與「網址紀錄筆數」呈現本次引用來源。" : "這次沒有拿到可歸屬的引用來源。")}</p>
      </div>
      ${flag(citation.flag)}
    </div>
    <div class="citation-metrics-split">
      <div class="citation-metric-cell">
        <span class="citation-metric-label">出現官網引用的題目數（按題計算）</span>
        <strong class="citation-metric-val">${isPlatformRoot
          ? "不適用（共用平台）"
          : (citation.n ? `${esc(citation.official_probes)} / ${esc(citation.n)} 題` : "0 題")}</strong>
        <span class="citation-metric-sub">${isPlatformRoot
          ? "無法單獨歸屬為獨立官網"
          : `分母：有回答的 ${esc(citation.n || 0)} 道題目`}</span>
      </div>
      <div class="citation-metric-cell">
        <span class="citation-metric-label">AI 附上的來源網址紀錄（按筆數計算）</span>
        <strong class="citation-metric-val">共 ${esc(total)} 筆${officialCount > 0 ? `（含官網 ${esc(officialCount)} 筆）` : ""}</strong>
        <span class="citation-metric-sub">單題可能附多個網址，分母不同</span>
      </div>
    </div>
    ${officialUrls.length ? `<div class="detail-subblock">
      <p class="sub-label">被 AI 引用的官網頁面</p>
      <ul class="url-ref-list">${officialUrls.map((u) => {
        const matchedProbes = allProbes
          .map((p, idx) => (Array.isArray(p?.sources) && p.sources.some((s) => s.url === u) ? idx + 1 : null))
          .filter(Boolean);
        return `<li class="url-ref-item">
          ${isHttpUrl(u) ? `<a class="url-raw" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u)}</a>` : `<span>${esc(u)}</span>`}
          ${matchedProbes.length ? `<span class="url-ref-links">${matchedProbes.map((n) => `<a class="evidence-jump" href="#probe-${n}">查看第 ${n} 題證據 ↓</a>`).join("")}</span>` : ""}
        </li>`;
      }).join("")}</ul>
    </div>` : (!isPlatformRoot ? `<div class="detail-subblock"><p class="dim-hint" style="margin:0">本次回答未附上你的官網網址作為引用來源。</p></div>` : "")}
    ${total ? `<div class="detail-subblock">
      <p class="sub-label">引用來源組成（共 ${esc(total)} 筆紀錄）</p>
      ${showDistributionBar ? `<div class="source-bar-track" aria-hidden="true">${entries.map(([type, count]) => `<span class="source-bar-fill" style="flex:${Number(count)};background:${SOURCE_COLORS[type] || "#64748B"}" title="${esc(SOURCE[type] || type)} ${esc(count)} 筆"></span>`).join("")}</div>` : ""}
      <ul class="legend-list" aria-label="引用來源類型分佈">
        ${entries.map(([type, count]) => `<li class="legend-item"><span class="legend-dot" style="background:${SOURCE_COLORS[type] || "#64748B"}" aria-hidden="true"></span><span>${esc(SOURCE[type] || type)}</span><strong>${esc(count)} 筆</strong></li>`).join("")}
      </ul>
    </div>` : `<p class="dim-hint" style="margin:0">這次回答中沒有可分類的外部來源網址。</p>`}
  </article>`;
}

function accuracyCardHtml(report, m) {
  const acc = m.accuracy || {};
  const allProbes = Array.isArray(m.probes) ? m.probes : [];
  const factProbeIdx = allProbes.findIndex((p) => p?.type === "fact");
  return `<article class="card dim-card" id="dim-accuracy">
    <div class="dim-head">
      <div>
        <span class="dim-code">A · 店家資訊比對</span>
        <h3>AI 提供的店家資訊正確嗎？</h3>
        <p class="dim-hint">對照受測頁面公開資料；差異處標示「待核對」，查證前不判定哪一方錯誤。</p>
      </div>
      ${flag(acc.flag)}
    </div>
    <table class="facts">
      <thead><tr><th scope="col">欄位</th><th scope="col">本站頁面</th><th scope="col">AI 回答</th><th scope="col" class="flag">比對狀態</th></tr></thead>
      <tbody>
        ${factRow("電話", report.truth?.phone, acc.claimed?.phone, acc.fields?.phone)}
        ${factRow("地址", report.truth?.address, acc.claimed?.address, acc.fields?.address)}
        ${factRow("營業時間", report.truth?.hours, null, "not_judged")}
      </tbody>
    </table>
    ${hasMismatch(m) ? `<div class="mismatch-banner">${esc(MISMATCH_ADVICE)}</div>` : ""}
    ${factProbeIdx >= 0 ? `<div class="dim-foot-link"><a class="evidence-jump" href="#probe-${factProbeIdx + 1}">查看事實查核原始回答 ↓</a></div>` : ""}
  </article>`;
}

// One row per contact channel: provided, not provided, not tested, or not applicable.
function conversionEntryRows(conv, found, isPlatformRoot) {
  const unknownAction = conv.flag === "unknown";
  const entryRows = [
    {
      name: "官網入口",
      ...(isPlatformRoot
        ? { state: "na", label: "不適用", note: "受測網址為共用平台網域，不單獨判定獨立官網入口" }
        : unknownAction
          ? { state: "untested", label: "未檢測", note: "本次未取得可判讀的行動題回答" }
          : conv.official_entry === true
            ? { state: "yes", label: "已提供", note: "AI 已提供可直接連回官網的入口" }
            : { state: "no", label: "未提供", note: "AI 回答未附上你的官網直連網址" })
    },
    {
      name: "電話",
      ...(unknownAction
        ? { state: "untested", label: "未檢測", note: "本次未取得可判讀的行動題回答" }
        : found.has("phone")
          ? { state: "yes", label: "已提供", note: "回答中有附上聯絡電話" }
          : { state: "no", label: "未提供", note: "行動題回答未附上聯絡電話" })
    },
    {
      name: "地圖",
      ...(unknownAction
        ? { state: "untested", label: "未檢測", note: "本次未取得可判讀的行動題回答" }
        : found.has("map")
          ? { state: "yes", label: "已提供", note: "回答中有附上地圖或導航連結" }
          : { state: "no", label: "未提供", note: "行動題回答未附地圖或導航連結" })
    }
  ];

  const OTHER_CHANNELS = ["booking", "order", "line", "address"];
  const extraChannels = [...found].filter((ch) => ch !== "website" && ch !== "phone" && ch !== "map" && !OTHER_CHANNELS.includes(ch));
  for (const ch of [...OTHER_CHANNELS, ...extraChannels]) {
    if (found.has(ch)) {
      entryRows.push({
        name: ENTRY[ch] || ch,
        state: "yes",
        label: "已提供",
        note: `回答中有提供${ENTRY[ch] || ch}入口`
      });
    }
  }
  const unfoundOthers = OTHER_CHANNELS.filter((ch) => !found.has(ch)).map((ch) => ENTRY[ch] || ch);
  if (unfoundOthers.length) {
    entryRows.push({
      name: `其他入口（${unfoundOthers.join("、")}）`,
      state: unknownAction ? "untested" : "no",
      label: unknownAction ? "未檢測" : "未提供",
      note: unknownAction ? "本次未取得可判讀的行動題回答" : "行動題回答未列出以上其他預約或即時聯絡方式"
    });
  }
  return entryRows;
}

function conversionCardHtml(report, m) {
  const conv = m.conversion || {};
  const allProbes = Array.isArray(m.probes) ? m.probes : [];
  const actionProbeIdx = allProbes.findIndex((p) => p?.type === "action");
  const found = new Set(Array.isArray(conv.entries) ? conv.entries : []);
  const actions = Array.isArray(conv.actions) ? conv.actions : [];
  const isPlatformRoot = m?.citation?.reason === "platform_root_input";
  const unknownAction = conv.flag === "unknown";

  const entryRows = conversionEntryRows(conv, found, isPlatformRoot);

  return `<article class="card dim-card" id="dim-conversion">
    <div class="dim-head">
      <div>
        <span class="dim-code">C · 顧客行動入口</span>
        <h3>顧客能找到你的聯絡方式嗎？</h3>
        <p class="dim-hint">${unknownAction
          ? "行動題未取得可判讀回答，以下皆標示為「未檢測」。"
          : (found.size
            ? `檢出 ${esc(found.size)} 類行動入口；明確區分已提供、未提供與不適用狀態。`
            : "AI 沒有給出明確的聯絡、地圖或預約方式。")}</p>
      </div>
      ${flag(conv.flag)}
    </div>
    <ul class="entry-check-list" aria-label="顧客聯絡與行動入口檢查結果">
      ${entryRows.map((row) => `<li class="entry-check-row${row.state === "yes" ? " entry-check-row--yes" : (row.state === "no" ? " entry-check-row--no" : "")}" title="${esc(row.note)}">
        <span class="entry-check-name">${esc(row.name)}</span>
        <span class="entry-badge entry-badge--${row.state}">${esc(row.label)}</span>
      </li>`).join("")}
    </ul>
    ${actions.length ? `<div class="detail-subblock">
      <p class="sub-label">AI 實際提供的行動入口明細</p>
      <ul class="conv-action-list">
        ${actions.slice(0, 6).map((act) => {
          const targetHtml = isHttpUrl(act.target)
            ? `<a href="${esc(act.target)}" target="_blank" rel="noopener noreferrer">${esc(act.target)}</a>`
            : `<span>${esc(act.target || "未附連結文字")}</span>`;
          const ownerLabel = act.owner || (act.official ? "品牌自有" : "第三方平台");
          return `<li class="conv-action-row">
            <div class="conv-action-main"><span class="conv-action-type">${esc(ENTRY[act.type] || act.type || "其他")}</span>${targetHtml}</div>
            <span class="conv-action-owner${act.official ? " official" : ""}">${esc(ownerLabel)}</span>
          </li>`;
        }).join("")}
      </ul>
    </div>` : ""}
    ${actionProbeIdx >= 0 ? `<div class="dim-foot-link"><a class="evidence-jump" href="#probe-${actionProbeIdx + 1}">查看行動題原始回答 ↓</a></div>` : ""}
  </article>`;
}

function resolveBrandTerms(report, m) {
  const raw = [
    report.entity?.name,
    ...(Array.isArray(report.entity?.terms) ? report.entity.terms : []),
    ...(Array.isArray(m.mention?.matched_terms) ? m.mention.matched_terms : [])
  ];
  return [...new Set(raw.map((t) => String(t || "").trim()).filter((t) => t.length >= 2))].sort((a, b) => b.length - a.length);
}

function resolveOptionsByProbe(m, brandTerms) {
  if (Array.isArray(m.mention?.options_by_probe) && m.mention.options_by_probe.length) {
    return m.mention.options_by_probe;
  }
  const discovery = (Array.isArray(m.probes) ? m.probes : []).filter((p) => p.type === "discovery" && p.answerStatus === "answered");
  return discovery.map((p) => extractOptionList(p.answer, brandTerms));
}

function factRow(label, truth, claimed, status) {
  const claimedText = Array.isArray(claimed) && claimed.length
    ? claimed.join("、")
    : (status === "not_judged" ? "未納入本次題目" : "AI 未提供");
  const listed = Array.isArray(truth?.values) && truth.values.length ? truth.values : (truth?.value ? [truth.value] : []);
  const truthText = listed.length ? `${listed.join("、")}（${TRUTH_SOURCE[truth.source] || "頁面"}${listed.length > 1 ? `等，共 ${listed.length} 組` : ""}）` : "頁面沒有寫";

  if (status === "mismatch") {
    return `<tr class="fact-row fact-row--mismatch"><th scope="row">${esc(label)}</th><td data-label="你的頁面">${esc(truthText)}</td><td data-label="AI 回答">${esc(claimedText)}</td><td class="flag"><span class="f f-part">資訊不一致／待核對</span><span class="fact-sub-status">和你的頁面不一致</span></td></tr>`;
  }

  const plainStatus = status === "not_judged"
    ? "未檢測（v0）"
    : status === "unverifiable"
      ? "無法核對（頁面未寫）"
      : status === "not_provided"
        ? "AI 未提供"
        : status === "correct"
          ? "一致（正確）"
          : (FIELD[status] || "未知");
  return `<tr class="fact-row"><th scope="row">${esc(label)}</th><td data-label="你的頁面">${esc(truthText)}</td><td data-label="AI 回答">${esc(claimedText)}</td><td class="flag"><span class="fact-status-plain">${esc(plainStatus)}</span></td></tr>`;
}

function probeConclusionBadge(probe, brandTerms, m) {
  if (probe.answerStatus !== "answered") {
    return `<span class="f f-unknown">未取得回答</span>`;
  }
  if (probe.type === "discovery") {
    const opts = extractOptionList(probe.answer, brandTerms);
    const matched = opts.some((o) => o.isSelf) || (brandTerms.length ? highlightEscapedText(probe.answer, brandTerms).includes('class="brand-mark"') : false);
    return matched ? `<span class="f f-yes">有提及</span>` : `<span class="f f-no">未提及</span>`;
  }
  if (probe.type === "fact") {
    const accFlag = m?.accuracy?.flag;
    if (accFlag === "mismatch") return `<span class="f f-part">資訊不一致／待核對</span>`;
    if (accFlag === "correct") return `<span class="f f-yes">資訊一致</span>`;
    return flag(accFlag);
  }
  if (probe.type === "action") {
    const convFlag = m?.conversion?.flag;
    if (convFlag === "yes") return `<span class="f f-yes">有行動入口</span>`;
    if (convFlag === "no") return `<span class="f f-no">無行動入口</span>`;
    return `<span class="f f-unknown">未判讀</span>`;
  }
  return "";
}

// The passage of each answer that supports its verdict, by question type.
function discoveryEvidenceHtml(probe, brandTerms) {
  let bodyHtml;
  const cleanTerms = (Array.isArray(brandTerms) ? brandTerms : []).map((t) => String(t || "").trim()).filter((t) => t.length >= 2);
  const pattern = cleanTerms.length ? new RegExp(`(${cleanTerms.map(escapeRegExp).join("|")})`, "i") : null;
  const lines = String(probe.answer || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const matchedLines = pattern ? lines.filter((line) => pattern.test(line)) : [];
  const listedPos = extractOptionList(probe.answer, brandTerms).find((opt) => opt.isSelf)?.rank || null;
  if (matchedLines.length) {
    const excerpt = matchedLines.slice(0, 2).join(" ／ ");
    bodyHtml = `${listedPos ? `列於回答第 ${esc(listedPos)} 項（單次列出順序）：` : "回答原文提及片段："}「${highlightEscapedText(excerpt, brandTerms)}」`;
  } else if (listedPos) {
    bodyHtml = `品牌列於回答第 ${esc(listedPos)} 項（單次列出順序）。`;
  } else {
    bodyHtml = "檢索本題完整回答，未出現受檢品牌名稱。";
  }
  return bodyHtml;
}

function factEvidenceHtml(m) {
  const acc = m?.accuracy || {};
  const aiPhone = formatFactValueList(acc.claimed?.phone, "AI 未提供");
  const aiAddress = formatFactValueList(acc.claimed?.address, "AI 未提供");
  const diffFields = [];
  if (acc.fields?.phone === "mismatch") diffFields.push("電話");
  if (acc.fields?.address === "mismatch") diffFields.push("地址");
  const note = diffFields.length
    ? `（${diffFields.join("與")}與本站頁面不一致，需人工核對）`
    : (acc.flag === "correct" ? "（與本站頁面文字基準一致）" : "");
  return `AI 回答電話：${esc(aiPhone)} ｜ AI 回答地址：${esc(aiAddress)}${esc(note)}`;
}

function actionEvidenceHtml(m) {
  let bodyHtml;
  const actions = Array.isArray(m?.conversion?.actions) ? m.conversion.actions : [];
  if (actions.length) {
    bodyHtml = `本題檢出 ${esc(actions.length)} 筆行動入口：${actions.slice(0, 4).map((a) => `${esc(ENTRY[a.type] || a.type || "其他")}（${esc(a.target || "已說明")}）`).join("、")}`;
  } else {
    bodyHtml = "本題回答中未檢出可點擊官網、電話、地圖或訂位等明確下一步入口。";
  }
  return bodyHtml;
}

function buildProbeEvidenceHtml(probe, brandTerms, m, report) {
  let bodyHtml;
  if (probe.answerStatus !== "answered") {
    bodyHtml = `本次查詢未能取得有效回答（狀態：${probe.answerStatus === "failed" ? "查詢失敗" : "無法判讀"}），標示為未知。`;
  } else if (probe.type === "discovery") {
    bodyHtml = discoveryEvidenceHtml(probe, brandTerms);
  } else if (probe.type === "fact") {
    bodyHtml = factEvidenceHtml(m);
  } else if (probe.type === "action") {
    bodyHtml = actionEvidenceHtml(m);
  } else {
    bodyHtml = `已保存本題原始回答供人工檢視${report?.entity?.name ? `（${esc(report.entity.name)}）` : ""}。`;
  }
  return `<div class="probe-evidence-box"><span class="probe-evidence-label">支持結論的關鍵證據</span>${bodyHtml}</div>`;
}

// What to highlight in an answer: the brand terms, and for the fact question the values the AI gave.
function probeHighlightTerms(probe, brandTerms, m) {
  const accClaimed = probe.type === "fact"
    ? [...(Array.isArray(m?.accuracy?.claimed?.phone) ? m.accuracy.claimed.phone : []), ...(Array.isArray(m?.accuracy?.claimed?.address) ? m.accuracy.claimed.address : [])]
    : [];
  return [...(Array.isArray(brandTerms) ? brandTerms : []), ...accClaimed.filter((v) => String(v || "").trim().length >= 4)];
}

function probeBlock(probe, index, brandTerms, m, report) {
  const sources = Array.isArray(probe.sources) ? probe.sources : [];
  const status = probe.answerStatus === "answered" ? "" : `（${probe.answerStatus === "failed" ? "這題沒有拿到回答，標為未知" : "這題回答無法判讀，標為未知"}）`;
  const hasOfficial = sources.some((s) => s.type === "official");
  const conclusionHtml = probeConclusionBadge(probe, brandTerms, m);
  const srcTagHtml = hasOfficial
    ? `<span class="probe-src-tag is-official">含官網來源（${esc(sources.length)} 筆）</span>`
    : `<span class="probe-src-tag">${esc(sources.length)} 筆來源</span>`;

  const answerHighlightTerms = probeHighlightTerms(probe, brandTerms, m);

  return `<details class="probe-card" id="probe-${index + 1}"${index === 0 ? " open" : ""}>
<summary>
  <span class="probe-q"><span class="probe-num">第 ${index + 1} 題</span><span class="probe-type probe-type--${esc(probe.type || "discovery")}">${esc(PROBE[probe.type] || probe.type)}</span><span>${esc(probe.query || "")}${esc(status)}</span></span>
  <span class="probe-badges">${conclusionHtml}${srcTagHtml}</span>
</summary>
<div class="probe-body">
  ${buildProbeEvidenceHtml(probe, brandTerms, m, report)}
  <p class="probe-sub-head">AI 原始回答</p>
  ${probe.answer ? `<p class="answer">${highlightEscapedText(probe.answer, answerHighlightTerms)}</p>` : `<p class="dim-hint">本題沒有文字回答。</p>`}
  <div class="src-block">
    <p class="probe-sub-head">實際引用來源（${esc(sources.length)} 筆）</p>
    ${sources.length ? `<ul class="src">${sources.map((source) => {
      const label = SOURCE[source.type] || source.type;
      const link = isHttpUrl(source.url)
        ? `<a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.url)}</a>`
        : esc(source.url);
      return `<li>${esc(label)}｜${link}</li>`;
    }).join("")}</ul>` : `<p class="dim-hint" style="margin:0">本題 AI 未提供外部參考來源網址。</p>`}
  </div>
</div>
</details>`;
}

module.exports = {
  mentionCardHtml,
  citationCardHtml,
  accuracyCardHtml,
  conversionCardHtml,
  resolveBrandTerms,
  probeBlock
};
