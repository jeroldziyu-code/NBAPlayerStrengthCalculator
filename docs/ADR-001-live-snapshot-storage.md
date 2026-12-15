# ADR-001: Live NBA Snapshot Storage & Git History Growth Control

- **Status:** Accepted (Phase 3 Split-Chunk Optimization Active; External Object Storage Ready to Enable)
- **Date:** 2026-12-15
- **Context:** NBA Player Strength Calculator (`PSI v1.4`) — Automated 2-Hourly Live Sync Pipeline

## 1. Context & Problem Statement

`.github/workflows/sync-nba-live.yml` checks official NBA season stats every 2 hours during the NBA season (`cron: '0 */2 * * *'`), rebuilds the 5,479-player dataset when new games finalize, and publishes updated snapshots to Netlify (`https://nba-psi-calculator.netlify.app/`).

Prior to Phase 3, each sync committed a monolithic `app/data/psi_database.json` (~5.1 MB) directly to `main`, plus raw Parquets and split chunks (~10 MB total per commit). Over an 82-game season (~170 game nights), storing monolithic JSON diffs inside Git causes `.git` object store bloat and slows clones.

## 2. Options Evaluated

| Option | Initial Wire Load | Git Growth / Sync | Operational Complexity | Cost |
| :--- | :---: | :---: | :--- | :--- |
| **A. Tracked Split Chunks Only (Active Default)** | **383 KB gz** (`leaderboard`) | ~4.86 MB (52% reduction after dropping monolith) | Zero secrets, zero build step, works on GitHub Pages + Netlify | \$0 |
| **B. Cloudflare R2 Public Bucket + CDN** | **383 KB gz** | **0 bytes** (code-only Git repo) | Requires `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, custom bucket CORS | \$0 (free tier: 10 GB storage, unlimited egress) |
| **C. Netlify Blobs + Durable Edge Cache Function** | **383 KB gz** | **0 bytes** (code-only Git repo) | Requires `NETLIFY_AUTH_TOKEN`, `NETLIFY_SITE_ID`, `package.json` (`@netlify/blobs`) | \$0 (Netlify Free/Pro Blobs quota) |

## 3. Decision

1. **Immediate Production Baseline (Active Now):** Drop `app/data/psi_database.json` from Git tracking (completed in `787bbbd`), emit only content-hashed split chunks (`leaderboard.<hash>.json`, `seasons_modern.<hash>.json`, `seasons_classic.<hash>.json`) + `manifest.json` + `live_status.json`, and log chunk sizes and unresolved-name audits to `$GITHUB_STEP_SUMMARY` on every CI run.
2. **Zero-Friction Upgrade Path to External Object Storage (Option B / C):** Keep the frontend data loader (`app/workers/computeClient.js`) decoupled via `manifest.json` relative paths (`chunks/<name>.<hash>.json`), and provide a ready-to-enable Netlify Blobs Durable CDN proxy template in [`docs/adr/data-proxy.netlify-function.mjs.example`](./adr/data-proxy.netlify-function.mjs.example).

## 4. How to Activate Zero-Git-Growth Cloud Storage (3 Steps)

When you want to move live snapshots completely out of Git history (e.g., before the 2027–28 season):

1. **Option B (Cloudflare R2 — Recommended for China + Global Speed):**
   - Create a public R2 bucket `nba-psi-data` and add `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` to GitHub Actions Secrets.
   - Add an `aws s3 sync app/data/ s3://nba-psi-data/ --cache-control ...` step to `.github/workflows/sync-nba-live.yml` and remove `app/data/chunks/` from `git add`.
   - Point `DATA_BASE_URL` in `app/workers/computeClient.js` (or a Netlify `_redirects` proxy rule `/data/* https://<r2-domain>/:splat 200`) to the R2 custom domain.
2. **Option C (Netlify Blobs + Durable CDN Cache):**
   - Copy [`docs/adr/data-proxy.netlify-function.mjs.example`](./adr/data-proxy.netlify-function.mjs.example) to `netlify/functions/data-proxy.mjs` and add `@netlify/blobs` to `package.json`.
   - Upload `manifest.json`, `live_status.json`, `rank_history.json`, and `chunks/*.json` to the `psi-live-data` Netlify Blob store from GitHub Actions using `NETLIFY_AUTH_TOKEN` + `NETLIFY_SITE_ID`.
   - Route `/data/*` to `/.netlify/functions/data-proxy` via `netlify.toml` (immutable 1-year `Netlify-CDN-Cache-Control: public, durable, max-age=31536000, immutable` for `/data/chunks/*`, `max-age=60, stale-while-revalidate=300` for `manifest.json`).
