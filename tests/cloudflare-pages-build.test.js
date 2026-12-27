const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
execFileSync(process.execPath, ["scripts/cloudflare/build-pages-static.cjs"], { cwd: root, stdio: "inherit" });

const output = (...parts) => path.join(root, "dist", "pages", ...parts);
assert.ok(!fs.existsSync(path.join(root, "services/cloudflare/legacy-developers/_redirects")),
  "LSL-D-009 retired the separate developer Pages deployment");
assert.ok(fs.existsSync(output("404.html")), "Unknown Pages routes must return 404");
assert.equal(fs.readFileSync(output("_worker.js"), "utf8"), fs.readFileSync(path.join(root, "services/cloudflare/pages/worker.mjs"), "utf8"));
assert.deepEqual(JSON.parse(fs.readFileSync(output("_routes.json"), "utf8")).exclude, ["/api/*", "/app-api/*", "/report/*", "/v1/*", "/internal/*"]);
assert.ok(!fs.existsSync(path.join(root, "apps/web/public/_worker.js")), "Pages routing lives in the build output, never in the static asset directory");
for (const file of [
  "home.html",
  "index.html",
  "privacy.html",
  "terms.html"
]) {
  assert.ok(fs.existsSync(output(file)), `Pages artifact must include ${file}`);
}
assert.equal(
  fs.readFileSync(output("index.html"), "utf8"),
  fs.readFileSync(output("home.html"), "utf8"),
  "The Pages root must be a concrete home document, not a shared redirect rule"
);

assert.ok(!fs.existsSync(output("app")), "The retired Dashboard client is no longer part of the Pages artifact");
assert.ok(!fs.existsSync(path.join(root, "scripts/cloudflare/build-dashboard-static.cjs")), "The Dashboard Pages build was removed with the Dashboard");

const redirects = fs.readFileSync(output("_redirects"), "utf8");
assert.match(redirects, /^\/home\s+\/\s+301$/m, "GeoCheck /home must permanently redirect to /");
assert.match(redirects, /^\/home\/\s+\/\s+301$/m, "GeoCheck /home/ must permanently redirect to /");
assert.doesNotMatch(redirects, /^\/(privacy|terms|refund)\s/m, "Pages automatically maps extensionless HTML paths; duplicate redirects loop");

// _redirects configures Cloudflare Pages only since the Platform code moved to ls-labs (LSL-D-009), so a
// cross-origin rule is allowed - but only to the Platform host, which is where the removed pages went.
const rules = redirects.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
for (const rule of rules) {
  const [, destination] = rule.split(/\s+/);
  assert.ok(
    !/^https?:\/\//.test(destination) || destination.startsWith("https://platform.lslabs.tw/"),
    `_redirects may only send people to platform.lslabs.tw: ${rule}`
  );
}
// Pages maps an extensionless path to its .html file, so a rule whose target is
// a .html file degrades into a redirect to the extensionless form — which the
// reverse rule then sends back. The Platform pages no longer exist here, so each removed path
// redirects straight to a real path on platform.lslabs.tw.
// The root is the exception: "/" has no extensionless form to bounce to.
for (const rule of rules.filter((entry) => !entry.startsWith("/ "))) {
  const [, destination] = rule.split(/\s+/);
  assert.doesNotMatch(
    destination, /\.html$/,
    "A rule targeting a .html file becomes a redirect to its extensionless form and can loop"
  );
}
// The Platform pages left this artifact (LSL-D-009). Every removed path must still land on its page at
// platform.lslabs.tw, and none of the files may come back.
const platformRedirects = [
  ["/developers", "/"], ["/developers/", "/"], ["/developers.html", "/"],
  ["/developers/docs", "/docs"], ["/developers/docs/", "/docs"], ["/developers/docs.html", "/docs"], ["/developers-docs", "/docs"],
  ["/developers-console", "/console"], ["/developers-console.html", "/console"],
  ["/developers/console", "/console"], ["/developers/console/", "/console"],
  ...["pricing", "privacy", "refund", "terms", "promotions"].flatMap((page) => [
    [`/platform/${page}`, `/${page}`], [`/platform/${page}/`, `/${page}`], [`/platform/${page}.html`, `/${page}`]
  ]),
  ["/platform-sitemap.xml", "/sitemap.xml"], ["/platform-robots.txt", "/robots.txt"]
];
for (const [from, to] of platformRedirects) {
  const rule = `${from} https://platform.lslabs.tw${to} 308`;
  assert.ok(rules.includes(rule), `_redirects must keep: ${rule}`);
}
for (const removed of [
  "developers.html", "developers-console.html", "developers/docs.html", "developers-docs.html",
  "platform/pricing.html", "platform/privacy.html", "platform/refund.html", "platform/terms.html",
  "platform/promotions.html", "platform-sitemap.xml", "platform-robots.txt"
]) {
  assert.ok(!fs.existsSync(output(removed)), `${removed} moved to ls-labs products/platform and must not be published here`);
}

const sitemap = fs.readFileSync(output("sitemap.xml"), "utf8");
for (const [prefix, language] of [["", "zh-Hant-TW"], ["en/", "en"], ["zh-cn/", "zh-CN"]]) {
  for (const page of ["whitepaper", "privacy", "terms"]) {
    const route = "/" + prefix + page;
    const edition = fs.readFileSync(output(prefix, page + ".html"), "utf8");
    assert.ok(edition.includes(`<html lang="${language}">`), route);
    assert.ok(edition.includes(`rel="canonical" href="https://geocheck.lslabs.tw${route}"`), route);
    for (const [other, locale] of [["", "zh-Hant-TW"], ["en/", "en"], ["zh-cn/", "zh-CN"]]) {
      assert.ok(edition.includes(`hreflang="${locale}" href="https://geocheck.lslabs.tw/${other}${page}"`), route);
      assert.ok(edition.includes(`hreflang="${locale}" href="/${other}${page}"`), route);
    }
    const indexed = page === "whitepaper";
    assert.equal(sitemap.includes(`<loc>https://geocheck.lslabs.tw${route}</loc>`), indexed, route);
    assert.equal(edition.includes('content="noindex,follow"'), !indexed, route);
  }
  assert.ok(sitemap.includes(`<loc>https://geocheck.lslabs.tw/${prefix}</loc>`));
}
// The entry pages are published by the geocheck-public Worker in the ls-labs repository, which added a
// Japanese edition on 2026-12-19. This file is the host's only sitemap, so it lists that edition and each
// of the four entries names all of them. The whitepaper and the legal pages have no Japanese edition.
const entryEditions = [["", "zh-Hant-TW"], ["zh-cn/", "zh-CN"], ["en/", "en"], ["ja/", "ja"]];
const entryAlternates = Object.fromEntries([
  ...entryEditions.map(([prefix, language]) => [language, `https://geocheck.lslabs.tw/${prefix}`]),
  ["x-default", "https://geocheck.lslabs.tw/"]
]);
const sitemapEntries = sitemap.match(/<url>[\s\S]*?<\/url>/g) || [];
for (const [prefix] of entryEditions) {
  const entry = sitemapEntries.find((item) => item.includes(`<loc>https://geocheck.lslabs.tw/${prefix}</loc>`));
  assert.ok(entry, `/${prefix} must be listed in the sitemap`);
  const listed = [...entry.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\/>/g)];
  assert.deepEqual(Object.fromEntries(listed.map(([, language, href]) => [language, href])), entryAlternates, `/${prefix}`);
  assert.equal(listed.length, Object.keys(entryAlternates).length, `/${prefix} must name each edition once`);
}
assert.doesNotMatch(sitemap, /geocheck\.lslabs\.tw\/ja\/[^<"]/, "Only the entry page has a Japanese edition");
for (const route of ["privacy", "terms"]) {
  assert.ok(!sitemap.includes(`https://geocheck.lslabs.tw/${route}`), `${route} must stay out of the sitemap`);
  const html = fs.readFileSync(output(`${route}.html`), "utf8");
  assert.match(html, /<meta name="robots" content="noindex,follow">/, `${route} must be noindex,follow`);
  assert.match(html, new RegExp(`<link rel="canonical" href="https://geocheck\\.lslabs\\.tw/${route}">`));
}
for (const route of ["whitepaper"]) {
  const html = fs.readFileSync(output(`${route}.html`), "utf8");
  assert.match(html, new RegExp(`<link rel="canonical" href="https://geocheck\\.lslabs\\.tw/${route}">`));
}
const whitepaperCss = fs.readFileSync(output("assets", "whitepaper.css"), "utf8");
const mastheadFont = whitepaperCss.match(/src:\s*url\("([^"]+\.woff2)"\)/)?.[1];
assert.ok(mastheadFont, "The whitepaper must declare its masthead font");
for (const prefix of ["", "en/", "zh-cn/"]) {
  const html = fs.readFileSync(output(prefix + "whitepaper.html"), "utf8");
  assert.ok(html.includes(`<link rel="preload" href="${mastheadFont}" as="font" type="font/woff2" crossorigin>`),
    `${prefix}whitepaper must preload only its existing masthead font before CSS discovers it`);
  const masthead = html.match(/<header class="masthead">[\s\S]*?<\/header>/)?.[0] || "";
  assert.ok(masthead.includes('class="brand" href="/' + prefix + '"><img src="https://geocheck.lslabs.tw/entry/favicon.svg?v=geocheck-1" alt="" width="40" height="40">GeoCheck</a>'), prefix + "whitepaper brand");
  assert.doesNotMatch(masthead, /logo-full\.svg/);
}
const whitepaper = fs.readFileSync(output("whitepaper.html"), "utf8");
assert.ok(!whitepaper.includes("dashboard-banner.webp"), "The public whitepaper must show the scoring method on its cover");
assert.ok(whitepaper.includes('href="/assets/whitepaper.css?v=geocheck-1"') && fs.existsSync(output("assets", "whitepaper.css")),
  "The whitepaper reading layout must ship with the public page");
const weightFigure = whitepaper.match(/<figure\b[^>]*>[\s\S]*?<\/figure>/)?.[0] || "";
const weightLabels = weightFigure.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
for (const [label, points] of [["提及", 35], ["引用來源", 25], ["資訊正確性", 20], ["行動資訊", 20]]) {
  assert.ok(weightLabels.includes(`${label} ${points} 分`),
    `The cover must give the text equivalent of the ${label} weight`);
}
assert.ok(weightFigure.includes('href="#mcac-score"'), "Readers must be able to go directly from the weights to the calculation");
assert.match(
  fs.readFileSync(output("home.html"), "utf8"),
  /<!--email_off--><a href="mailto:me@lslabs\.tw">聯絡我們<\/a><!--\/email_off-->/,
  "Cloudflare must not rewrite the public contact link into an email-protection crawl URL"
);

// The Console same-origin and hyphenated-path checks moved to ls-labs tests/platform/public-surface.test.js.

console.log("Cloudflare Pages artifact tests passed");
