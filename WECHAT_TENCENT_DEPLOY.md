# Deploying to Tencent EdgeOne Pages + Real-Time Auto-Sync for WeChat Moments

This project is pre-configured for **zero-maintenance automated NBA syncing** and **fast mobile WeChat opening**:
- **Blocked Google Fonts removed:** Uses crisp native iOS / Android / HarmonyOS / Windows fonts (`<1s` open inside WeChat).
- **WeChat auto-Chinese:** Automatically opens in **Chinese (`中文`)** for Chinese WeChat users (with 1-tap `EN | 中文` toggle and `?lang=en` / `?lang=zh` URL override).
- **Automated 2-hour live sync:** `.github/workflows/sync-nba-live.yml` runs on GitHub's cloud runners every 2 hours, fetches finalized NBA games, rebuilds `app/data/psi_database.json`, and pushes to `main`.
- **Anti-stale WeChat cache headers:** `edgeone.json` sets `no-cache` on `/data/*.json` so WeChat friends always see the freshest NBA scores.

---

## Step 1: Push Project to GitHub (`jeroldziyu-code`)

1. Create a new repository on GitHub (e.g., `nba-psi-calculator`, Public or Private).
2. Install **Git** (https://git-scm.com/downloads) or **GitHub Desktop** (https://desktop.github.com — easiest visual UI on Windows).
3. Push `D:\Work\GWork\S011_NBAPlayerStrengthCalculator` to the `main` branch of your new GitHub repo.
   - `.gitignore` automatically skips `.venv/` and heavy local wheels, keeping the repository compact (~30 MB).
4. On GitHub, open the **Actions** tab → click **Auto-Sync Live NBA Rankings** → click **Enable workflow** (if prompted) and optionally click **Run workflow** once to confirm the cloud sync succeeds.

---

## Step 2: Connect GitHub Repo to Tencent EdgeOne Pages (Free)

1. Go to **Tencent EdgeOne Pages**:
   - International / Hong Kong edge (no ICP needed for quick start): https://pages.edgeone.ai
   - Or Tencent Cloud Console (Mainland China acceleration with ICP-filed domain): https://console.cloud.tencent.com/edgeone/pages
2. Sign in with WeChat / Tencent Cloud or GitHub, click **Create Project → Connect Git Provider (GitHub)**, and select `jeroldziyu-code/nba-psi-calculator`.
3. Use these exact build settings:
   - **Framework Preset:** `None / Static HTML`
   - **Root Directory:** `.` *(or set directly to `app`)*
   - **Build Command:** *(leave empty)*
   - **Output Directory:** `app` *(if Root Directory is `.`)*
4. Click **Deploy**. Within ~20 seconds, Tencent EdgeOne Pages gives you a live HTTPS URL—and from now on, **every time GitHub Actions commits new NBA game results, Tencent EdgeOne automatically redeploys your site!**

---

## Step 3: Sharing Cleanly on WeChat Moments

1. **Custom Domain (Strongly Recommended for WeChat):**
   - Free default subdomains can occasionally trigger a WeChat "Continue to visit" notice. Binding an inexpensive personal domain (e.g., via Tencent DNSPod / EdgeOne Pages → **Custom Domains**) gives a clean branded URL and faster Mainland China routing.
   - For **zero WeChat interstitial prompts** in Mainland China, use an ICP-filed domain on Tencent Cloud EdgeOne / CloudBase.
2. **Post Format That Friends Actually Open:**
   - Capture **3–4 crisp screenshots** (Top-3 Leaderboard, MJ vs. LeBron Verdict, `'16 Curry + '00 Shaq` 8-Man Court, 16-Dynasty Playoff Bracket).
   - Generate a **QR Code Poster** pointing to your live Tencent EdgeOne URL and include it as the final image in your Moments post—friends simply **long-press the image → Scan QR Code** to jump straight into the app!
