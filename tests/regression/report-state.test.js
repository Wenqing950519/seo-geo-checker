const assert = require("node:assert/strict");
const Module = require("node:module");
const { AppError } = require("../../packages/shared/errors.js");
const { createFetchLimitedReport, applyV2Audit } = require("../../apps/web/report/real-lite-audit-v2-core.js");

const fetchLimited = createFetchLimitedReport("https://example.com/", new AppError("Failed to fetch homepage: timeout", { stage: "fetch_homepage", retryable: true }));
assert.equal(fetchLimited.audit.score.value, null);
assert.equal(fetchLimited.audit.score.site_readiness_value, null);
assert.equal(fetchLimited.audit.score.evidence_status, "unavailable");

const input = {
  homepage: {
    url: "https://example.com/", finalUrl: "https://example.com/", statusCode: 200,
    text: "Example Service Taipei. Contact and pricing. What is the price? How to book? Licensed service result 20%. ".repeat(30),
    initialTextLength: 2000, headers: {},
    metadata: { title: "Example Service", description: "Taipei service", h1: "Example Service", canonical: "https://example.com/", ogTitle: "Example Service", ogDescription: "Taipei service", imageCount: 0, imagesWithAlt: 0, headingLevels: [1, 2], jsonLd: { validCount: 1, types: ["Organization"] } }
  },
  technical: { robots: { readable: true, sitemaps: [], botAccess: { Googlebot: { allowed: true }, "OAI-SearchBot": { allowed: true }, "Claude-SearchBot": { allowed: true } } }, sitemap: { valid: false, homepageIncluded: false } }
};
const audit = { score: {}, positioning: {}, technical_seo: { issues: [] }, content_citeability: {}, priority_actions: [], limitations_zh: [] };
const unavailable = applyV2Audit(structuredClone(audit), input);
assert.equal(unavailable.score.value, null);
assert.ok(Number.isFinite(unavailable.score.site_readiness_value));
assert.equal(unavailable.score.label, "目前無可用證據");

input.searchContext = {
  enabled: true,
  authority: { enabled: true, citations: ["https://example.com/"], searchResults: [] },
  discovery: [
    { enabled: true, query: "Taipei service", answer: "Example Service", citations: ["https://example.com/"], searchResults: [] },
    { enabled: true, query: "Taipei service comparison", answer: "Example Service", citations: ["https://example.com/about"], searchResults: [] }
  ]
};
const measured = applyV2Audit(structuredClone(audit), input);
assert.equal(measured.score.label, "高");
assert.ok(Number.isFinite(measured.score.value));
assert.equal(measured.score.evidence_status, "measured");
scoreBlockCases();
measuredReportCases().then(() => console.log("report state tests passed")).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

// applyV2Audit with every measured part supplied: the score block copies them and derives the labels.
function scoreBlockCases() {
  const trust = (value, total, valid) => ({ value, label: "穩定", summary_zh: "摘要", status: "measured", raw_score: 81, applied_cap: 69, caps: ["few_valid_runs"], components: { answer_adoption: { value: 50 } }, denominator: { total_runs: total, valid_runs: valid } });
  const parts = (aiTrustIndex, score, confidence) => ({
    signals: { fetched: true, title: "t", h1: "h", textLength: 900, renderGainRatio: 0, sitemapValid: true, validSchema: true, relevantSchema: true, canonical: true, imageAltRatio: 1, description: "d", headingStructure: true, geoSignals: { faq: true, cases: true, comparisons: true, proof: true, serviceClarity: true } },
    siteReadiness: { score, evidenceCoverage: 88, rawScore: 91, cap: 90, caps: ["cap"], breakdown: { technical: 40 }, checks: [{ id: "title" }] },
    perplexityObservation: { authority: { entityGrounded: true }, ...(confidence && { confidence }) },
    geoAssessment: { score: 55 },
    aiTrustIndex
  });
  const scored = (measurement) => applyV2Audit({ score: { summary_zh: "舊摘要", kept: true }, positioning: {}, technical_seo: {}, limitations_zh: [] }, { homepage: input.homepage, technical: input.technical, measurement });

  const full = scored(parts(trust(72, 3, 2), 85, "high"));
  assert.deepEqual(Object.keys(full.score), ["summary_zh", "kept", "value", "ai_trust_value", "legacy_geo_value", "site_readiness_value", "technical_value", "label", "readiness_label", "site_readiness_label",
    "evidence_status", "evidence_coverage", "query_run_coverage", "evidence_confidence", "algorithm_version", "raw_score", "applied_cap", "caps", "breakdown", "denominator", "legacy_geo_assessment",
    "site_readiness_raw_score", "site_readiness_cap", "site_readiness_caps", "site_readiness_breakdown", "rules", "scoring_basis_zh"]);
  assert.deepEqual(full.score, {
    summary_zh: "摘要", kept: true, value: 72, ai_trust_value: 72, legacy_geo_value: 55, site_readiness_value: 85, technical_value: 85, label: "穩定", readiness_label: "Decent", site_readiness_label: "Strong",
    evidence_status: "measured", evidence_coverage: 88, query_run_coverage: 67, evidence_confidence: "high", algorithm_version: "ai-trust-1.0.0", raw_score: 81, applied_cap: 69, caps: ["few_valid_runs"],
    breakdown: { answer_adoption: { value: 50 } }, denominator: { total_runs: 3, valid_runs: 2 }, legacy_geo_assessment: { score: 55 },
    site_readiness_raw_score: 91, site_readiness_cap: 90, site_readiness_caps: ["cap"], site_readiness_breakdown: { technical: 40 }, rules: [{ id: "title" }],
    scoring_basis_zh: "AI 信任值 v1：AI 回答有提到品牌占 65%，AI 回答有引用官網占 35%。拿不到回答的題目標為未知，不當成 0 分。"
  });
  assert.deepEqual([full.authority_evidence, full.priority_actions, full.technical_seo.issues, full.content_citeability.gaps_zh], [{ entityGrounded: true }, [], [], []]);
  assert.deepEqual(Object.keys(full), ["score", "positioning", "technical_seo", "limitations_zh", "site_type", "perplexity_observation", "authority_evidence", "query_planning", "geo_questions", "priority_actions", "content_citeability"]);

  // The label bands, an unmeasured index, no runs at all and a missing confidence.
  const labels = (value, score) => { const { readiness_label: trustLabel, site_readiness_label: siteLabel } = scored(parts(trust(value, 4, 4), score)).score; return [trustLabel, siteLabel]; };
  assert.deepEqual([labels(85, 70), labels(84, 69), labels(45, 45), labels(44, 44), labels(null, 0)], [["Strong", "Decent"], ["Decent", "Needs Work"], ["Needs Work", "Needs Work"], ["Critical", "Critical"], ["Unknown", "Critical"]]);
  const empty = scored(parts(trust(null, 0, 0), 10)).score;
  assert.deepEqual([empty.query_run_coverage, empty.evidence_confidence, empty.value], [0, "unknown", null]);
}

// A fresh copy of the audit core whose measurement step is a stand-in, so no site is fetched and no provider is asked.
function auditRunner(measure) {
  const target = require.resolve("../../apps/web/report/real-lite-audit-v2-core.js");
  const cached = require.cache[target];
  const realLoad = Module._load;
  delete require.cache[target];
  Module._load = function load(request, parent, ...rest) {
    return parent?.filename === target && request.endsWith("/geo-measurement.js") ? { measureGeoSite: measure } : realLoad.call(this, request, parent, ...rest);
  };
  try {
    return require(target).runRealLiteAudit;
  } finally {
    Module._load = realLoad;
    require.cache[target] = cached;
  }
}

async function measuredReportCases() {
  const calls = [];
  const plan = {
    status: "ready", provider: "deepseek", model: "deepseek-v4-flash", latencyMs: "1200", attempts: 2, semanticAttempts: 1, source: "deepseek", version: "q1", entity_name: "Example Service",
    positioning: { perceived_category_zh: "在地服務", confidence: "high" },
    candidates: ["a", "b", "c", "d", "e", "f"],
    selectedQueries: [{ text: "Taipei service", intent: "discovery" }, { text: "Taipei service comparison", intent: "comparison" }]
  };
  const search = { ...input.searchContext, authority: { ...input.searchContext.authority, model: "sonar" } };
  const measurement = { pipelineVersion: "pipeline-under-test", homepage: { ...input.homepage, fetchMethod: "browser", renderAttempted: 1, internalLinks: ["a", "b"] }, technical: input.technical, representativePages: [{ url: "https://example.com/about" }], searchEvidence: search, queryPlanning: plan };
  let next = measurement;
  const run = auditRunner(async (...args) => {
    calls.push(args);
    if (next instanceof Error) throw next;
    return next;
  });

  // A measured site with a ready query plan.
  const report = await run("https://example.com/", { customQueries: ["Taipei service"] });
  assert.deepEqual(calls.pop(), ["https://example.com/", { representativePageLimit: 3, customQueries: ["Taipei service"] }]);
  assert.deepEqual(Object.keys(report), ["id", "url", "createdAt", "algorithmVersion", "pipelineVersion", "provider", "model", "interpretationProvider", "interpretationModel",
    "latencyMs", "attempts", "semanticAttempts", "repairedJson", "queryPlanning", "homepage", "technical", "representativePages", "search", "audit"]);
  assert.match(report.id, /^real_lite_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.match(report.createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  const { id: _id, createdAt: _createdAt, audit: measuredAudit, ...top } = report;
  assert.deepEqual(top, {
    url: "https://example.com/", algorithmVersion: "3.0.0", pipelineVersion: "pipeline-under-test", provider: "perplexity", model: "sonar",
    interpretationProvider: "deepseek", interpretationModel: "deepseek-v4-flash", latencyMs: 1200, attempts: 2, semanticAttempts: 1, repairedJson: false, queryPlanning: plan,
    homepage: { metadata: input.homepage.metadata, textLength: input.homepage.text.length, initialTextLength: 2000, renderGain: 0, renderAttempted: true, fetchMethod: "browser", statusCode: 200, crawlQuality: undefined, crawlDiagnostics: undefined, internalLinkCount: 2 },
    technical: input.technical, representativePages: measurement.representativePages, search
  });
  assert.deepEqual(Object.keys(measuredAudit), ["score", "positioning", "technical_seo", "geo_questions", "content_citeability", "priority_actions", "limitations_zh",
    "site_type", "perplexity_observation", "authority_evidence", "query_planning", "ai_validation"]);
  assert.deepEqual(measuredAudit.ai_validation, { status: "planned", provider: "deepseek", model: "deepseek-v4-flash", message_zh: "DeepSeek 已產生 6 題候選問題，通過規則後選出 2 題交由 Perplexity 實測；DeepSeek 不參與計分。" });
  assert.deepEqual(measuredAudit.geo_questions, [{ question_zh: "Taipei service", intent: "discovery", business_value: 4 }, { question_zh: "Taipei service comparison", intent: "comparison", business_value: 3 }]);
  assert.deepEqual(measuredAudit.limitations_zh, [
    "測試題目不含你的店名或品牌名，模擬顧客還不認識你、只描述需求時的情況。",
    "這份報告是某一個時間點、對首頁與公開檔案的一次檢查，不保證搜尋排名，也不保證 AI 之後一定會提到你。",
    "要不要開放 AI 業者拿你的內容做訓練，是你的選擇，這一項不影響分數。",
    "AI 怎麼挑選要講哪一家，業者並沒有完全公開；查不到的部分我們一律標成「不知道」，不會用猜的。"
  ]);
  assert.deepEqual(measuredAudit.positioning, {
    perceived_category_zh: "在地服務", confidence: "high", perceived_audience_zh: [], perceived_use_cases_zh: [], misunderstandings_or_risks_zh: [], missing_signals_zh: [],
    evidence_basis_zh: ["Example Service", "Example Service", "Taipei service"],
    interpretation_notice_zh: "本區是 AI 根據頁面文字進行的語意解讀，不參與技術分數；缺乏公開證據時不得視為搜尋引擎事實。"
  });
  assert.deepEqual([measuredAudit.score.summary_zh === "已完成首頁與公開設定的檢查。", measuredAudit.score.evidence_status, measuredAudit.query_planning.status, measuredAudit.query_planning.candidate_count], [false, "measured", "ready", 6]);

  // Caller options win over the default page limit; the search model falls back twice.
  await run("https://example.com/", { representativePageLimit: 5 });
  assert.deepEqual(calls.pop(), ["https://example.com/", { representativePageLimit: 5 }]);
  next = { ...measurement, searchEvidence: { ...input.searchContext, discovery: [{ enabled: true }, { enabled: true, model: "sonar-pro" }] } };
  assert.equal((await run("https://example.com/")).model, "sonar-pro");
  assert.deepEqual(calls.pop(), ["https://example.com/", { representativePageLimit: 3 }]);
  next = { ...measurement, searchEvidence: input.searchContext };
  assert.equal((await run("https://example.com/")).model, "rules-v3");

  // No usable query plan: nothing was asked, and the report says so.
  next = { ...measurement, searchEvidence: { enabled: false, authority: { enabled: false }, discovery: [] }, queryPlanning: { status: "unavailable", reason: "planner failed", model: "deepseek-v4-flash" } };
  const unplanned = await run("https://example.com/");
  assert.deepEqual([unplanned.provider, unplanned.model, unplanned.interpretationProvider, unplanned.latencyMs, unplanned.attempts, unplanned.semanticAttempts], ["local-rules", "rules-v3", "deepseek", 0, 0, 0]);
  assert.deepEqual(unplanned.audit.ai_validation, { status: "unavailable", provider: "deepseek", model: "deepseek-v4-flash", message_zh: "DeepSeek 產題未通過驗證；為避免用錯產業問題造成偏差，本次停止 Perplexity 實測並將 AI Trust Index 標示為 unknown。" });
  assert.equal(unplanned.audit.limitations_zh[0], "這次無法針對你的產業產生合適的測試問題，所以沒有計算 AI 信任值；這不代表 0 分。");
  assert.deepEqual([unplanned.audit.positioning.confidence, unplanned.audit.geo_questions.length > 0, unplanned.audit.geo_questions.every((item) => typeof item.question_zh === "string"), unplanned.audit.score.value], ["low", true, true, null]);
  next = { ...measurement, searchEvidence: undefined, queryPlanning: undefined };
  const bare = await run("https://example.com/");
  assert.deepEqual([bare.provider, bare.queryPlanning, bare.search, bare.interpretationModel, bare.audit.ai_validation.model, bare.audit.query_planning.status], ["local-rules", undefined, undefined, undefined, undefined, "unavailable"]);

  // A site that could not be read becomes a limited report; any other failure is thrown as it is.
  for (const stage of ["fetch_homepage", "browser_fetch", "browser_challenge", "crawl_quality"]) {
    next = new AppError(`blocked at ${stage}`, { stage, details: { stage } });
    const limited = await run("https://example.com/");
    assert.match(limited.id, /^real_lite_\d+$/);
    assert.deepEqual([limited.provider, limited.model, limited.homepage, limited.audit.score.value, limited.audit.score.label],
      ["local-fallback", "fetch-limited", { metadata: {}, textLength: 0, fetchBlocked: true, fetchError: { message: `blocked at ${stage}`, details: { stage } } }, null, "無法評估"]);
  }
  for (const failure of [new AppError("provider down", { stage: "perplexity_api" }), Object.assign(new Error("not an AppError"), { stage: "fetch_homepage" })]) {
    next = failure;
    await assert.rejects(() => run("https://example.com/"), (error) => error === failure);
  }
}
