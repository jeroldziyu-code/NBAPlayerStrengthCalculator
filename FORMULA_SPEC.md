# All-Time & Post-Merger NBA Player Strength Index (`PSI`) — Formula Specification v1.4

> **Dual Scope & Live Sync:** Covers **All-Time NBA/ABA/BAA (`1947–2027`, 5,481 players)** and **Post-Merger NBA (`1976–2027`, 4,048 players)** with automatic post-game live updates (`PROVISIONAL`), **Orthogonal 5-Dimension Skill Architecture** (zero defense double-counting), **7-Year Exponential Prime Kernel**, **Smooth Bayesian Consistency**, **Context-Weighted Championships (`Solo Carry` / `Star Duo` / `Big Three` / `Ensemble`)**, **Per-Season Objective Honors Pool Normalization**, **Top-5 Robust Anchor Scaling**, and **Monte Carlo Weight-Sensitivity Rank Intervals**.

---

## 1. Top-Level Architecture

Both pillars are independently mapped to an outlier-resistant **0–100 index** via **Top-5 Elite Anchor + Smooth Tanh Tail (`90 → 100`)** (with a one-click `Classic Linear Max` toggle in Weight Lab):

$$\text{PSI} = 0.60 \cdot \text{Ability\_Index} + 0.40 \cdot \text{Honors\_Index}$$

For any pillar raw score $v$ and Top-5 Elite Mean anchor $A_{\text{top5}}$:

$$S_{\text{robust}}(v) = \begin{cases} 90 \cdot \dfrac{v}{A_{\text{top5}}}, & v \le A_{\text{top5}} \\ 90 + 10 \cdot \tanh\!\left(\dfrac{v - A_{\text{top5}}}{0.35 \cdot A_{\text{top5}}}\right), & v > A_{\text{top5}} \end{cases}$$

---

## 2. Pillar 1 — Actual Basketball Ability (`60%`)

### 2.1 Single-Season Orthogonal 5-Dimension Skill Score (Unit-Variance Standardized)
Every raw metric is standardized within its exact league-season using **robust minutes-weighted mean & scale** (50/50 blend of exact 5%-trimmed SD divided by `0.7894` and weighted `MAD × 1.4826`), then **every composite dimension is re-standardized to exact unit variance ($\mu = 0, \sigma = 1$)** so nominal weights equal true effective weights. Missing pre-1951 rebounds (`None`) trigger dynamic weight renormalization over available dimensions.

| Dimension | Default Weight | Modern Inputs (`1977–2022` RAPTOR Blend) | Pre-1973–74 Fallback Inputs |
| :--- | :---: | :--- | :--- |
| **1. Scoring & Creation** | **28%** | `PTS/75`, `rTS%` (volume × efficiency interaction) + **Usage-Adjusted Creation** (`+0.16·max(0,z_USG)·(1+0.25·clamp(z_rTS,0,2.5))` when `rTS ≥ -0.5%`) | `PTS/75`, `rTS%`, `USG%` (or `(FGA+0.44·FTA)/MP` proxy pre-1968) |
| **2. Defense** | **26%** | `75%` (`DBPM`, `DWS/48`, `STL%`, `BLK%`) + **`25%` RS RAPTOR Defense** *(100% orthogonal to Dim 4)* | `56% DWS/48` + `44%` workload-weighted Team `rDRtg` |
| **3. Playmaking & Ball Care** | **14%** | `AST%`, `AST/TOV`, `-TOV%` | `AST%` (turnovers start 1977–78) |
| **4. Offensive Impact** | **21%** | `70%` (`OBPM`, `OWS/48`) + **`30%` RS RAPTOR Offense** *(zero defense double-counting)* | `78% OWS/48`, `22% PER` |
| **5. Rebounding** | **11%** | `ORB%`, `DRB%` | `TRB%` (`None` pre-1951 → dynamic renorm) |

* **Live 5-Dimension Sliders:** All 5 skill dimensions and the **Skill Weakness Multiplier (`1.15×` on negative dimensions)** are live-adjustable in Weight Lab.
* **Balanced 63% Offense / 37% Defense+Rebounding** matches empirical single-player variance in modern impact models (EPM/DARKO).

### 2.2 Orthogonal Playoffs, Bayesian RS-Prior Shrinkage & Zero Pre-1977 Honors Leakage
* **Orthogonal Playoff Scoring (`1977–2026+`):**
  * Playoff RAPTOR uses **58% RAPTOR Offense + 42% RAPTOR Defense** (dropping redundant `raptor_total`).
  * NBA.com Playoffs (`1997–2026+`) uses **unit-variance 5 orthogonal dimensions** (`OffRtg + PIE` for Offensive Impact; `-DefRtg + DWS/48 + STL/BLK` for Defense; plus Usage-Adjusted Creation).
  * **Bayesian Shrinkage Toward RS Prior:** Observed playoff rating shrinks toward the player's own OLS expected playoff level ($0.76 \cdot RS_Z$) rather than shrinking superstars toward `0.0`:
    $$PO_Z = \text{clamp}\!\left(\frac{\text{PO\_MP} \cdot PO_{\text{obs}} + 140 \cdot (0.76 \cdot RS_Z)}{\text{PO\_MP} + 140},\ -4.5,\ 5.0\right)$$
  * **Playoff Availability:** $\text{Avail}_{PO} = \min\!\big(1,\ (\text{PO\_MP} / 520)^{0.42}\big)$ rewards deep runs without double-penalizing 1st-round exits.
* **Pre-1977 Zero-Leakage Estimated Playoffs (`1947–1976`, tagged `Est. PO`):**
  * **Zero honors leakage:** No Finals MVP or championship bonus is ever injected into `po_z`.
  * Computed purely as $PO_Z = \text{clamp}(0.92 \cdot RS_Z, -4.5, 4.8)$ and blended at **`65% RS / 35% Est. PO`** (capped at `35%`).
* **Positive-Only Era Discount:** Era competition strength $k_{\text{era}}$ scales positive seasons only ($k_{\text{era}} \cdot A_{\text{raw}}$ if $A_{\text{raw}} \ge 0$, else $A_{\text{raw}}$), so poor early-era seasons are never softened.

### 2.3 Variable-Length Prime & Smooth Bayesian Career Aggregation
For a player with $N$ seasons, participation weights $w_i = \text{clamp}((\text{MP}_i + \text{PO\_MP}_i)/1000, 0.25, 1.0)$, and descending positive seasons $A_{(1)} \ge A_{(2)} \ge \dots$:

1. **7-Year Exponential Prime Kernel (`40%` of Ability = `24.0%` PSI):**
   $$\text{Prime}_7 = \sum_{k=0}^{\min(N, 7)-1} \max(0, A_{(k+1)}) \cdot 0.72^k$$
   Handles short 3–4 year peaks, standard 5-year primes, extended 7-year dynasties, and active mid-prime stars (e.g., Shai Gilgeous-Alexander, Jokić, Luka) continuously without hard cutoffs.
2. **Full-Career Cumulative Longevity (`38%` of Ability = `22.8%` PSI):**
   Positive seasons accumulate with `0.92` exponential decay; negative seasons subtract symmetrically at `0.25×` (eliminating multi-penalty asymmetry).
3. **Smooth Bayesian Career Consistency (`22%` of Ability = `13.2%` PSI):**
   $$\text{Cons}_{\text{Bayes}} = \frac{\sum_{i=1}^{N} A_i w_i}{\sum_{i=1}^{N} w_i + 6.0}$$
   Eliminates the arbitrary 15-year denominator cliff AND hand-tuned flaw constants while naturally preserving decline accountability (e.g., Wizards MJ lowers MJ's Bayesian Consistency from `94.5` → `92.1`).

---

## 3. Context-Weighted Championships & Objective Honors (`40%`)

### 3.1 Context-Weighted Championships (`Solo Carry` / `Star Duo` / `Big Three` / `Ensemble`)
* **No Artificial `0.96` FMVP Floor:** Finals MVP already earns its own `12.0`-pt trophy; championship ring credit measures pure playoff carry share × teammate support context.
* For every championship roster, positive playoff contribution $V_i = \max(0, PO_{Z,i} + 1.0) \cdot \text{PO\_MP}_i$ yields uncapped team share $s_i = V_i / \sum V_j$.
* **Teammate Support Context $M_{\text{sup}} \in [0.85, 1.15]$:** Measures `support_i` = sum of top-3 teammates' positive season $A$-scores relative to the historical championship star mean ($\bar{S} = 3.87, \sigma_S = 1.23$):
  $$rw_i = \text{clamp}\!\left(\left(0.08 + 0.92 \cdot \text{clamp}\!\left(\frac{s_i}{0.28}, 0, 1.22\right)^{1.15}\right) \cdot M_{\text{sup,eff}},\ 0.08,\ 1.35\right)$$
* Every championship roster is automatically classified into **`Solo Carry`** (e.g. `1994 HOU`, `2003 SAS`, `2011 DAL`, `2023 DEN`: `11.0–13.5 pts`), **`Star Duo`** (e.g. `1991 CHI`, `2000 LAL`, `2012 MIA`), **`Big Three`** (e.g. `2008 BOS`, `2017 GSW`, `1996 CHI`, `2025 OKC`: `7.9–10.6 pts`), or **`Ensemble`** (e.g. `2004 DET`, `2014 SAS`, `2024 BOS`: `5.5–9.6 pts`).

### 3.2 Per-Season Objective Honors Pool Normalization × Pure Era Competition
* **Objective Award Availability (`meta.honor_avail`):** Automatically measures the total annual award pool `Pool(lg, yr)` awarded in every season `1947–2026` relative to the `2002–2021` modern NBA median (`RefPool = 210.9`):
  $$\text{AvailComp}(lg, yr) = \text{clamp}\!\left(\left(\frac{\text{RefPool}}{\text{Pool}(lg, yr)}\right)^{0.50},\ 0.90,\ 1.38\right)$$
  Automatically compensates pre-1969/pre-1989 eras for missing trophies (`NBA 1962 = 1.205×`, `NBA 1986 = 1.046×`) and gently trims ultra-modern `2022–26` award inflation from newly created trophies (`NBA 2025 = 0.952×`).
* **Pure Era Competition Strength (6 Phases):**

| Era Phase | Seasons | Ability Mult (Pos-Only) | Pure Honors Comp. Mult | Example Net Honors (`Comp × Avail`) |
| :--- | :--- | :---: | :---: | :---: |
| **NBA Pioneer** | 1947–1954 | `0.68×` | `0.63×` | `~0.85×` |
| **NBA 8-Team Classic** | 1955–1966 | `0.84×` | `0.77×` | `~0.93×` (`1962: 0.77 × 1.205`) |
| **NBA Expansion** | 1967–1976 | `0.92×` | `0.85×` | `~0.92×` (`1974: 0.85 × 1.087`) |
| **ABA Early** | 1968–1971 | `0.72×` | `0.60×` | `~0.70×` |
| **ABA Mature** | 1972–1976 | `0.86×` | `0.74×` | `~0.83×` (`1974: 0.74 × 1.128`) |
| **Modern Post-Merger NBA** | 1977–2027 | `1.00×` | `1.00×` | `1.05× (1980s) → 1.00× (2000s) → 0.95× (2025)` |

* **All-Star Diminishing Returns:** Selections `1–10` = `1.00×`, selections `11+` = `0.55×` (true integer count preserved for display).
* **Full 6-Tier Official NBA.com Honors Taxonomy** preserved (including Dynasty Repeat `+15%` / 3-Peat `+30%`, Finals Runners-Up, Non-Winning MVP/DPOY Voting Shares, League Leaders, Conference-Split POW/POM/ROM, and Emirates NBA Cup).

---

## 4. Interactive Verification & Diagnostics (`https://nba-psi-calculator.netlify.app/` · Local `http://127.0.0.1:8791/`)
1. **Pillar Quick-Rank Tabs:** One-click switch between `Overall PSI`, `On-Court Ability`, `7-Yr Prime Kernel`, `Career Longevity`, `Bayesian Consistency`, `Earned Honors`, and `Playoff Risers`.
2. **Monte Carlo Weight-Sensitivity Audit (300 Runs ±20%):** Perturbs Pillar, Playoff, Prime, 5-Dimension, and Era weights across 300 deterministic simulations to report `#1 GOAT` probability and **90% Rank Confidence Intervals** (`#p5–#p95`) in both Weight Lab and the Leaderboard.
3. **Provisional Live Tagging (`PROVISIONAL`) & Pre-1977 `Est. PO` Transparency:** Clearly flags in-progress `2026–27` live stats and pre-1977 RS-estimated playoffs across the Leaderboard, Dossier, and SVG trajectories.
4. **Full Feature Suite:** Live NBA Post-Game Auto-Sync, Overnight Movers & Shakers, Historical Time-Slider (`1955–2027`), Automated Additive H2H Verdict, Franchise Mt. Rushmore (`30` teams) + Draft Classes + All-Decade Teams, 3-Mode Experimental 8-Man Simulation Lab (5 Starters + 3 Subs, 82-Game Seasons & 16-Team Playoff Brackets), What-If Career Sandbox, Why This Ranking Explainer, and Saved Custom Formula Profiles + Shareable URL Hash.
