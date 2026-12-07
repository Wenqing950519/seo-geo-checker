// First screen of the MCAC report: the one-sentence conclusion, the four summary tiles, the
// priorities and the score ring that make up the health-check sheet.

const {
  FIELD,
  ENTRY,
  ACTION_TYPE_LABELS,
  resolveScore,
  isDemoReport,
  probeScopeText,
  countPassed,
  hasMismatch,
  flag,
  taipeiTime,
  entryNote,
  safeHost,
  esc
} = require("./mcac-report-shared.js");

// How the sentence opens: whether the unbranded recommendation answers named the shop.
function conclusionLead(men, cit) {
  let lead;
  if (men.flag === "yes" && cit.flag === "yes") {
    lead = "AI 已在推薦提問中提到你的店，且回答有附上你的網站連結";
  } else if (men.flag === "yes") {
    lead = "AI 已經提到你的店";
  } else if (men.flag === "part") {
    lead = `AI 在部分推薦提問中有提到你的店（${men.hits} / ${men.n} 題）`;
  } else if (men.flag === "no" && (cit.flag === "yes" || cit.flag === "part")) {
    lead = "AI 查核時能找到你的網站，但在不帶店名的推薦提問中尚未提到你的店";
  } else if (men.flag === "no") {
    lead = "AI 在本次不帶店名的推薦提問中尚未提到你的店";
  } else {
    lead = "本次推薦提問未取得足夠回應，尚無法判讀是否被提及";
  }
  return lead;
}

// The closing clause when a phone or address differs from the page: which one to check first.
function mismatchTail(acc) {
  let tail;
  const phoneDiff = acc.fields?.phone === "mismatch";
  const addrDiff = acc.fields?.address === "mismatch";
  if (phoneDiff && addrDiff) {
    tail = "，但電話與地址資訊和你的頁面不一致，建議優先確認並統一各平台資料。";
  } else if (addrDiff) {
    tail = "，但地址資訊有差異（和你的頁面不一致），建議優先確認。";
  } else if (phoneDiff) {
    tail = "，但電話資訊有差異（和你的頁面不一致），建議優先確認。";
  } else {
    tail = "，但聯絡資訊和你的頁面不一致，建議優先確認。";
  }
  return tail;
}

// How the sentence closes: the first gap worth acting on, in a fixed order of importance.
function conclusionTail(m, { men, cit, acc, conv }) {
  let tail;
  if (hasMismatch(m)) {
    tail = mismatchTail(acc);
  } else if (acc.flag === "not_provided") {
    tail = "，但 AI 未能提供你的電話或地址，建議優先在官網補齊文字版營業資訊。";
  } else if (acc.flag === "unverifiable" && conv.flag === "no") {
    tail = "，且受測頁面未偵測到電話或地址、AI 回答也缺少聯絡入口，建議先補齊文字版聯絡資訊。";
  } else if (acc.flag === "unverifiable") {
    tail = "，但受測頁面未偵測到文字版電話或地址，目前無法核對 AI 說法是否一致，建議優先補齊。";
  } else if (conv.flag === "no") {
    tail = "，但回答中缺少電話、地圖或預約等聯絡入口，建議優先在網站明顯處補上行動管道。";
  } else if (conv.flag === "yes" && conv.official_entry === false && cit.reason !== "platform_root_input") {
    tail = cit.flag === "no"
      ? "，且回答尚未引用官網或提供官網直連入口，建議確認官網說明與外部平台網址設定。"
      : "，但顧客行動入口僅導向第三方平台或電話、未直連官網，建議在商家檔案補上官網連結。";
  } else if (cit.flag === "no" && cit.reason !== "platform_root_input") {
    tail = "，但回答尚未引用你的網站作為來源，建議優先補強官網的品牌介紹與服務說明。";
  } else if (men.flag === "no") {
    tail = "，建議優先補強網站上的地區、服務特色與常見問題，讓 AI 更容易辨識並推薦你。";
  } else if (cit.reason === "platform_root_input") {
    tail = acc.flag === "correct"
      ? "，聯絡資訊已可核對；因本次輸入為社群或平台共用網址，引用來源無法單獨歸屬為獨立官網。"
      : "；因本次輸入為社群或平台共用網址，引用來源無法單獨歸屬為獨立官網。";
  } else if (acc.flag === "correct" && conv.flag === "yes") {
    tail = "，基本聯絡資訊與頁面一致且具備行動入口，建議持續維持官網與各平台資料同步。";
  } else {
    tail = "，部分項目因當次回應缺漏尚未判讀完整，建議參考下方各題實錄與網站基礎檢查。";
  }
  return tail;
}

function buildNaturalConclusion(report, m) {
  const men = m.mention || {};
  const cit = m.citation || {};
  const acc = m.accuracy || {};
  const conv = m.conversion || {};

  const allUnknown = [men.flag, cit.flag, acc.flag, conv.flag]
    .every((val) => !val || val === "unknown");

  if (allUnknown) {
    return report.limited
      ? "本次因無法完整讀取網站內容，尚未進行 AI 實測與資訊核對；請確認網址可公開瀏覽後再檢查一次。"
      : "本次尚未取得足夠可判讀的 AI 回應，暫無法評估各項表現；建議確認受測網址狀態後再檢查一次。";
  }

  return `${conclusionLead(men, cit)}${conclusionTail(m, { men, cit, acc, conv })}`;
}

// One summary tile per MCAC finding, in the order the report reads them.
function mentionTile(men) {
  const ranks = (men.ranks || []).filter((r) => Number.isFinite(r));
  const bestRank = ranks.length ? Math.min(...ranks) : null;
  return {
    id: "mention",
    cls: "m",
    code: "M",
    question: "AI 有沒有提到你？",
    dimLabel: "提及",
    flagValue: men.flag,
    stat: men.n
      ? `${men.hits} / ${men.n} 題提到${bestRank ? ` · 第 ${bestRank} 項` : ""}`
      : "無有效回答",
    note: men.n
      ? (men.hits > 0 ? `不帶店名 ${men.n} 題中出現 ${men.hits} 次` : `不帶店名 ${men.n} 題均未提及`)
      : "推薦題尚無可判讀回應"
  };
}

function citationTile(cit, isPlatformRoot) {
  const totalSources = Object.values(cit.by_type || {}).reduce((s, n) => s + Number(n || 0), 0);
  const officialCount = Number(cit.by_type?.official || 0);
  return {
    id: "citation",
    cls: "c1",
    code: "C",
    question: "AI 有沒有引用你的網站？",
    dimLabel: "引用來源",
    flagValue: cit.flag,
    stat: isPlatformRoot
      ? "共用平台網址"
      : (cit.n ? `${cit.official_probes} / ${cit.n} 題引用官網` : "無可判讀來源"),
    note: isPlatformRoot
      ? "非獨立官網網域"
      : (totalSources ? `共 ${totalSources} 筆來源${officialCount ? `（官網 ${officialCount} 筆）` : ""}` : "尚無外部引用來源")
  };
}

function accuracyTile(acc) {
  const phoneField = acc.fields?.phone === "mismatch" ? "不一致" : acc.fields?.phone === "correct" ? "正確" : (FIELD[acc.fields?.phone] || "未知");
  const addrField = acc.fields?.address === "mismatch" ? "不一致" : acc.fields?.address === "correct" ? "正確" : (FIELD[acc.fields?.address] || "未知");
  return {
    id: "accuracy",
    cls: "a",
    code: "A",
    question: "店家資訊有沒有一致？",
    dimLabel: "資訊正確性",
    flagValue: acc.flag,
    stat: `電話${phoneField} ｜ 地址${addrField}`,
    note: acc.flag === "mismatch"
      ? "與頁面有差異，請比對下方並統一"
      : acc.flag === "correct"
        ? "與受測頁面公開資料相符"
        : acc.flag === "unverifiable"
          ? "頁面未寫文字版電話或地址"
          : acc.flag === "not_provided"
            ? "AI 未回覆電話或地址"
            : "尚無可核對回應"
  };
}

function conversionTile(conv, isPlatformRoot) {
  const convEntries = Array.isArray(conv.entries) ? conv.entries : [];
  return {
    id: "conversion",
    cls: "c2",
    code: "C",
    question: "顧客能不能找到聯絡入口？",
    dimLabel: "行動資訊",
    flagValue: conv.flag,
    stat: conv.flag === "unknown"
      ? "無有效回答"
      : (convEntries.length
        ? `${convEntries.length} 種入口${isPlatformRoot ? "" : ` · 官網直連：${conv.official_entry ? "有" : "無"}`}`
        : "0 種聯絡入口"),
    note: conv.flag === "unknown"
      ? "行動題尚無可判讀回應"
      : (convEntries.length ? convEntries.map((e) => ENTRY[e] || e).join("・") : "未給出聯絡或導航方式")
  };
}

function buildHeroSummaryTiles(report, m) {
  const cit = m.citation || {};
  const isPlatformRoot = cit.reason === "platform_root_input";
  return [
    mentionTile(m.mention || {}),
    citationTile(cit, isPlatformRoot),
    accuracyTile(m.accuracy || {}),
    conversionTile(m.conversion || {}, isPlatformRoot)
  ];
}

// Each step below appends at most one priority; the badge number is the item's place in the list.
function addMismatchPriority(items, m, acc) {
  if (hasMismatch(m)) {
    const diffFields = [];
    if (acc.fields?.phone === "mismatch") diffFields.push("電話");
    if (acc.fields?.address === "mismatch") diffFields.push("地址");
    const which = diffFields.length ? diffFields.join("與") : "電話與地址";
    items.push({
      priority: "p1",
      badge: "優先 1",
      basis: "資訊正確性",
      title: `核對並統一各平台的${which}`,
      summary: "確認正確資訊並同步官網、Google 商家與粉專。"
    });
  }
}

function addContactFactsPriority(items, acc) {
  if (acc.flag === "unverifiable" || acc.flag === "not_provided") {
    items.push({
      priority: items.length === 0 ? "p1" : "p2",
      badge: `優先 ${items.length + 1}`,
      basis: acc.flag === "unverifiable" ? "頁面文字擷取" : "事實查核",
      title: "首頁或聯絡頁補齊純文字電話地址",
      summary: acc.flag === "unverifiable"
        ? "頁面未偵測到純文字電話或地址，勿僅放圖片。"
        : "在頁尾、聯絡頁與商家檔案補齊完整聯絡資訊。"
    });
  }
}

function addEntryPriority(items, conv, cit) {
  if (conv.flag === "no") {
    items.push({
      priority: items.length === 0 ? "p1" : "p2",
      badge: `優先 ${items.length + 1}`,
      basis: "行動資訊",
      title: "補上明顯的電話、地圖與預約連結",
      summary: "首頁頂部與頁尾建議放置可點擊聯絡與導航入口。"
    });
  } else if (conv.flag === "yes" && conv.official_entry === false && cit.reason !== "platform_root_input") {
    items.push({
      priority: items.length === 0 ? "p1" : "p2",
      badge: `優先 ${items.length + 1}`,
      basis: "行動資訊",
      title: "在 Google 商家綁定官網連結",
      summary: "補齊外部平台官網網址，導回品牌自有頁面。"
    });
  }
}

// Fills the remaining places from the site checks' own recommended actions.
function addSiteActionPriorities(items, checks) {
  const siteActions = Array.isArray(checks?.actions) ? checks.actions : [];
  for (const action of siteActions) {
    if (items.length >= 3) break;
    const title = String(action.target_zh || "").trim();
    if (!title) continue;
    if (items.some((it) => it.title.includes("電話") && /聯絡|service_clarity/.test(title))) continue;
    items.push({
      priority: `p${items.length + 1}`,
      badge: `優先 ${items.length + 1}`,
      basis: ACTION_TYPE_LABELS[action.type] || "網站條件",
      title,
      summary: String(action.recommendation_zh || action.reason_zh || "").slice(0, 68)
    });
  }
}

// When the shop is not mentioned or not cited, the site's own gaps become the next priorities.
function addVisibilityPriorities(items, report, m, checks) {
  const cit = m.citation || {};
  const men = m.mention || {};
  const hasVisibilityGap = men.flag === "no" || men.flag === "part" || (cit.flag === "no" && cit.reason !== "platform_root_input");
  if (items.length < 3 && hasVisibilityGap && !report.limited) {
    addSiteActionPriorities(items, checks);
    if (items.length < 3 && (men.flag === "no" || cit.flag === "no") && !items.some((it) => it.title.includes("地區"))) {
      items.push({
        priority: `p${items.length + 1}`,
        badge: `優先 ${items.length + 1}`,
        basis: men.flag === "no" ? "推薦提及" : "官網引用",
        title: "補充服務地區、主打項目與常見問題",
        summary: "用清楚文字說明地區與特色，協助 AI 辨識品牌。"
      });
    }
  }
}

function buildPriorityItems(report, m, checks) {
  const items = [];
  const acc = m.accuracy || {};

  addMismatchPriority(items, m, acc);
  addContactFactsPriority(items, acc);
  addEntryPriority(items, m.conversion || {}, m.citation || {});
  addVisibilityPriorities(items, report, m, checks);

  return items.slice(0, 3);
}

function scoreRingSvg(score) {
  const radius = 47;
  const circumference = 2 * Math.PI * radius;
  const value = Number.isFinite(score?.value) ? Math.max(0, Math.min(100, score.value)) : 0;
  const dashOffset = Number.isFinite(score?.value) ? circumference * (1 - value / 100) : circumference;
  const stroke = !Number.isFinite(score?.value)
    ? "#64748B"
    : score.tone === "yes"
      ? "#34D399"
      : score.tone === "part"
        ? "#FBBF24"
        : "#F87171";
  return `<svg width="116" height="116" viewBox="0 0 116 116" aria-hidden="true">
    <circle cx="58" cy="58" r="${radius}" fill="none" stroke="rgba(226,232,240,.12)" stroke-width="10"/>
    <circle cx="58" cy="58" r="${radius}" fill="none" stroke="${stroke}" stroke-width="10" stroke-linecap="round"
      stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}"
      transform="rotate(-90 58 58)"/>
  </svg>`;
}

function flagBadge(label, tone) {
  const safeTone = ["yes", "part", "no", "unknown", "absent"].includes(tone) ? tone : "unknown";
  return `<span class="f f-${safeTone}">${esc(label || "未知")}</span>`;
}

// A. Who was checked, when, and over which questions.
function heroIdentityHtml(report, probes) {
  const host = safeHost(report.finalUrl || report.url);
  const displayBrand = report.entity?.name || host;
  const subParts = [];
  if (report.entity?.name && report.entity.name !== host && host) subParts.push(host);
  if (report.entity?.location) subParts.push(report.entity.location);
  const measuredUrl = report.finalUrl || report.url || "";
  const entry = entryNote(report);
  const demo = isDemoReport(report);
  return `<!-- A. Report Identity -->
    <div class="hero-identity">
      <div class="hero-eyebrow-row">
        <div class="hero-eyebrow-group">
          <span class="hero-eyebrow">GeoCheck · AI 能見度檢測單</span>
          ${demo ? `<span class="demo-badge">示範資料（非實際即時檢測）</span>` : ""}
        </div>
        <a class="method-link" href="#method-note">檢測方法與評估範圍說明 →</a>
      </div>
      <h1 class="hero-title">${esc(displayBrand)}${subParts.length ? ` <span class="hero-title-sub">${esc(subParts.join(" · "))}</span>` : ""}</h1>
      <div class="hero-meta">
        <span class="hero-meta-item">受檢網址 <b>${esc(measuredUrl || host || "—")}</b>${entry ? `（${esc(entry)}）` : ""}</span>
        <span class="hero-meta-item">檢測日期 <b>${esc(taipeiTime(report.createdAt))}</b></span>
        <span class="hero-meta-item">檢測範圍 <b>${esc(probeScopeText(probes))}</b></span>
      </div>
    </div>`;
}

// B + C. The score ring beside the four findings.
function heroOverviewHtml(score, tiles) {
  const scoreAvailable = Number.isFinite(score.value);
  const scoreNote = scoreAvailable
    ? "綜合主動提及、官網引用、資訊正確性與行動入口。"
    : score.status === "partial"
      ? "四項都量到才給分；這次有項目沒拿到可判讀的回答，請看右側各項結果（未知不等於 0）。"
      : "缺少可判讀回答，暫不計分（未知不等於 0）。";
  return `<!-- B + C. Unified Score Ring + 4 Colorful MCAC Summary Grid -->
    <div class="overview-card" aria-label="AI 可見度總覽與四項結果摘要">
      <div class="gauge-zone">
        <div class="gauge-wrap">
          ${scoreRingSvg(score)}
          <div class="gauge-center">
            <span class="gauge-num">${scoreAvailable ? esc(score.value) : "—"}</span>
            <span class="gauge-den">${scoreAvailable ? "/ 100" : "未知"}</span>
          </div>
        </div>
        <div class="gauge-meta">
          <p class="score-label">AI 可見度</p>
          ${flagBadge(score.label, score.tone)}
          <p class="score-desc">${esc(scoreNote)}</p>
        </div>
      </div>
      <div class="strip-zone">
        ${tiles.map((t) => `<article class="hero-dim-card dim-tone--${t.cls}">
          <div class="hero-dim-top">
            <span class="hero-dim-label"><i class="dim-code-dot" aria-hidden="true">${t.code}</i> ${esc(t.dimLabel)}</span>
            ${flag(t.flagValue)}
          </div>
          <h3>${esc(t.question)}</h3>
          <div class="hero-dim-stat">${esc(t.stat)}</div>
          <p class="hero-dim-note">${esc(t.note)}</p>
        </article>`).join("\n")}
      </div>
    </div>`;
}

// D. Up to three things to do first, or why there are none.
function heroPrioritiesHtml(report, m, priorities) {
  return `<!-- D. 1-3 Priority Actions -->
    <div class="hero-section">
      <div class="hero-section-head">
        <h2>建議優先處理事項</h2>
      </div>
      ${priorities.length ? `<ol class="hero-actions-list cols-${Math.min(priorities.length, 3)}">
        ${priorities.map((item) => `<li class="hero-action-item hero-action-item--${item.priority}">
          <div class="hero-action-head">
            <span class="hero-action-badge">${esc(item.badge)}</span>
            <span class="hero-action-basis">依據：${esc(item.basis)}</span>
          </div>
          <h3>${esc(item.title)}</h3>
          <p>${esc(item.summary)}</p>
        </li>`).join("\n")}
      </ol>` : `<div class="hero-actions-empty">
        <p>${(report.limited || [m.mention?.flag, m.citation?.flag, m.accuracy?.flag, m.conversion?.flag].every((v) => !v || v === "unknown"))
          ? "本次未能完整取得可核對資料，暫無足夠證據列出改善項目。"
          : "本次四項檢測未發現明確缺口，維持各平台資訊同步即可。"}</p>
      </div>`}
    </div>`;
}

// E. Jump links to the evidence sections below the first screen.
function heroDetailNavHtml(probes, checklist) {
  const passCount = countPassed(checklist);
  return `<!-- E. Navigation to Detailed Results -->
    <nav class="hero-detail-nav" aria-label="查看詳細結果">
      <span class="hero-detail-nav__label">詳細證據</span>
      <div class="hero-detail-nav__links">
        <a class="hero-jump" href="#detail-mcac">四項證據明細 ↓</a>
        <a class="hero-jump" href="#detail-probes">AI 原始回答（${esc(probes.length)} 題）↓</a>
        <a class="hero-jump" href="#detail-checks">網站基礎檢查（${checklist.length ? `${esc(passCount)}/${esc(checklist.length)} 通過` : "查看項目"}）↓</a>
      </div>
    </nav>`;
}

function heroSheetHtml(report, m, probes, checklist, checks) {
  const score = resolveScore(m);
  const conclusion = buildNaturalConclusion(report, m);
  const tiles = buildHeroSummaryTiles(report, m);
  const priorities = buildPriorityItems(report, m, checks);
  const conclusionTone = hasMismatch(m) ? "part" : (m.mention?.flag === "yes" && m.citation?.flag === "yes" ? "yes" : "info");

  return `<section class="hero-sheet" aria-label="AI 能見度檢測單">
    ${heroIdentityHtml(report, probes)}

    ${report.limited ? `<div class="limited-banner">本次無法完整讀取受測網站，未能詢問全部或部分 AI 題目；以下標示「未知」代表缺乏可判讀資料，不代表 0。</div>` : ""}

    ${heroOverviewHtml(score, tiles)}

    <!-- One-sentence Dynamic Conclusion -->
    <div class="hero-conclusion tone-${conclusionTone}">
      <span class="hero-block-kicker">一句話結論</span>
      <p class="hero-conclusion__text">${esc(conclusion)}</p>
    </div>

    ${heroPrioritiesHtml(report, m, priorities)}

    ${heroDetailNavHtml(probes, checklist)}
  </section>`;
}

module.exports = { buildNaturalConclusion, buildPriorityItems, heroSheetHtml };
