# NBA PSI (`v3.0`) — Unified All-Time Rankings, Live Pulse & 5v5 Arena

**English** · [简体中文](./README.zh-CN.md)

[![Live Demo](https://img.shields.io/badge/Live%20Demo-nba--psi--calculator.netlify.app-1D428A?style=flat-square)](https://nba-psi-calculator.netlify.app/)
[![Formula Spec](https://img.shields.io/badge/Engine-PSI%20v1.4%20(60%2F40)-C8102E?style=flat-square)](./FORMULA_SPEC.md)
[![Live Sync](https://img.shields.io/badge/Live%20Sync-GitHub%20Actions%202h-0F766E?style=flat-square)](https://github.com/jeroldziyu-code/NBAPlayerStrengthCalculator/actions)
[![中文文档](https://img.shields.io/badge/Docs-English%20%2F%20%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-334155?style=flat-square)](./README.zh-CN.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-64748B?style=flat-square)](./LICENSE)

**Live App:** [https://nba-psi-calculator.netlify.app/](https://nba-psi-calculator.netlify.app/)

A unified, zero-build **NBA Basketball Intelligence & Experimental Arena Platform** (`5,479 NBA/ABA/BAA players`, `27,506 seasons`, `1947–2027`) built on the open **PSI v1.4** mathematical engine.

Organized around **5 Unified Pillars** and a **Universal 4-Tab Player Profile Drawer**:
1. **Rankings (`榜单`):** All-Time Leaderboard (`1947–2027` & Post-Merger `1976+`, Historical Time-Slider), **Single-Season Query Builder (`27,506` seasons)**, **2D Skill Map**, **30 Franchises Mt. Rushmore**, and **Draft Classes & All-Decade Teams**.
2. **Live (`实况`):** Daily **2026–27** Morning Briefing (Live MVP Race, Title Equity `500× MC`, Official Scoreboard, Overnight Movers), Awards Race (All-NBA 1/2/3, DPOY, 6MOY), and All-Time Passing Watch.
3. **Compare (`对比`):** **1v1 Formula Verdict**, **2–4 Player & Exact Single-Season Comparator**, and **Blind Resume ("Test Your Bias")** locked to the immutable official `PSI v1.4` baseline.
4. **Arena (`竞技`):** **Spin-Draft 5v5 PK** (Fit-Aware AI GM, Local 2P Hot-Seat, Live Online 2P Rooms via Netlify Blobs `/api/room`, Async Fair-Seed Challenges), **8v8 Matchup & Duo Synergy Lab**, **Trade Machine**, **82-Game Season & Playoff Bracket (`1955–2027`)**, and **5-Year Dynasty Simulator**.
5. **Studio (`工坊`):** **Weight Lab** (4-tab inspector, Watchlist, `300×` Monte Carlo Audit), **What-If Career Sandbox**, **Interactive Visual Data Essays**, and **4:30 Stop-Motion Film & Formula Spec** — plus a **13-Mode WeChat HD PNG Share Studio**.

---

## Key Features

### 1. All-Time & Live Leaderboard (`1947–2027`)
* **Dual Era Scope & Live Sync:** Toggle between **All-Time (1947–2027)** and **Post-Merger (1976+)**, with live provisional **2026–27** NBA stats synced automatically every 2 hours via GitHub Actions.
* **Historical Time-Slider (`1955–2027`):** Rewind the entire leaderboard to any past year (*"Who ranked #1 in 1998 or 2010?"*) with zero future leakage.
* **Fast Navigation:** Top-3 Editorial Podium, Compact / All-Columns toggle, Pillar Quick-Rank tabs (*Prime-7, Longevity, Bayesian Consistency, Playoff Risers, Honors*), **Floating 2-Slot Compare Dock**, and a **Quick Jump Palette (`/` or `Ctrl+K`)** supporting English, Chinese, diacritic-insensitive (`Jokic`, `Doncic`), and team-code search.

### 2. Tabbed Slide-Over Player Dossier
* **Overview & Radar:** 5-dimension orthogonal skill radar (*Peak-5 vs. Full Career*) and full season-by-season trajectory bar chart (including missed playoffs, ABA years, and late-career declines).
* **Honors Ledger:** Context-weighted championship tags (**Solo Carry · Star Duo · Big Three · Ensemble**) plus a complete **6-Tier Official NBA.com & ABA Honors Ledger** (FMVP, Rings, Dynasty Repeats/3-Peats, MVP/DPOY & voting shares, All-NBA/All-Defense, All-Star, statistical leaders, Player of the Month/Week, and toggleable meta-honors).
* **Season Log & Keyboard Flipping:** Per-season table (`PPG/RPG/APG`, `rTS%`, `RS Z`, `PO Z`, `Season A`) with `← / →` rank stepping.

### 3. Head-to-Head Comparator & Historical Archives
* **Formula Verdict:** Breaks down *why* Player A edges Player B with an additive point-by-point waterfall, overlaid 5-skill radar, and career trajectory comparison.
* **Franchises, Drafts & Decades:** All **30 NBA franchises' Mt. Rushmore & All-Time 8-Man Rosters** (strictly tenure-scoped), **Greatest Draft Classes (`1947–2026`)**, and **All-Decade Teams**—each exportable into the Simulation Lab in one click.

### 4. 3-Mode Experimental Simulation Lab (`8-Man Rotations`)
* **Mode 1 — `8v8 Matchup & Duo Lab`:**
  * Draft **5 Starters (`PG/SG/SF/PF/C`) + 3 Substitutes (`6TH/7TH/8TH`)** using **`Prime-7`**, **`Career`**, or **any exact single season (`1947–2027`)** for every player.
  * Models **"Only One Basketball" usage overlap**, **off-ball gravity × interior dominance**, **playmaking hubs**, **defensive anchors**, and **bench depth** across three **Era Rulesets** (*Era-Neutral Standard*, *1990s Physical Hand-Check*, *2020s Pace & Space*).
  * Includes a **Duo Partner Synergy Scanner**, spatial **8-Man Court + Bench SVG**, Best-of-7 series simulation, and 1,000-series Monte Carlo odds.
* **Mode 2 — `Playoff Bracket`:** Interactive **8-team / 16-team Best-of-7 knockout bracket** (*Sim Next Round*, *Sim Full Playoffs*, *100-Season Title Odds*, **Finals MVP**) with **1-click What-If loopback**.
* **Mode 3 — `Year-by-Year 82-Game Season`:** Reconstructs **8-man NBA rosters for any year (`1955–2027`)** plus cross-era **16 Greatest Dynasties**, **16 All-Time Franchises**, and **8 All-Decade Cup** presets, with full standings, simulated season awards, and auto-seeded playoffs.

### 5. Weight Lab, What-If Sandbox & Methodology Explainer
* **Weight Lab:** Adjust every pillar, skill dimension, career curve, era multiplier, and honor weight live across 4 tabs, export/share custom formula URLs, track players in the **Watchlist**, and run a **300-trial Monte Carlo rank-interval stability audit (`±20%` weight jitter)**.
* **What-If Sandbox:** Clone any historical player (or build a hypothetical career) to edit seasons and accolades live.
* **Why This Ranking:** Dedicated methodology tab with a chapter-indexed bilingual stop-motion explainer video and direct links into the Weight Lab.

---

## Scoring Methodology (`PSI v1.4`)

$$\text{PSI} = 0.60 \times \text{Ability Index} + 0.40 \times \text{Honors Index}$$

* **Orthogonal 5-Dimension On-Court Ability (Zero Defense Double-Counting):** Standardized per league-season to exact unit variance ($\mu = 0, \sigma = 1$) across **Scoring & Creation (`28%`)**, **Defense (`26%`)**, **Offensive Impact (`21%`)**, **Playmaking (`14%`)**, and **Rebounding (`11%`)**, with a **`1.15×` asymmetric weakness penalty** on negative dimensions.
* **Playoff Weight & Pre-1977 Integrity:** Modern seasons blend **42% Regular Season / 58% Playoffs** using Bayesian shrinkage toward each player's regular-season prior for small playoff samples; pre-1977 seasons use conservative RS-estimated playoffs (**65% RS / 35% Est. PO**, tagged `Est. PO`) with zero honors leakage.
* **Career Aggregation (No Arbitrary Age Cliffs):** Combines a **7-Year Exponential Prime Kernel (`40%`, decay `0.72`)**, **Full-Career Cumulative Longevity (`38%`, decay `0.92`, symmetric `0.25×` negative drag)**, and **Smooth Bayesian Consistency (`22%`, prior `+6.0` neutral seasons)**.
* **Context-Weighted & Pool-Normalized Honors:** Championships scale from **`0.08×` to `1.35×`** by uncapped playoff carry share × top-3 teammate support (*Solo Carry · Star Duo · Big Three · Ensemble*), plus a capped dynasty multiplier (**`+15%` repeat / `+30%` 3-peat+**), normalized per season against the objective historical award pool and 6-phase era competition multipliers (applied to positive seasons only).
* **Top-5 Robust Anchor + Smooth Tanh Tail:** Maps scores `0 → 90` against the Top-5 elite mean and smoothly compresses extreme outliers in `90 → 100` via $\tanh$ (toggleable with Classic Linear Max in the Weight Lab).

See [FORMULA_SPEC.md](./FORMULA_SPEC.md) for the complete mathematical specification.

---

## Design Notes & Known Limitations

No single statistical formula can settle the NBA GOAT debate objectively—that is precisely why every assumption here is documented and user-adjustable:
* **Data Coverage Before 1977:** Box-score steals, blocks, turnovers, and play-by-play RAPTOR did not exist in the 1950s–60s. Pre-1977 playoff ratings are explicitly tagged `Est. PO` rather than extrapolated from championship trophies, and missing pre-1951 rebounds dynamically renormalize across available dimensions.
* **In-Progress Seasons:** Live **2026–27** numbers are tagged `PROVISIONAL` and pro-rated by season progress until playoffs conclude.
* **Simulation Lab Scope:** The 8-man simulator uses era-adjusted skill vectors, usage-overlap diminishing returns, and schematic synergy heuristics rather than play-by-play physics simulation—it is designed as an interactive basketball thought-experiment sandbox.

---

## Project Structure

```text
├── app/                         # Standalone zero-dependency web app (Netlify & PWA ready)
│   ├── index.html               # Mobile/WeChat-optimized shell + Open Graph & PWA tags
│   ├── styles.css               # NBA tri-color editorial design system
│   ├── app.js                   # Main UI controller, Quick Jump, Compare Dock & Dossier
│   ├── engine.js                # Client-side PSI v1.4 recalculation, Monte Carlo & H2H verdicts
│   ├── sim5v5.js                # 8-man chemistry, per-season resolver, 82-game & playoff engine
│   ├── views_sim.js             # 3-mode Simulation Lab renderers
│   ├── views_extra.js           # Franchises, Drafts, All-Decade & Movers renderers
│   ├── views_rules.js           # "Why This Ranking" bilingual explainer & chapter player
│   ├── charts.js                # SVG Radar, Career Trajectory & 8-Man Court/Bench charts
│   ├── i18n.js                  # Full EN / 中文 localization & diacritic-insensitive search
│   ├── assets/                  # Embedded bilingual explainer MP4 & poster image
│   └── data/                    # Generated psi_database.json, live_status.json & rank_history.json
├── scripts/
│   ├── live_nba_sync.py         # Automated 2026–27 official NBA stats sync (DuckDB)
│   ├── build_psi_database.py    # Full 1947–2027 PSI v1.4 dataset builder
│   └── official_honors_registry.py
├── .github/workflows/
│   └── sync-nba-live.yml        # Automated 2-hour GitHub Actions live NBA sync
├── FORMULA_SPEC.md              # Full mathematical specification for PSI v1.4
├── netlify.toml                 # Netlify static publish & cache-control rules
├── launch_calculator.py         # Local web server + background auto-sync daemon
└── start_calculator.bat         # Portable Windows one-click local launcher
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

## Cloud Deployment & Automatic Live Sync

This repository deploys continuously via **GitHub Actions + Netlify**:
1. **GitHub Actions (`sync-nba-live.yml`)** checks official NBA feeds every 2 hours and commits fresh `app/data/*.json` snapshots when newly finalized games appear.
2. **Netlify (`netlify.toml`)** publishes `app/` with `no-cache` headers on `/data/*` and `/index.html`, automatically redeploying on every commit to `main`.

---

## License & Attribution

Released under the [MIT License](./LICENSE). Built as an AI-assisted basketball analytics & interactive visual communication project by **Zhang Ziyu (`jeroldziyu-code`)**. Historical & live NBA/ABA statistics are compiled from public NBA.com, Basketball-Reference, and FiveThirtyEight RAPTOR datasets for non-commercial analytical and educational use.
