// The unscored site checklist of the MCAC report: rows built from the site checks and their
// issues, grouped by who can fix them.

const { CHECK_META, ISSUE_TO_CHECK_ID, esc } = require("./mcac-report-shared.js");

// A row per check, failed where a deterministic issue overrides it, then the issues no check covers.
function rowsFromChecks(checks, issueById, extraIssues) {
  const rows = checks.map((check) => {
    const meta = CHECK_META[check.id] || { label: check.id, group: "網站條件", role: "developer" };
    const override = issueById.get(check.id);
    const status = override ? "fail" : check.status;
    const detail = override ? (override.detail_zh || override.detail || check.evidence) : (check.evidence || check.reason_zh || "");
    const impact = override?.impact_zh || (status !== "pass" ? check.reason_zh : "");
    return { id: check.id, label: meta.label, group: meta.group, role: meta.role, detail, impact, status };
  });
  for (const item of extraIssues) {
    rows.push({
      label: item.check || "網站讀取設定",
      group: "網站條件",
      role: "developer",
      detail: item.detail_zh || item.detail || "",
      impact: item.impact_zh || "",
      status: "fail"
    });
  }
  return rows;
}

// Reports stored without per-check results: rows from the issues and the citeability notes.
function rowsFromIssues(checksData, issues, limited) {
  const rows = issues.map((item) => ({
    label: item.check || "網站讀取設定",
    group: "網站條件",
    role: "developer",
    detail: item.detail_zh || item.detail || "",
    impact: item.impact_zh || "",
    status: "fail"
  }));
  for (const text of checksData?.citeability?.strengths_zh || []) {
    rows.push({ label: "內容可引用性", group: "可引用性", role: "owner", detail: text, impact: "", status: "pass" });
  }
  for (const text of checksData?.citeability?.gaps_zh || []) {
    rows.push({ label: "可以補強的內容", group: "可引用性", role: "owner", detail: text, impact: "", status: "partial" });
  }
  if (!rows.length && !limited) {
    rows.push({ label: "網站讀取權限與結構", group: "基本條件", role: "developer", detail: "沒有發現阻擋讀取的網站設定。", impact: "", status: "pass" });
  }
  return rows;
}

function buildSiteChecklist(checksData, limited) {
  const checks = Array.isArray(checksData?.checks) ? checksData.checks : [];
  const issues = Array.isArray(checksData?.issues) ? checksData.issues : [];
  const issueById = new Map();
  const extraIssues = [];
  for (const item of issues) {
    const mappedId = ISSUE_TO_CHECK_ID[item.check];
    if (mappedId && !issueById.has(mappedId)) issueById.set(mappedId, item);
    else extraIssues.push(item);
  }

  if (checks.length) return rowsFromChecks(checks, issueById, extraIssues);
  return rowsFromIssues(checksData, issues, limited);
}

function renderCheckTableRows(rows) {
  return rows.map((row) => {
    const passed = row.status === "pass";
    const badgeText = passed ? "✓ 通過" : (row.status === "unknown" ? "— 未知" : row.status === "partial" ? "— 待補強" : "— 未通過");
    return `<tr>
      <th scope="row"><span class="chk-group">${esc(row.group)}</span><span class="chk-name">${esc(row.label)}</span></th>
      <td>${esc(row.detail)}${row.impact && !passed ? `<span class="chk-impact">${esc(row.impact)}</span>` : ""}</td>
      <td class="chk-status"><span class="chk-pill ${passed ? "pass" : "grey"}">${badgeText}</span></td>
    </tr>`;
  }).join("\n");
}

function checklistTableHtml(rows) {
  if (!rows.length) {
    return `<div class="card"><p style="margin:0;color:var(--ls-ink-muted)">這次讀不到網站，未取得網站條件檢核結果。</p></div>`;
  }
  const roleGroups = [
    {
      key: "owner",
      title: "店家與行銷人員可自行補齊（網站文案與基本資訊）",
      desc: "通常可直接透過網站後台修改標題、文字介紹、圖片說明與常見問答",
      items: rows.filter((r) => r.role === "owner")
    },
    {
      key: "developer",
      title: "請網站工程師或架站平台協助（技術設定與結構資料）",
      desc: "涉及主機連線、robots.txt、網站地圖、渲染方式與結構化標記",
      items: rows.filter((r) => r.role !== "owner")
    }
  ].filter((g) => g.items.length > 0);

  return roleGroups.map((group) => {
    const pending = group.items.filter((r) => r.status !== "pass");
    const passed = group.items.filter((r) => r.status === "pass");
    return `<div class="card checks-role-card">
      <div class="checks-role-head">
        <div>
          <h3>${esc(group.title)}</h3>
          <p>${esc(group.desc)}</p>
        </div>
        <span class="checks-role-count">已通過 ${esc(passed.length)} / ${esc(group.items.length)} 項</span>
      </div>
      ${pending.length
        ? `<table class="checks-table">
            <thead><tr><th scope="col" style="width:32%">檢查項目</th><th scope="col">檢查結果說明</th><th scope="col" class="chk-status">狀態</th></tr></thead>
            <tbody>${renderCheckTableRows(pending)}</tbody>
          </table>`
        : `<p class="checks-all-pass">本類共 ${esc(passed.length)} 項檢查已全數通過。</p>`}
      ${passed.length
        ? `<details class="checks-pass-group">
            <summary>查看已通過項目（${esc(passed.length)} 項 ✓ 通過）</summary>
            <table class="checks-table">
              <thead><tr><th scope="col" style="width:32%">檢查項目</th><th scope="col">檢查結果說明</th><th scope="col" class="chk-status">狀態</th></tr></thead>
              <tbody>${renderCheckTableRows(passed)}</tbody>
            </table>
          </details>`
        : ""}
    </div>`;
  }).join("\n");
}

module.exports = { buildSiteChecklist, checklistTableHtml };
