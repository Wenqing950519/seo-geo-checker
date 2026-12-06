"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const { parseTscOutput, countByFileAndCode, compare, total } = require("../scripts/quality/typecheck-ratchet.cjs");

const SAMPLE = [
  "packages/a.js(3,5): error TS2339: Property 'x' does not exist on type '{}'.",
  "  Property 'x' does not exist on type 'string'.",
  "packages\\a.js(9,1): error TS2339: Property 'y' does not exist on type '{}'.",
  "services/b.js(1,1): error TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.",
  ""
].join("\r\n");

test("parses tsc diagnostics and ignores continuation lines", () => {
  const parsed = parseTscOutput(SAMPLE);
  assert.equal(parsed.errors.length, 3);
  assert.deepEqual(parsed.global, []);
  assert.deepEqual(parsed.errors[1], {
    file: "packages/a.js",
    line: 9,
    code: "TS2339",
    message: "Property 'y' does not exist on type '{}'."
  });
});

test("reports configuration errors that have no file", () => {
  const parsed = parseTscOutput("error TS5023: Unknown compiler option 'nope'.\n");
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.global.length, 1);
});

test("counts per file and code regardless of line numbers", () => {
  const counts = countByFileAndCode(parseTscOutput(SAMPLE).errors);
  assert.deepEqual(counts, {
    "packages/a.js": { TS2339: 2 },
    "services/b.js": { TS2345: 1 }
  });
  assert.equal(total(counts), 3);
});

test("a new error in a known file, a new code and a new file all count as added", () => {
  const baseline = { "packages/a.js": { TS2339: 2 } };
  const current = {
    "packages/a.js": { TS2339: 3, TS2322: 1 },
    "packages/c.js": { TS2339: 1 }
  };
  const { added, removed } = compare(baseline, current);
  assert.deepEqual(added.map((entry) => `${entry.file} ${entry.code}`), [
    "packages/a.js TS2322",
    "packages/a.js TS2339",
    "packages/c.js TS2339"
  ]);
  assert.deepEqual(removed, []);
});

test("fixed errors are reported so the baseline gets tightened", () => {
  const baseline = { "packages/a.js": { TS2339: 2 }, "services/b.js": { TS2345: 1 } };
  const current = { "packages/a.js": { TS2339: 1 } };
  const { added, removed } = compare(baseline, current);
  assert.deepEqual(added, []);
  assert.deepEqual(removed.map((entry) => `${entry.file} ${entry.code} ${entry.baseline}->${entry.current}`), [
    "packages/a.js TS2339 2->1",
    "services/b.js TS2345 1->0"
  ]);
});

test("the committed baseline total matches its entries", () => {
  const baseline = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "scripts", "quality", "typecheck-baseline.json"), "utf8"));
  assert.equal(baseline.total, total(baseline.errors));
});
