// Labels, wording and small pure helpers shared by every part of the MCAC report.
// Every model-written string goes through esc() before it reaches the page.

const { computeMcacScore } = require("../../../packages/geo-core/mcac/evaluate.js");

const FLAG = {
  yes: ["有", "yes"],
  part: ["部分", "part"],
  no: ["無", "no"],
  unknown: ["未知", "unknown"],
  correct: ["一致", "yes"],
  mismatch: ["資訊不一致／待核對", "part"],
  not_provided: ["未提供", "absent"],
  unverifiable: ["無法核對", "unknown"]
};

const FIELD = {
  correct: "一致（正確）",
  mismatch: "資訊不一致／待核對（和你的頁面不一致）",
  not_provided: "AI 未提供",
  unverifiable: "無法核對（頁面未寫）",
  unknown: "未知",
  not_judged: "未納入比對（v0）"
};

const SOURCE = {
  official: "官網",
  maps: "地圖",
  social: "社群",
  booking: "訂位平台",
  ugc: "評論論壇",
  wiki: "維基",
  gov_edu: "政府學校",
  other: "其他",
  unattributable: "無法歸屬"
};

const SOURCE_COLORS = {
  official: "#34D399",
  maps: "#60A5FA",
  booking: "#818CF8",
  social: "#F472B6",
  ugc: "#FBBF24",
  wiki: "#38BDF8",
  gov_edu: "#2DD4BF",
  other: "#94A3B8",
  unattributable: "#64748B"
};

const ENTRY = {
  website: "網站",
  map: "地圖",
  phone: "電話",
  booking: "訂位",
  order: "訂購",
  line: "LINE",
  address: "地址",
  other: "其他"
};

const PROBE = {
  discovery: "推薦題（不帶店名）",
  fact: "事實題",
  action: "行動題"
};

const TRUTH_SOURCE = {
  json_ld: "結構化資料",
  visible_text: "頁面文字"
};

const ACTION_TYPE_LABELS = {
  technical: "網站設定",
  content: "網站內容",
  positioning: "品牌說明"
};

const CHECK_META = {
  homepage_fetch: { label: "首頁連線讀取", group: "爬蟲存取", role: "developer" },
  indexable: { label: "搜尋引擎收錄設定", group: "爬蟲存取", role: "developer" },
  googlebot_access: { label: "Google 搜尋爬蟲權限", group: "爬蟲存取", role: "developer" },
  oai_search_access: { label: "ChatGPT 搜尋爬蟲權限", group: "爬蟲存取", role: "developer" },
  claude_search_access: { label: "Claude 搜尋爬蟲權限", group: "爬蟲存取", role: "developer" },
  sitemap_valid: { label: "網站地圖 (sitemap.xml)", group: "索引探索", role: "developer" },
  homepage_in_sitemap: { label: "首頁列於網站地圖", group: "索引探索", role: "developer" },
  sitemap_declared: { label: "robots.txt 宣告網站地圖", group: "索引探索", role: "developer" },
  canonical: { label: "主要網址設定 (Canonical)", group: "索引探索", role: "developer" },
  title: { label: "頁面標題 (Title)", group: "語意標記", role: "owner" },
  description: { label: "頁面摘要 (Meta Description)", group: "語意標記", role: "owner" },
  h1: { label: "首頁大標題 (H1)", group: "語意標記", role: "owner" },
  open_graph: { label: "社群分享標籤 (Open Graph)", group: "語意標記", role: "developer" },
  valid_schema: { label: "商家結構化資料 (JSON-LD)", group: "語意標記", role: "developer" },
  relevant_schema: { label: "商家資料類型相符", group: "語意標記", role: "developer" },
  readable_text: { label: "首頁可讀文字份量", group: "內容可讀", role: "owner" },
  initial_html_text: { label: "原始 HTML 內文可讀性", group: "內容可讀", role: "developer" },
  render_consistency: { label: "網頁渲染與文字呈現", group: "內容可讀", role: "developer" },
  image_alt: { label: "圖片文字說明 (Alt)", group: "內容可讀", role: "owner" },
  heading_structure: { label: "標題層級結構", group: "內容可讀", role: "owner" },
  faq: { label: "常見問答 (FAQ) 段落", group: "可引用性", role: "owner" },
  cases: { label: "案例、菜單或服務實例", group: "可引用性", role: "owner" },
  comparisons: { label: "服務地區、分店或方案說明", group: "可引用性", role: "owner" },
  proof: { label: "評價、證照或客觀證明", group: "可引用性", role: "owner" },
  service_clarity: { label: "服務與聯絡資訊清楚度", group: "可引用性", role: "owner" }
};

const ISSUE_TO_CHECK_ID = {
  "Homepage fetchability": "homepage_fetch",
  "Indexability": "indexable",
  "Googlebot access": "googlebot_access",
  "OAI-SearchBot": "oai_search_access",
  "Claude-SearchBot": "claude_search_access",
  "Sitemap": "sitemap_valid",
  "Canonical": "canonical",
  "HTML title": "title",
  "Meta description": "description",
  "H1": "h1",
  "Structured data": "valid_schema",
  "Readable content": "readable_text",
  "JavaScript rendering": "render_consistency",
  "Image alt": "image_alt",
  "Heading structure": "heading_structure"
};

const MISMATCH_ADVICE = "AI 給的電話或地址和你的頁面不同。可能是頁面資料過時，也可能是 Google 地圖等其他平台列的資料不一樣；請確認哪一個正確，並把官網、粉專、Google 商家等各平台的資料統一。";

// Always recomputed from the four results: reports stored before 2026-11-15 carry a score that
// was rescaled from fewer than four results, and the stored copy must not override the rule.
function resolveScore(m) {
  return computeMcacScore(m);
}

function isDemoReport(report) {
  return Boolean(
    report?.isDemo === true
    || report?.demo === true
    || report?.mode === "demo"
    || /^(real_lite_)?demo([-_]|$)/i.test(String(report?.id || ""))
  );
}

function isHttpUrl(value) {
  try {
    const parsed = new URL(String(value || ""));
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function probeScopeText(probes) {
  const list = Array.isArray(probes) ? probes : [];
  if (!list.length) return "0 題實測（未詢問 AI）";
  const counts = { discovery: 0, fact: 0, action: 0 };
  for (const p of list) {
    if (p?.type in counts) counts[p.type] += 1;
  }
  const parts = [];
  if (counts.discovery) parts.push(`推薦 ${counts.discovery} 題`);
  if (counts.fact) parts.push(`事實 ${counts.fact} 題`);
  if (counts.action) parts.push(`行動 ${counts.action} 題`);
  return `${list.length} 題實測${parts.length ? `（${parts.join("・")}）` : ""}`;
}

// How many rows of the site checklist passed.
function countPassed(checklist) {
  return checklist.filter((row) => row.status === "pass").length;
}

function highlightEscapedText(rawText, terms) {
  const source = String(rawText ?? "");
  const cleanTerms = [...new Set((Array.isArray(terms) ? terms : []).map((t) => String(t || "").trim()).filter((t) => t.length >= 2))]
    .sort((a, b) => b.length - a.length);
  if (!cleanTerms.length) return esc(source);
  const pattern = new RegExp(`(${cleanTerms.map(escapeRegExp).join("|")})`, "gi");
  return source.split(pattern).map((part, idx) => (idx % 2 === 1 ? `<mark class="brand-mark">${esc(part)}</mark>` : esc(part))).join("");
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatFactValueList(values, emptyLabel) {
  return Array.isArray(values) && values.length ? values.join("、") : emptyLabel;
}

function hasMismatch(m) {
  return m?.accuracy?.fields?.phone === "mismatch" || m?.accuracy?.fields?.address === "mismatch";
}

function flag(value) {
  const [label, tone] = FLAG[value] || FLAG.unknown;
  return `<span class="f f-${tone}">${label}</span>`;
}

// The pipeline version ends in the engine id. The site does not say which engine ran the
// check (2026-10-21), so the footer shows the version without it.
function pipelineLabel(report) {
  const version = String(report.pipelineVersion || "");
  const engine = report.engine?.id || report.provider;
  const trimmed = engine && version.endsWith(`-${engine}`) ? version.slice(0, -engine.length - 1) : version;
  return trimmed.replace(/-(perplexity|gemini|sonar|deepseek)$/i, "");
}

function taipeiTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false });
}

// When the Worker measured a different entry from what the user typed (apex https dead, www
// live), the report says which URL was read and which was typed.
function entryNote(report) {
  const requested = String(report.requestedUrl || "");
  const measured = String(report.finalUrl || report.url || "");
  if (!requested || !measured || requested === measured) return "";
  return `實際入口 ${measured}（輸入 ${requested}）`;
}

function safeHost(value) {
  try { return new URL(value).hostname.replace(/^www\./, ""); } catch { return String(value || ""); }
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
}

module.exports = {
  FLAG,
  FIELD,
  SOURCE,
  SOURCE_COLORS,
  ENTRY,
  PROBE,
  TRUTH_SOURCE,
  ACTION_TYPE_LABELS,
  CHECK_META,
  ISSUE_TO_CHECK_ID,
  MISMATCH_ADVICE,
  resolveScore,
  isDemoReport,
  isHttpUrl,
  probeScopeText,
  countPassed,
  highlightEscapedText,
  escapeRegExp,
  formatFactValueList,
  hasMismatch,
  flag,
  pipelineLabel,
  taipeiTime,
  entryNote,
  safeHost,
  esc
};
