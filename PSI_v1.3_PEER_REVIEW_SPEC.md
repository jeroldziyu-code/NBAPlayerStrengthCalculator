# NBA Player Strength Index (`PSI v1.3`) — Complete Mathematical & Methodological Specification (Peer-Review Edition)

> **Purpose:** This document describes the exact scoring criteria, equations, calibration constants, data sources, and known limitations of our **NBA Player Strength Index (`PSI v1.3`)**, designed to rank all **5,481 NBA/ABA/BAA players (1947–2027)** as fairly, transparently, and objectively as possible across entire professional careers (including prime peaks, playoff elevation, injuries, twilight declines, and live in-progress games).
>
> **Review Goal:** Identify blind spots, mathematical distortions, era-bias leaks, or weighting improvements that can make the ranking fairer without sacrificing transparency or introducing subjective overrides.

---

## 1. Core Design Philosophy
1. **Balanced Ability + Earned Honors (`60% / 40%`):** Both on-court basketball ability and official career accolades matter, independently normalized to `0–100` before blending.
2. **Full-Career Accountability (No Dropped Seasons):** Every professional season counts—including injury-shortened seasons and late-career declines (e.g., Michael Jordan's Wizards stint, Kobe Bryant's post-Achilles seasons). Below-average seasons remain negative (no zero floor).
3. **Playoffs > Regular Season (`58% / 42%`):** Postseason performance carries meaningfully higher weight than regular-season performance, while maintaining enough regular-season weight to capture durability and 82-game consistency.
4. **Zero Active Prime-Only Inflation:** Active prime stars with shorter careers (e.g., Nikola Jokić, Luka Dončić, Shai Gilgeous-Alexander, Victor Wembanyama) must not be artificially inflated above retired 18–20 year legends simply because they haven't played declining twilight years yet.
5. **Era-Relative Standardization + Cross-Era Calibration:** All stats are standardized relative to each season's league average/SD (eliminating pace, rule, and 3-point inflation), then mapped onto a unified modern NBA scale via a 6-Phase Era & ABA standard.
6. **Strict Earned-Only Honors (No Invented Retroactive Trophies):** Pre-1969 legends are never given fabricated Finals MVPs or DPOYs; instead, historical differences in the *available* annual awards pool are accounted for transparently at the era-phase level.

---

## 2. Top-Level Formula
Both pillars are independently normalized across the active player pool (`All-Time 1947–2027` or `Post-Merger 1976–2027`) so the leader in each pillar equals `100.0`:

$$\text{PSI} = 0.60 \cdot \text{Ability\_Index} + 0.40 \cdot \text{Honors\_Index}$$

---

## 3. Pillar 1 — Actual Basketball Ability (`60%`)

### 3.1 Single-Season 5-Dimension Regular Season Skill Model
Within every `(League, Season)`, qualifying players (`MP >= 350 × (G_sched / 82)`) define minutes-weighted seasonal means and standard deviations (`μ, σ`), both **league-wide** and within **3 position groups (`G`, `F`, `C`)**. Individual metric Z-scores are capped at `[-5.5, +5.5]`. Position-skewed stats use a **50/50 blend** of League Z and Position-Group Z (`z_blend = 0.50·z_league + 0.50·z_pos`).

| Dimension | Weight | Modern Inputs (`1974–2026`, w/ `1977–2022` RAPTOR Blend) | Pre-1974 / Missing-Data Fallbacks |
| :--- | :---: | :--- | :--- |
| **1. Scoring & Efficiency** | **28%** | `0.55·z(PTS/75) + 0.45·z(rTS%) + 0.12·z(PTS/75)·z(rTS%)` *(interaction active when `z(PTS/75) > 0`)* | Same (`PTS/75` estimated from `PTS/MP` & league pace; pre-1952 missing `MP` estimated from `FGA/G`) |
| **2. Holistic Impact** | **28%** | `0.70·(0.55·z(BPM) + 0.45·z(WS/48)) + 0.30·z(RS_RAPTOR_Total)` *(pure `BPM+WS/48` in `1974–76` & `2023–26`; `0.62·PIE + 0.38·NetRtg` in live `2026–27`)* | Pre-1974: `0.80·z(WS/48) + 0.20·z(PER)` |
| **3. Defense** | **20%** | `0.75·(0.40·z_b(DBPM) + 0.32·z(DWS/48) + 0.14·z_b(STL%) + 0.14·z_b(BLK%)) + 0.25·z(RS_RAPTOR_Def)` *(live `2026–27`: `-0.38·DefRtg + 0.30·DWS/48 + 0.16·STL/75 + 0.16·BLK/75`)* | Pre-1974: `0.56·z(DWS/48) + 0.44·z(Team_rDRtg × MP_Share)` *(captures Bill Russell's team defensive dominance)* |
| **4. Playmaking & Ball Care** | **14%** | `0.55·z_b(AST%) + 0.30·z_b(AST/TOV) + 0.15·(-z(TOV%))` | Pre-1978 (no TOV): `z_b(AST%)`; pre-1965: pace-adjusted `AST/75` |
| **5. Rebounding** | **10%** | `0.45·z_b(ORB%) + 0.55·z_b(DRB%)` | `1951–73`: `z_b(TRB%)`; pre-1951 (unrecorded): `0.0` |

* **Asymmetric Weakness Penalty (`1.15×`):** For each dimension $d_k$, negative values are penalized via $\text{pen}(d_k) = d_k$ if $d_k \ge 0$, else $1.15 \cdot d_k$.
* **Trimmed Seasonal Standardization:** The weighted sum `RS_raw` is standardized across qualifying players using a **5% two-sided trimmed minutes-weighted mean and SD** (rescaled by `1 / 0.86`) to prevent 4–5 historic outliers in an 8-team 1960s league from compressing league standard deviations. Final `RS_Z` is capped at `[-5.0, +5.0]`.
* **RS Availability Factor:** $\text{Avail}_{RS,i} = \min\!\big(1.0,\ \sqrt{\text{MP}_i / (2000 \cdot G_{\text{sched}}/82)}\big)$.

---

### 3.2 Single-Season Playoff Performance (`PO_Z`)
* **`1977–1996` (FiveThirtyEight Historical Playoff RAPTOR):** Computes seasonal minutes-weighted Z-scores (qualifying `PO_MP >= 120`) of `raptor_total (52%)`, `raptor_offense (28%)`, and `raptor_defense (20%)` with the `1.15×` weakness penalty, shrinks small samples by `PO_MP / (PO_MP + 80)`, and maps onto league-equivalent Z via `clamp((po_rel × 1.25 if >=0 else po_rel × 1.10) + 0.30, -4.5, 5.0)`.
* **`1997–2023` (NBA.com Advanced + Traditional Playoffs blended with RAPTOR `1997–2022`):** Computes the same 5-dimension skill composite from official NBA.com playoff stats (`PTS/75`, `TS%`, `DefRtg`, `STL/75`, `BLK/75`, `AST%`, `AST/TO`, `-TOV%`, `PIE`, `NetRtg`, `ORB%`, `DRB%`), shrunk by `PO_MP / (PO_MP + 80)` and mapped identically. Where both RAPTOR and NBA.com exist (`1997–2022`), blends **`55% NBA.com + 45% RAPTOR`**.
* **`2024–2026` (Official `stats.nba.com` Playoff Data via Parquet Feed):** Uses the 5-dimension NBA.com playoff engine (including `DEF_WS/48`).
* **`1947–1976` (Pre-Merger & ABA Playoff Calibration — Known Limitation):** Because complete 1947–1976 BBR playoff advanced tables were not included in the base CSV repo, playoff players (`MP >= 220` on playoff teams) receive era-aware estimated playoff minutes (`po_base = 380` for 2-round pre-1975 playoffs, `460` for 1975–76; Champions `1.00×`, Finals Runners-Up `0.92×`, other playoff teams scaled by Win%) and `po_z = clamp(RS_Z × 0.94 + elev, -4.5, 4.8)` where `elev = +0.35` for Finals MVPs / dominant championship anchors and `+0.14` for Finals runner-up stars.
* **PO Availability Factor:** $\text{Avail}_{PO,i} = \min\!\big(1.0,\ \sqrt{\text{PO\_MP}_i / 550}\big)$ (or `/ po_base` pre-1977). Missing playoffs yields `PO_Z = 0, Avail_PO = 0`.

---

### 3.3 Regular Season + Playoff Single-Season Blend (`42% / 58%`)
For completed season $i$ with Era Phase Ability Multiplier $k_{\text{era}}$:

$$A_i = k_{\text{era}} \cdot \Big(0.42 \cdot \big(\text{Avail}_{RS,i} \cdot RS_{Z,i}\big) + 0.58 \cdot \big(\text{Avail}_{PO,i} \cdot PO_{Z,i}\big)\Big)$$

* **Pro-Rated Live In-Progress Season (`2026–27`, progress fraction $p = \text{clamp}(\max\text{GP}/82, 0.05, 1.0)$):**
  * While regular season is still in progress (before playoffs start): $\text{Avail}_{RS,\text{live}} = \min(1, \sqrt{\text{MP}/(2000 \cdot p)})$ and $A_{\text{live}} = k_{\text{era}} \cdot (0.85 \cdot \text{Avail}_{RS,\text{live}} \cdot RS_Z)$ (avoids unfairly penalizing active stars with `PO = 0` before April).
  * Cumulative and Consistency participation weights scale by $p$, Peak-3 eligibility scales by $\min(1, p/0.65)$ until 65% of the season is played, and the non-playoff twilight flaw penalty is skipped until the season concludes. Once live playoffs tip off, the season switches automatically to the standard `42% / 58%` blend.

---

### 3.4 Entire-Career Ability Aggregation (Peak + Longevity + Fixed-Horizon Consistency)
Let a player's participation weight in completed season $i$ be $w_i = \text{clamp}((\text{MP}_i + \text{PO\_MP}_i) / 1000,\ 0.25,\ 1.0)$, and sort season scores descending as $A_{(1)} \ge A_{(2)} \ge \dots \ge A_{(N)}$:

1. **3-Year Peak (`30%` of Ability):**
   $$\text{Peak3} = \frac{A_{(1)} + A_{(2)} + A_{(3)}}{3}$$
   *(Zero-padded if fewer than 3 seasons.)*

2. **Full-Career Cumulative (`45%` of Ability):**
   $$\text{Cum} = \sum_{A_{(k)} \ge 0} A_{(k)} \cdot 0.90^{\,k-1} \;+\; \sum_{A_{(k)} < 0} 0.50 \cdot A_{(k)}$$
   *(Diminishing `0.90` decay rewards prime longevity without letting 22 mediocre seasons outweigh 12 elite seasons; negative seasons subtract directly.)*

3. **Fixed Career-Horizon Consistency minus Diminishing Flaw Deduction (`25%` of Ability):**
   $$\text{Cons} = \frac{\sum_{i=1}^{N} A_i w_i}{\max\!\big(\sum_{i=1}^{N} w_i,\ 15.0\big)} - \frac{\sum_{i=1}^{N} \min\!\big(0.32,\ \text{Flaw}_i\big)}{2.6}$$
   where for each completed season $i$:
   $$\text{Flaw}_i = \mathbf{1}_{[A_i < 0]} \cdot 0.24 \cdot |A_i| w_i \;+\; \mathbf{1}_{[\text{PO\_MP}_i = 0 \land \text{MP}_i \ge 750 \land rTS_i < -1.5\%]} \cdot 3.8 \cdot \frac{|rTS_i|}{100} \cdot w_i$$
   * **Why `max(sum(w_i), 15.0)`?** Eliminates **Active Prime-Only Bias**—players with fewer than 15 weighted seasons (e.g., Jokić at 12y, Luka/SGA at 8–9y, Wembanyama at 4y) cannot beat 18–20 year legends via a smaller denominator.
   * **Why `min(0.32, Flaw_i)`?** Preserves full accountability for poor/declining non-playoff seasons (Wizards MJ drops from `95.60 → 95.28`; post-Achilles Kobe drops visibly), while preventing one injury farewell tour (`2015–16` Kobe at `-7.2% rTS`) from nuking a 20-year career below role stars.
   * *(Optional Weight Lab slider: `Active Aging-Curve Tax`, default `0%` strict earned-only.)*

4. **Normalization:** `Peak3`, `Cum`, and `Cons` are each normalized to `0–100` (dividing by the pool max), blended `30% / 45% / 25%`, and re-normalized so the #1 Ability player equals `100.0`.

---

## 4. Six-Phase Historical Era & ABA Calibration Standard
All seasons and year-tagged honors belong to one of 6 phases. **Honors multipliers combine Era Competition Strength × Objective Award-Availability Compensation** (preventing pre-1977 legends from being double-penalized for missing awards like FMVP, DPOY, All-Defense, and POW/POM that did not exist yet—without fabricating fake awards):

| Phase | Seasons | Teams | Ability Mult. | Net Honors Mult. | Rationale |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **NBA Pioneer** | `1947–1954` | 8–17 | **`0.68×`** | **`0.82×`** *(0.62 × 1.32)* | Pre-shot-clock BAA/NBA; no MVP, FMVP, DPOY, or All-Defense existed yet. |
| **NBA 8-Team Classic** | `1955–1966` | 8–9 | **`0.84×`** | **`1.02×`** *(0.80 × 1.28)* | Smaller league depth, but ~47% of modern annual honors points did not exist yet. |
| **NBA Expansion** | `1967–1976` | 10–18 | **`0.92×`** | **`0.98×`** *(0.90 × 1.09)* | Talent split with ABA; FMVP & All-Defense start 1969, STL/BLK 1974; no DPOY/POW/POM. |
| **ABA Early** | `1968–1971` | 11 | **`0.72×`** | **`0.68×`** *(0.60 × 1.13)* | Early ABA expansion roster depth. |
| **ABA Mature** | `1972–1976` | 9–10 | **`0.86×`** | **`0.84×`** *(0.75 × 1.12)* | High top-end parity (Dr. J, Gilmore, Gervin, Moses). |
| **Modern NBA** | `1977–2027` | 22–30 | **`1.00×`** | **`1.00×`** | Unified baseline (4-round playoffs, full stats & full modern award set). |

---

## 5. Pillar 2 — Complete 6-Tier Official NBA.com & ABA Honors Taxonomy (`40%`)
Every official honor tracked by NBA.com (`1947–2026`, plus live `2026–27` Emirates NBA Cup) is multiplied by its Era Phase Honors Multiplier, summed into `Honors_Raw`, and normalized to `0–100` (`Honors_Index = Honors_Raw / max(Honors_Raw) × 100`).

### Tier 1 — Playoff, Championship & Dynasty Pinnacle
| Honor | Default Weight | Exact Rule |
| :--- | :---: | :--- |
| **Finals MVP / ABA Playoff MVP** | **`12.0`** | Strict earned-only (`1969+` NBA, `1968–76` ABA). |
| **Championship (Role-Weighted)** | **`10.0 × rw`** | $rw = 0.10 + 0.90 \cdot \text{clamp}(\text{Share}/0.28, 0, 1)^{1.30}$ where `Share` = player's fraction of team Playoff WAR / PIE×MP (or RS WS pre-1977); FMVP floor `rw >= 0.96`. |
| **Dynasty Repeat / 3-Peat Bonus** | **`10.0 × bonus`** | **Same-franchise consecutive titles only:** Year 2 (Repeat) = `0.15 × rw` (`+1.5 pts` max); Year 3+ (3-Peat, capped at Year 3 tier) = `0.30 × rw` (`+3.0 pts` max), × era factor. Blocks bench ring-chasers & 8-team exponential blowup. |
| **Finals Appearance (Non-Champ)** | **`2.5 × rw`** | Role-weighted Finals runner-up credit (~25% of a ring); `0` for champions (no double-counting). |
| **Conference Finals MVP (`2022+`)** | **`3.0`** | Official Bird/Magic trophies. |

### Tier 2 — Major Season-End Trophies & Voting Shares
| Honor | Default Weight | Notes |
| :--- | :---: | :--- |
| **Regular Season MVP (NBA/ABA)** | **`10.0`** | Official season winner. |
| **MVP Non-Winning Voting Shares** | **`2.5 × Share`** | Official `share` (`> 0.01`, `1956–2026`) for non-winners; removes winner-take-all cliff. |
| **Defensive Player of the Year** | **`5.5`** | Official `1983+` winner. |
| **DPOY Non-Winning Voting Shares** | **`1.2 × Share`** | Official `share` (`> 0.01`, `1983–2026`) for non-winners. |
| **ROY / 6MOY / MIP / Clutch POY** | **`2.5 / 2.0 / 1.5 / 1.5`** | Official season winners. |
| **NBA Cup MVP / Champion (`2024+`)** | **`1.5 / 0.5`** | Mid-season tournament honors (incl. Dec 2026 Cup). |

### Tier 3 — All-League Teams & All-Star
* **All-NBA / All-ABA 1st / 2nd / 3rd Team:** `5.0 / 3.0 / 1.5`
* **All-Defensive 1st / 2nd Team:** `2.5 / 1.25`
* **All-Star Selection / ASG MVP:** `1.0 / 1.0`
* **All-Rookie 1st / 2nd Team / NBA Cup All-Tournament:** `0.8 / 0.4 / 0.5`

### Tier 4 — Official Statistical League Leaders
* **Scoring Champion (PPG):** `2.0` · **Assists (APG) / Rebounds (RPG) Leader:** `1.5` each · **Steals (SPG) / Blocks (BPG) Leader:** `1.0` each · **FG% / 3P% / FT% Leader:** `0.4` each.

### Tier 5 — Periodic Dominance Awards (Conference-Split Calibrated)
*(Pre-`2001–02` league-wide awards receive higher scarcity weight than post-`2001–02` East/West split awards)*
* **Player of the Month:** `0.90` (pre-2001) / `0.60` (2001+)
* **Defensive Player of the Month (`2025+`):** `0.35`
* **Player of the Week:** `0.24` (pre-2001) / `0.15` (2001+)
* **Rookie of the Month:** `0.20` (pre-2001) / `0.12` (2001+)

### Tier 6 — Intangibles, Showcase & Toggleable Meta-Honors
* **NBA Hustle (`0.50`)**, **Twyman-Stokes Teammate (`0.30`)**, **Sportsmanship (`0.30`)**, **Citizenship (`0.20`)**, **Social Justice (`0.20`)**, **All-Star Weekend Events (`0.15`)**.
* **Circularity Guard (Default `0.0`, slider-toggleable):** **NBA 75th Team**, **NBA 50th Team**, **Hall of Fame** default to `0` to avoid penalizing active players or copying past media lists.

---

## 6. Auxiliary Analytics & Diagnostics
* **Playoff Elevation Index (`PO Elev.`):** Computes minutes-weighted OLS regression residuals across all playoff player-seasons (`PO_MP >= 40`):
  $$\text{PO\_Elev} = \left(\frac{\sum (z_{PO} - r \cdot z_{RS}) \cdot \text{PO\_MP}}{\sum \text{PO\_MP}}\right) \cdot \frac{\sum \text{PO\_MP}}{\sum \text{PO\_MP} + 700}$$
  where $r \approx 0.766$ is the weighted RS–PO Z-score correlation and `min 500 PO_MP` is required to qualify. Eliminates regression-to-the-mean penalty on high-RS superstars and shrinks bench flukes toward `0`.
* **Current PSI v1.3 All-Time Top 20 Benchmark Output (`1947–2027`, 5,481 players):**
  1. LeBron James (`97.63`) · 2. Michael Jordan (`95.28`) · 3. Kareem Abdul-Jabbar (`80.72`) · 4. Magic Johnson (`72.02`) · 5. Tim Duncan (`71.10`) · 6. Wilt Chamberlain (`68.53`) · 7. Shaquille O'Neal (`64.99`) · 8. Julius Erving (`64.74`) · 9. Larry Bird (`61.48`) · 10. Nikola Jokić (`60.27`) · 11. Bill Russell (`59.42`) · 12. Stephen Curry (`58.02`) · 13. Hakeem Olajuwon (`57.71`) · 14. Kevin Durant (`57.29`) · 15. Kobe Bryant (`56.21`) · 16. Giannis Antetokounmpo (`55.07`) · 17. David Robinson (`53.39`) · 18. Jerry West (`53.17`) · 19. Chris Paul (`52.94`) · 20. Kawhi Leonard (`49.88`).

---

## 7. Known Open Questions for Peer Review
1. **Linear Max-Normalization Sensitivity:** Both Ability and Honors are linearly normalized by dividing by the #1 player (`max = 100`). Does an extreme outlier (e.g., LeBron in Cumulative, MJ in Honors) overly compress the rest of the Top 20? Would a soft-log / percentile-blended scale or Wins-Above-Replacement curve be fairer?
2. **Pre-1977 Playoff Estimation:** Pre-1977 playoffs currently use RS-derived estimates plus champion/Finals depth adjustments. How much distortion does this cause for playoff risers (Jerry West, Bill Russell) vs. playoff droppers (Wilt Chamberlain)?
3. **Kobe Bryant (`#15`, Ability `49.5`) & Dirk Nowitzki (`#30`, Ability `49.1`) vs. Box-Score Stars (Chris Paul `#19`, Ability `68.3`; John Stockton `#21`, Ability `67.9`):** Does the current `28% Scoring / 28% Impact / 20% Defense / 14% Playmaking / 10% Rebounding` split plus `1.15×` weakness penalty still over-reward high-AST/high-efficiency floor raisers relative to tough-shot-making championship primary scorers?
4. **Playoff Opponent / Series Strength:** Should championship and playoff credits adjust for opponent quality (e.g., opponent SRS / 50-win teams beaten), or does that introduce noisy team-level attribution?
5. **Double-Counting Check:** Do `Ability` (which already weights Playoffs `58%`) and `Honors` (`FMVP + Champ Role + Dynasty + Finals Runs + MVP`) double-count team success too heavily—or is the `60/40` split with role-weighted rings appropriately balanced?
