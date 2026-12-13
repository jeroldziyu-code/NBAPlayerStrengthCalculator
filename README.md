# NBA Player Strength Calculator (`PSI v1.4`) & Simulation Lab

![Scope](https://img.shields.io/badge/Scope-1947--2027%20(5%2C481%20Players)-1D428A?style=flat-square)
![Model](https://img.shields.io/badge/Engine-PSI%20v1.4%20(60%2F40%20Orthogonal)-C8102E?style=flat-square)
![Stack](https://img.shields.io/badge/Frontend-Zero--Dependency%20ES%20Modules-0C1220?style=flat-square)
![Languages](https://img.shields.io/badge/UI-English%20%2F%20%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-0F8A5F?style=flat-square)

An interactive, full-career **All-Time & Live NBA/ABA Player Strength Calculator** and **8-Man Experimental Simulation Lab** covering all **5,481 NBA, ABA, and BAA players (1947–2027)**.

Designed around two tightly focused goals:
1. **Fair, Transparent All-Time Rankings:** Evaluate every player's *entire* professional career (peaks, playoffs, longevity, twilight seasons, and every official NBA.com honor) with zero cherry-picking and zero hidden weights.
2. **Experimental Basketball Scenarios (*"What if Player A teamed up with Player B?"*):** Test cross-era 8-man rotations (`5 Starters + 3 Substitutes`), exact single-season versions (`2000 Shaq + 2016 Curry`), full **82-game regular seasons (`1955–2027`)**, and **16-team Best-of-7 playoff brackets**—then feed simulated rings right back into the ranking engine.

---

## Key Features

### 1. All-Time & Live Leaderboard (`1947–2027`)
* **Full Historical & Live Scope:** Toggle seamlessly between **All-Time (1947–2027)** and **Post-Merger (1976+)**, with live provisional **2026–27** NBA stats synced automatically from official NBA feeds.
* **Historical Time-Travel (`1955–2027`):** Rewind the entire leaderboard to any year in NBA history (*"Who was the GOAT in 1998 or 2010?"*) with zero future leakage.
* **Swiss Editorial NBA Tri-Color UI:** Top-3 Editorial Podium, zero-overflow Compact / All-Columns toggle, Pillar Quick-Rank tabs (*Prime-7, Longevity, Bayesian Consistency, Playoff Risers, Honors*), **Floating 2-Slot Compare Dock**, and a **Global Command Palette (`/` or `Ctrl+K`)** supporting English, Chinese, and team-code search.

### 2. Tabbed Slide-Over Player Dossier
* **Overview & Radar:** 5-dimension orthogonal skill radar (*Peak-5 vs. Full Career*) and complete season-by-season strength trajectory bar chart (including missed playoffs, ABA years, and late-career dips).
* **Honors Ledger:** Context-weighted championship chips (**Solo Carry · Star Duo · Big Three · Ensemble**) plus a complete **6-Tier Official NBA.com & ABA Honors Ledger** (FMVP, Rings, Dynasty Repeats/3-Peats, MVP/DPOY & voting shares, All-NBA/All-Defense, All-Star, statistical titles, Player of the Month/Week, and intangible/meta awards).
* **Season Log & Quick Navigation:** Full per-season breakdown (`PPG/RPG/APG`, `rTS%`, `RS Z`, `PO Z`, `Season A`) with `← / →` keyboard rank flipping.

### 3. Head-to-Head Comparator & Franchise/Draft Explorer
* **Automated Formula Verdict:** Explains *exactly* why Player A beats Player B with an additive point-by-point waterfall breakdown, overlaid 5-skill radar, and career strength arc comparison.
* **Franchises, Drafts & Decades:** All **30 NBA franchises' Mt. Rushmore & All-Time 8-Man Rosters** (evaluated strictly on uniform tenure), **Greatest NBA Draft Classes (`1947–2026`)**, and **All-Decade Teams**—each exportable into the Simulation Lab in one click.

### 4. 3-Mode Experimental Simulation Lab (`8-Man Rotations`)
* **Mode 1 — `8v8 Matchup & Duo Lab`:**
  * Build **5 Starters (`PG/SG/SF/PF/C`) + 3 Substitutes (`6TH/7TH/8TH`)** using **`Prime-7`**, **`Career`**, or **any exact single season (`1947–2027`)** for every player.
  * Models **"Only One Basketball" usage overlap**, **off-ball gravity × interior dominance**, **playmaking hubs**, **defensive anchors**, and **bench rotation depth** across three **Era Rulesets** (*Era-Neutral Standard*, *1990s Physical Hand-Check*, *2020s Pace & Space*).
  * Includes a **Duo Partner Synergy Scanner** (*Top 6 Dream Co-Stars* & *5 Most Redundant Fits*), spatial **8-Man Court + Sideline Bench SVG**, Best-of-7 series simulation, and 1,000-series Monte Carlo odds.
* **Mode 2 — `Playoff Bracket`:**
  * Interactive **8-team / 16-team Best-of-7 knockout bracket** (*Sim Next Round*, *Sim Full Playoffs*, *100-Season Title Odds*, **Finals MVP**).
  * **1-Click What-If Loopback:** Commit any simulated championship (auto-classified by supporting-cast strength) and Finals MVP straight into the **What-If Sandbox** to measure its All-Time PSI rank impact.
* **Mode 3 — `Year-by-Year 82-Game Season`:**
  * Reconstructs **authentic 8-man NBA rosters for any year (`1955–2027`)**—plus cross-era **16 Greatest Dynasties**, **16 All-Time Franchises**, and **8 All-Decade Cup** presets.
  * Click any team to edit its 8-man roster (or inject your custom Matchup Lab squad), simulate a full **82-game schedule** with optional historical durability, view **Conference Standings** and **Simulated Season Awards (MVP · DPOY · 6MOY · Scoring Champ)**, and launch auto-seeded Playoffs.

### 5. Segmented Weight Lab & What-If Sandbox
* Customize every pillar, skill dimension, career curve, era multiplier, and honor weight live across **4 clean tabs**, track favorite legends in the **Pinned Watchlist Tracker**, save/export/share custom formula URLs, and run a **300-trial Monte Carlo rank-interval stability audit (`±20%` weight jitter)**.
* Clone any historical player (or build a hypothetical star from scratch) in the **What-If Sandbox** to edit individual seasons and trophy counts live.

---

## Scoring Methodology (`PSI v1.4`)

$$\text{PSI} = 0.60 \times \text{Ability Index} + 0.40 \times \text{Honors Index}$$

* **Orthogonal 5-Dimension On-Court Ability (Zero Defense Double-Counting):** Unit-variance standardized (`μ = 0, σ = 1` per season) across **Scoring & Creation (`28%`)**, **Defense (`26%`)**, **Offensive Impact (`21%`)**, **Playmaking (`14%`)**, and **Rebounding (`11%`)**, with asymmetric weakness penalties (`1.15×`).
* **Playoff Priority & Pre-1977 Integrity:** Modern seasons blend **42% Regular Season / 58% Playoffs** with Bayesian RS-prior shrinkage for small playoff samples; pre-1977 seasons use conservative RS-estimated playoff ratings (`65% RS / 35% Est. PO`) with zero honors leakage.
* **Career Curve (No Age Cliffs):** Combines a **7-Year Exponential Prime Kernel (`42%`, decay `0.72`)**, **Career Cumulative Longevity (`38%`, decay `0.92`)**, and **Smooth Bayesian Consistency (`20%`, prior `+6.0` seasons)**.
* **Context-Weighted & Availability-Normalized Honors:** Championships scale by **Playoff Win-Share contribution × Teammate Support Archetype** (*Solo Carry* vs. *Star Duo* vs. *Big Three* vs. *Ensemble*) plus dynasty repeat/3-peat bonuses, normalized per season against the objective historical award pool and 6-phase era competition multipliers.
* **Top-5 Robust Scaling:** Compresses single-pillar statistical outliers smoothly in the `90–100` band (toggleable with Classic Linear Max in the Weight Lab).

See [FORMULA_SPEC.md](./FORMULA_SPEC.md) for the complete mathematical specification.

---

## Project Structure

```text
├── app/                         # Standalone zero-dependency web app (static-host & PWA ready)
│   ├── index.html               # Mobile/WeChat-optimized shell + PWA manifest links
│   ├── styles.css               # Official NBA Logo tri-color editorial design system
│   ├── app.js                   # Main UI controller, Command Palette, Compare Dock & Dossier
│   ├── engine.js                # Client-side PSI v1.4 engine, Monte Carlo & H2H verdicts
│   ├── sim5v5.js                # 8-man chemistry, per-season resolver, 82-game & playoff engine
│   ├── views_sim.js             # 3-mode Simulation Lab renderers
│   ├── views_extra.js           # Franchises, Drafts, All-Decade & Movers renderers
│   ├── charts.js                # Crisp SVG Radar, Career Trajectory & 8-Man Court/Bench charts
│   ├── i18n.js                  # Full EN / 中文 localization + auto-Chinese detection
│   └── data/                    # Generated psi_database.json, live_status.json & rank_history.json
├── scripts/
│   ├── live_nba_sync.py         # Automated 2026–27 official NBA stats sync (DuckDB)
│   ├── build_psi_database.py    # Full 1947–2027 PSI v1.4 dataset builder
│   └── official_honors_registry.py
├── .github/workflows/
│   └── sync-nba-live.yml        # Automated 2-hour GitHub Actions live NBA sync
├── edgeone.json                 # Tencent EdgeOne Pages cache headers for fresh live data
├── launch_calculator.py         # Local web server + background auto-sync daemon
└── WECHAT_TENCENT_DEPLOY.md     # Step-by-step GitHub + Tencent EdgeOne + WeChat guide
```

---

## Quick Start (Local)

```bash
pip install -r requirements.txt
python launch_calculator.py
```

Then open **http://127.0.0.1:8791/** in your browser (or double-click `start_calculator.bat` on Windows).

### Manual Live NBA Refresh
```bash
python scripts/live_nba_sync.py --force
```

---

## Cloud Deployment & Automatic Real-Time Updates

This repository is pre-configured for **GitHub Actions + Tencent EdgeOne Pages** (with mobile WeChat optimizations and zero blocked external font dependencies):
1. Push this repository to GitHub and enable **Actions → Auto-Sync Live NBA Rankings** (runs automatically every 2 hours).
2. Connect the repository to **Tencent EdgeOne Pages** with **Output Directory = `app`** and no build command.
3. Follow [WECHAT_TENCENT_DEPLOY.md](./WECHAT_TENCENT_DEPLOY.md) for custom domain setup and WeChat Moments QR-code sharing tips.

---

## License & Attribution

Built as an experimental NBA analytics and visual communication design project by **Zhang Ziyu (`jeroldziyu-code`)**. Historical & live NBA/ABA statistics are compiled from public NBA.com, Basketball-Reference, and FiveThirtyEight RAPTOR datasets for non-commercial analytical and educational use.
