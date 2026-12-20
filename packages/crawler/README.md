# Crawler adapters

現有 Node HTTP、Playwright、Scrapling／Python、Translate fallback、technical signals、citation resolution 與 URL safety 位於此處。它們有網路、瀏覽器或系統依賴，不屬純 geo-core，也不應進入 SDK。

Python helper 在 `scripts/scrapling-fetch.py`。npm 的 `postinstall` 會將 Scrapling 虛擬環境裝在 `node_modules/.cache/geocheck/scrapling/`，讓第三方依賴跟著 npm 安裝週期管理。執行 `npm ci --ignore-scripts` 會清掉舊的 node_modules 且跳過安裝。如需本機抓取，從 repo 根目錄執行 `node scripts/runtime/install-scrapling-runtime.js` 重建。

抓取時依序使用 `SCRAPLING_PYTHON_BIN`、npm 安裝的環境、舊的 `.scrapling-runtime/`、系統 Python。確認新環境可載入所需套件再清理舊環境。安裝工具不會自動刪除舊環境。
