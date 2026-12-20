const path = require("node:path");

// npm postinstall rebuilds this dependency alongside the local Playwright runtime.
const runtimeRoot = path.resolve(__dirname, "../../node_modules/.cache/geocheck/scrapling");
const executable = process.platform === "win32" ? "Scripts/python.exe" : "bin/python";
const runtimePython = path.join(runtimeRoot, executable);
const legacyPython = path.resolve(__dirname, "../../.scrapling-runtime", executable);

module.exports = { runtimeRoot, runtimePython, legacyPython };
