#!/usr/bin/env node
"use strict";

// Runs every test file under Node's built-in coverage and fails when coverage
// drops below the recorded floor. Raise the floor when coverage improves;
// never lower it to make a change pass.
//
// Node only reports files that some test loaded, so a module no test imports
// does not pull the numbers down. Treat the figures as a floor for tested
// code, not as proof that every file is tested.

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..");

// Measured on 2026-12-06 (lines / branches / functions):
//   CI, Node 22 on Linux:     78.0 / 72.0 / 83.9
//   local, Node 24 on Windows: 74.3 / 73.5 / 84.6
// The two runtimes count differently, so the floor sits about two points
// below the lower figure of each pair and holds in both.
const FLOOR = { lines: 72, branches: 70, functions: 82 };

const EXCLUDE = [
  "tests/**",
  "node_modules/**",
  "research/**",
  ".agents/**",
  // Paused Dashboard (D-051): not maintained, so it neither helps nor hurts the floor.
  "apps/web/app/**",
  "**/*dashboard*",
  "**/*dashboard*/**",
  "services/api/google-oauth-http.js",
  "services/api/google-search-console-client.js",
  "services/api/payments/newebpay-periodic.js",
  "services/api/application/internal-measurement-client.js"
];

/**
 * @param {string} dir
 * @returns {string[]}
 */
function findTestFiles(dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...findTestFiles(full));
    else if (/\.test\.(js|mjs|cjs)$/.test(entry.name)) found.push(path.relative(ROOT, full).replace(/\\/g, "/"));
  }
  return found.sort();
}

function main() {
  const files = findTestFiles(path.join(ROOT, "tests"));
  const args = [
    "--test",
    "--test-concurrency=1",
    "--experimental-test-coverage",
    ...EXCLUDE.map((pattern) => `--test-coverage-exclude=${pattern}`),
    `--test-coverage-lines=${FLOOR.lines}`,
    `--test-coverage-branches=${FLOOR.branches}`,
    `--test-coverage-functions=${FLOOR.functions}`,
    ...files
  ];
  const result = spawnSync(process.execPath, args, { cwd: ROOT, stdio: "inherit" });
  if (result.error) throw result.error;
  return result.status === null ? 1 : result.status;
}

module.exports = { FLOOR, EXCLUDE, findTestFiles };

if (require.main === module) process.exitCode = main();
