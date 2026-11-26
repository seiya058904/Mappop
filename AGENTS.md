# AGENTS.md

## Project and verification
Mappop combines the Vue editor in `web/` and `simple-mind-map/` with a Cloudflare Worker in `worker/`, static assets, and D1 migrations. Preserve map import/export, themes, and editor compatibility; protect credentials and user maps.

Use the Node and locked dependencies in `package.json`. Run relevant `npm test`, `npm run build`, and `npm run test:e2e` for substantive changes (browser/API checks use isolated fixtures and local D1). Follow existing CI and report untested paths; docs-only changes need proportionate checks.

Do not tag versions or publish GitHub Releases for this project; releases end at the verified deployment.

Remote D1 migrations, deployment, publishing, pushing, merging, and dependency changes require explicit authorization. Never commit `.dev.vars`, credentials, local databases, build output, or test profiles; stage only task-owned files.
