# Public URL routing

The 2026-09-19 user request authorizes retiring duplicate public hosts and unusable published URLs, following D-051's product separation. It does not authorize changing API admission, credentials, billing or stored reports.

`build:pages` copies `worker.mjs` into `dist/pages/_worker.js`. The Platform Worker owns a separate asset directory under `products/platform/` in the ls-labs repository (LSL-D-009).

- Public GET/HEAD requests on `geocheck.lisheng.cv` redirect to `geocheck.lslabs.tw`, preserving path/query.
- Historical Wave 0 URLs redirect temporarily to the published blog collection; they do not represent a published study.
- Developer and Dashboard entry points redirect to their dedicated origins.
- API, auth, report and non-GET/HEAD requests keep their existing routing. `_routes.json` excludes the existing Worker path prefixes.
- Root `404.html` prevents nonexistent static URLs from returning the homepage with HTTP 200.

Run `npm run test:pages` before deployment. Deploy `dist/pages` to `geocheck-web` on branch `main` and verify the custom domains. The Classic host's developer links redirect to `platform.lslabs.tw` through this Pages project.
