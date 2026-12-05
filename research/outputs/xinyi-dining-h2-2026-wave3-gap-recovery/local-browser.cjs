// This process uses the installed Chromium-based Edge for GeoCheck's public-page renderer.
const { chromium } = require('playwright');
const launch = chromium.launch.bind(chromium);
chromium.launch = options => launch({ ...options, channel: 'msedge' });
