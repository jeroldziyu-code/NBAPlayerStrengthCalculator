"""All-Time & Post-Merger NBA Player Strength Index (PSI v1.4) Data Pipeline & Scoring Engine.

Major PSI v1.4 Upgrades:
  1. Orthogonal 5 Dimensions & Unit-Variance Standardization: Replaces holistic BPM/WS in Dim 3
     with pure Offensive Impact (OBPM + OWS/48 + RAPTOR Offense) to eliminate defense double-counting,
     adds Usage-Adjusted Offensive Creation inside Scoring, standardizes every dimension to exact
     unit variance (mu=0, sd=1) using exact 5%-trimmed SD (1/0.7894) + MAD*1.4826, and dynamically
     renormalizes pre-1951 missing rebounds.
  2. Orthogonal Playoffs + Bayesian RS-Prior Shrinkage + Zero Pre-1977 Honors Leakage: Uses
     orthogonal Playoff RAPTOR (58% Off / 42% Def) and orthogonal NBA.com PO (OffRtg + PIE),
     Bayesian shrinkage toward each player's own RS prior (0.76*RS_Z), gentler single po_avail
     ((po_mp/480)^0.35), and pure zero-leakage pre-1977 estimated playoffs (est_po=1, 65% RS / 35% Est. PO).
  3. 7-Year Exponential Prime Kernel (0.72) + Smooth Bayesian Consistency: Replaces arbitrary
     Peak-3 + 15-year cliff + hand-tuned flaw constants with a variable-length 7-Yr Prime Kernel
     (40% Ability), 0.92/0.25 symmetric Cumulative (38%), and Smooth Bayesian Consistency
     sum(Aw)/(sum(w)+6.0) (22%) — fair to active mid-prime stars (SGA, Jokic, Luka) while preserving
     late-career accountability (Wizards MJ, post-Achilles Kobe).
  4. Context-Weighted Championships (Solo Carry / Star Duo / Big Three / Ensemble): Removes the
     artificial 0.96 FMVP floor and weights every ring by uncapped playoff value share * Teammate
     Support Context (0.85x-1.15x), auto-classifying every title team archetype.
  5. Per-Season Objective Honors Pool Normalization + All-Star Diminishing Returns + Top-5 Robust Scaling.

Outputs:
  - app/data/psi_database.json (all-time + post-merger interactive database)
  - data/processed/psi_v14_alltime_top100.csv
  - data/processed/psi_v14_postmerger_top100.csv
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
import re
import unicodedata
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from io_utils import atomic_write_bytes, atomic_write_json, atomic_write_text
from official_honors_registry import (
    ABA_ASG_MVP,
    ABA_CHAMPIONS,
    ABA_FINALS_RUNNERS_UP,
    ABA_PLAYOFFS_MVP,
    ALL_STAR_EVENTS,
    CONFERENCE_FINALS_MVP,
    DEFENSIVE_POM,
    EXTRA_2026_AWARD_SHARES,
    EXTRA_2026_MAJOR_AWARDS,
    EXTRA_2026_TEAMS,
    NBA_50TH_TEAM,
    NBA_75TH_TEAM,
    NBA_ASG_MVP,
    NBA_CHAMPIONS,
    NBA_CITIZENSHIP,
    NBA_CUP_ALL_TOURNAMENT,
    NBA_CUP_CHAMPION_TEAMS,
    NBA_CUP_MVP,
    NBA_FINALS_MVP,
    NBA_FINALS_RUNNERS_UP,
    NBA_HUSTLE,
    NBA_SOCIAL_JUSTICE,
    NBA_SPORTSMANSHIP,
    NBA_TEAMMATE,
    POM_CAREER_VERIFIED,
    POW_POST_2020_SUPPLEMENTS,
    ROM_VERIFIED,
)

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
SUMITRO = RAW / "sumitro"
LIVE_STATUS = ROOT / "data" / "processed" / "live_status.json"
LIVE_RS_CSV = RAW / "billmill" / "live_season_rs.csv"
LIVE_PO_CSV = RAW / "billmill" / "live_season_po.csv"
ALIASES_CONFIG = ROOT / "data" / "config" / "player_aliases.json"
AUDIT_REPORT = ROOT / "data" / "processed" / "build_audit_report.json"
RANK_HISTORY_PROC = ROOT / "data" / "processed" / "rank_history.json"
RANK_HISTORY_APP = ROOT / "app" / "data" / "rank_history.json"
OUT_JSON = ROOT / "app" / "data" / "psi_database.json"
OUT_MANIFEST = ROOT / "app" / "data" / "manifest.json"
OUT_CHUNKS_DIR = ROOT / "app" / "data" / "chunks"
OUT_CSV_ALL = ROOT / "data" / "processed" / "psi_v14_alltime_top100.csv"
OUT_CSV_PM = ROOT / "data" / "processed" / "psi_v14_postmerger_top100.csv"

MAX_COMPLETED_SEASON = 2026

SEASON_GAMES = {
    1947: 60, 1948: 48, 1949: 60, 1950: 68, 1951: 68, 1952: 66, 1953: 70,
    1954: 72, 1955: 72, 1956: 72, 1957: 72, 1958: 72, 1959: 72, 1960: 75,
    1961: 79, 1962: 80, 1963: 80, 1964: 80, 1965: 80, 1966: 80, 1967: 81,
    1999: 50, 2012: 66, 2020: 72, 2021: 72,
}

def _load_alias_config() -> tuple[dict[str, str], set[str]]:
    if ALIASES_CONFIG.exists():
        cfg = json.loads(ALIASES_CONFIG.read_text(encoding="utf-8"))
        return dict(cfg.get("aliases", {})), set(cfg.get("non_player_honors", []))
    return {}, set()


NAME_ALIASES, NON_PLAYER_HONORS = _load_alias_config()

TEAM_ALIAS = {
    "CHH": "CHA", "CHO": "CHA", "NOH": "NOP", "NOK": "NOP",
    "NJN": "BKN", "BRK": "BKN", "NYN": "BKN", "NYA": "BKN", "NJA": "BKN",
    "WSB": "WAS", "CAP": "WAS", "BAL": "WAS", "CHZ": "WAS", "CHP": "WAS",
    "VAN": "MEM", "SDC": "LAC", "BUF": "LAC",
    "KCK": "SAC", "KCO": "SAC", "CIN": "SAC", "ROC": "SAC",
    "NOJ": "UTA", "SEA": "OKC", "PHO": "PHX",
    "MNL": "LAL", "SYR": "PHI", "SFW": "GSW", "PHW": "GSW", "FTW": "DET",
    "STL": "ATL", "MLH": "ATL", "TRI": "ATL", "SDR": "HOU",
    "DNA": "DEN", "DNR": "DEN", "INA": "IND", "SAA": "SAS", "DLC": "SAS", "TEX": "SAS",
}

FRANCHISES_META = [
    {"id": "ATL", "name": "Atlanta Hawks", "lineage": "ATL / STL / MLH / TRI", "conference": "E"},
    {"id": "BOS", "name": "Boston Celtics", "lineage": "BOS", "conference": "E"},
    {"id": "BKN", "name": "Brooklyn Nets", "lineage": "BKN / NJN / NYA (ABA)", "conference": "E"},
    {"id": "CHA", "name": "Charlotte Hornets", "lineage": "CHA / CHH / CHO", "conference": "E"},
    {"id": "CHI", "name": "Chicago Bulls", "lineage": "CHI", "conference": "E"},
    {"id": "CLE", "name": "Cleveland Cavaliers", "lineage": "CLE", "conference": "E"},
    {"id": "DAL", "name": "Dallas Mavericks", "lineage": "DAL", "conference": "W"},
    {"id": "DEN", "name": "Denver Nuggets", "lineage": "DEN / DNA / DNR (ABA)", "conference": "W"},
    {"id": "DET", "name": "Detroit Pistons", "lineage": "DET / FTW", "conference": "E"},
    {"id": "GSW", "name": "Golden State Warriors", "lineage": "GSW / SFW / PHW", "conference": "W"},
    {"id": "HOU", "name": "Houston Rockets", "lineage": "HOU / SDR", "conference": "W"},
    {"id": "IND", "name": "Indiana Pacers", "lineage": "IND / INA (ABA)", "conference": "E"},
    {"id": "LAC", "name": "LA Clippers", "lineage": "LAC / SDC / BUF", "conference": "W"},
    {"id": "LAL", "name": "Los Angeles Lakers", "lineage": "LAL / MNL", "conference": "W"},
    {"id": "MEM", "name": "Memphis Grizzlies", "lineage": "MEM / VAN", "conference": "W"},
    {"id": "MIA", "name": "Miami Heat", "lineage": "MIA", "conference": "E"},
    {"id": "MIL", "name": "Milwaukee Bucks", "lineage": "MIL", "conference": "E"},
    {"id": "MIN", "name": "Minnesota Timberwolves", "lineage": "MIN", "conference": "W"},
    {"id": "NOP", "name": "New Orleans Pelicans", "lineage": "NOP / NOH / NOK", "conference": "W"},
    {"id": "NYK", "name": "New York Knicks", "lineage": "NYK", "conference": "E"},
    {"id": "OKC", "name": "Oklahoma City Thunder", "lineage": "OKC / SEA SuperSonics", "conference": "W"},
    {"id": "ORL", "name": "Orlando Magic", "lineage": "ORL", "conference": "E"},
    {"id": "PHI", "name": "Philadelphia 76ers", "lineage": "PHI / SYR Nationals", "conference": "E"},
    {"id": "PHX", "name": "Phoenix Suns", "lineage": "PHX", "conference": "W"},
    {"id": "POR", "name": "Portland Trail Blazers", "lineage": "POR", "conference": "W"},
    {"id": "SAC", "name": "Sacramento Kings", "lineage": "SAC / KCK / CIN / ROC", "conference": "W"},
    {"id": "SAS", "name": "San Antonio Spurs", "lineage": "SAS / SAA / DLC (ABA)", "conference": "W"},
    {"id": "TOR", "name": "Toronto Raptors", "lineage": "TOR", "conference": "E"},
    {"id": "UTA", "name": "Utah Jazz", "lineage": "UTA / NOJ", "conference": "W"},
    {"id": "WAS", "name": "Washington Wizards", "lineage": "WAS / WSB / BAL Bullets", "conference": "E"},
]

for _f_meta in FRANCHISES_META:
    _fid = _f_meta["id"]
    _f_meta["codes"] = sorted({_fid} | {old for old, canon in TEAM_ALIAS.items() if canon == _fid})

# Era Phase IDs:
#   0 = Modern NBA (1977-2026)
#   1 = Early ABA (1968-1971)
#   2 = Mature ABA (1972-1976)
#   3 = Pioneer / Pre-Shot-Clock BAA/NBA (1947-1954)
#   4 = 8-Team Classic NBA (1955-1966)
#   5 = Expansion / Split-League NBA (1967-1976)
DEFAULT_WEIGHTS = {
    "ability_share": 0.60,
    "honors_share": 0.40,
    "rs_share": 0.42,
    "po_share": 0.58,
    "peak_share": 0.40,           # 7-Year Exponential Prime Kernel (0.72 decay = 24.0% of PSI)
    "cum_share": 0.38,            # Full-Career Cumulative Longevity (0.92 decay = 22.8% of PSI)
    "mean_share": 0.22,           # Smooth Bayesian Consistency (sum(Aw)/(sum(w)+6) = 13.2% of PSI)
    "prime_decay": 0.72,          # Variable-length 7-yr prime kernel decay
    "cum_decay": 0.92,            # Slow-decay career accumulation curve
    "bayes_prior": 6.0,           # Smooth Bayesian prior seasons (replaces hard 15-yr cliff!)
    "active_aging_tax": 0.0,      # Optional simulated aging-curve tax (0% default = strict earned-only)
    "weakness_mult": 1.15,
    "norm_mode": "robust",        # 'robust' (Top-5 Anchor + soft tail) | 'linear' (classic /max)
    # Live 5-Dimension Skill Weights (Orthogonal 63% Off / 37% Def+Reb — empirically matched to EPM/DARKO variance!)
    "dim_scoring": 0.28,
    "dim_defense": 0.26,
    "dim_playmaking": 0.14,
    "dim_off_impact": 0.21,
    "dim_rebounding": 0.11,
    # 6-Phase Pure Era Competition Strength Multipliers (paired with Per-Season Objective Award Availability!)
    "aba_ability_early": 0.72,
    "aba_ability_late": 0.86,
    "aba_honors_early": 0.60,
    "aba_honors_late": 0.74,
    "nba_ability_pioneer": 0.68,
    "nba_ability_classic": 0.84,
    "nba_ability_expansion": 0.92,
    "nba_honors_pioneer": 0.63,
    "nba_honors_classic": 0.77,
    "nba_honors_expansion": 0.85,
    "honors": {
        "fmvp": 12.0,
        "champ_role": 10.0,
        "dynasty_bonus": 10.0,      # Role-weighted repeat (+15%) & 3-peat (+30%, capped) same-franchise bonus
        "finals_app": 2.5,          # Role-weighted Finals runner-up appearance (non-champions only)
        "cfmvp": 3.0,
        "mvp": 10.0,
        "mvp_share_rem": 2.5,       # Non-winning MVP voting shares (default ON)
        "dpoy": 5.5,
        "dpoy_share_rem": 1.2,      # Non-winning DPOY voting shares (default ON)
        "roy": 2.5,
        "smoy": 2.0,
        "mip": 1.5,
        "clutch_poy": 1.5,
        "cup_mvp": 1.5,
        "cup_champ": 0.5,
        "all_nba_1": 5.0,
        "all_nba_2": 3.0,
        "all_nba_3": 1.5,
        "all_def_1": 2.5,
        "all_def_2": 1.25,
        "all_star": 1.0,
        "asg_mvp": 1.0,
        "all_rookie_1": 0.8,
        "all_rookie_2": 0.4,
        "cup_all_tourn": 0.5,
        "scoring_title": 2.0,
        "ast_title": 1.5,
        "reb_title": 1.5,
        "stl_title": 1.0,
        "blk_title": 1.0,
        "pct_title": 0.4,
        "pom_pre01": 0.90,
        "pom_post01": 0.60,
        "dpom": 0.35,
        "pow_pre01": 0.24,
        "pow_post01": 0.15,
        "rom_pre01": 0.20,
        "rom_post01": 0.12,
        "hustle": 0.50,
        "teammate": 0.30,
        "sportsmanship": 0.30,
        "citizenship": 0.20,
        "social_justice": 0.20,
        "asg_event": 0.15,
        "nba_75": 0.0,
        "nba_50": 0.0,
        "hof": 0.0,
    },
}


_ASCII_TRANSLIT = str.maketrans({
    "ı": "i", "İ": "I", "ğ": "g", "Ğ": "G",
    "ł": "l", "Ł": "L", "đ": "d", "Đ": "D",
    "ø": "o", "Ø": "O", "ß": "ss", "æ": "ae", "Æ": "AE", "œ": "oe", "Œ": "OE",
})


def norm_name(s: str) -> str:
    if not s:
        return ""
    s = s.translate(_ASCII_TRANSLIT)
    s = unicodedata.normalize("NFKD", s)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("*", "").replace("'", "").replace("’", "")
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    # Collapse adjacent single-letter initials: "a j green" -> "aj green", "c j mccollum" -> "cj mccollum"
    while True:
        collapsed = re.sub(r"\b([a-z])\s+([a-z])\b", r"\1\2", s)
        if collapsed == s:
            break
        s = collapsed
    return NAME_ALIASES.get(s, s)


def fval(x, default=None):
    if x is None:
        return default
    s = str(x).strip()
    if s == "" or s.upper() in {"NA", "NAN", "NONE"}:
        return default
    try:
        v = float(s)
        return default if math.isnan(v) or math.isinf(v) else v
    except ValueError:
        return default


def ival(x, default=0):
    v = fval(x, None)
    return int(round(v)) if v is not None else default


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def weighted_mean_std(pairs: list[tuple[float, float]]) -> tuple[float, float]:
    if not pairs:
        return 0.0, 1.0
    total_w = sum(w for _, w in pairs)
    if total_w <= 0:
        return 0.0, 1.0
    mean = sum(v * w for v, w in pairs) / total_w
    var = sum(w * (v - mean) ** 2 for v, w in pairs) / total_w
    std = math.sqrt(var) if var > 1e-9 else 1.0
    return mean, std


def weighted_median(pairs: list[tuple[float, float]]) -> float:
    if not pairs:
        return 0.0
    s = sorted(pairs, key=lambda x: x[0])
    half = sum(w for _, w in s) * 0.5
    acc = 0.0
    for v, w in s:
        acc += w
        if acc >= half:
            return v
    return s[-1][0]


def robust_weighted_mean_std(pairs: list[tuple[float, float]], trim: float = 0.05) -> tuple[float, float]:
    """Robust minutes-weighted mean & scale using exact 5%-trimmed SD (1/0.7894) blended with weighted MAD*1.4826."""
    if len(pairs) < 12:
        return weighted_mean_std(pairs)
    s = sorted(pairs, key=lambda x: x[0])
    k = max(1, int(len(s) * trim))
    core = s[k:-k] if len(s) - 2 * k >= 8 else s
    mean, trim_sd = weighted_mean_std(core)
    # Exact 5% two-sided normal truncated SD is 0.7894 (not 0.86!)
    sd_trim = trim_sd / 0.7894
    med = weighted_median(pairs)
    mad = weighted_median([(abs(v - med), w) for v, w in pairs]) * 1.4826
    sd = 0.50 * sd_trim + 0.50 * mad if mad > 1e-4 else sd_trim
    return mean, (sd if sd > 1e-6 else 1.0)


def robust_scale_value(v: float, anchor: float, mode: str = "robust") -> float:
    """Outlier-resistant 0-100 scale: linear up to Top-5 Anchor -> 90, smooth tanh ceiling 90->100."""
    if anchor <= 1e-9:
        return 0.0
    if mode == "linear":
        return (v / anchor) * 100.0
    if v <= anchor:
        return 90.0 * (v / anchor)
    return 90.0 + 10.0 * math.tanh((v - anchor) / (0.35 * anchor))


def zscore(v: float | None, mean: float, std: float, cap: float = 5.5) -> float:
    if v is None:
        return 0.0
    return clamp((v - mean) / (std if std > 1e-9 else 1.0), -cap, cap)


def is_multi_team(tm: str) -> bool:
    t = (tm or "").upper()
    return t == "TOT" or bool(re.match(r"^\d+TM$", t))


def read_csv_rows(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def pos_group(pos: str) -> str:
    p = (pos or "").upper()
    if p.startswith("C"):
        return "C"
    if p.startswith("PG") or p.startswith("SG") or p == "G":
        return "G"
    return "F"


def era_phase_id(lg: str, season: int) -> int:
    if lg == "ABA":
        return 1 if season <= 1971 else 2
    if season <= 1954:
        return 3  # Pioneer / Pre-Shot-Clock BAA/NBA
    if season <= 1966:
        return 4  # 8-Team Classic NBA
    if season <= 1976:
        return 5  # Expansion / Split-League NBA
    return 0      # Modern Post-Merger NBA (1977-2026)


def ability_phase_mult(ph: int, w: dict) -> float:
    if ph == 0: return 1.0
    if ph == 1: return w["aba_ability_early"]
    if ph == 2: return w["aba_ability_late"]
    if ph == 3: return w["nba_ability_pioneer"]
    if ph == 4: return w["nba_ability_classic"]
    if ph == 5: return w["nba_ability_expansion"]
    return 1.0


def honors_phase_mult(ph: int, w: dict) -> float:
    if ph == 0: return 1.0
    if ph == 1: return w["aba_honors_early"]
    if ph == 2: return w["aba_honors_late"]
    if ph == 3: return w["nba_honors_pioneer"]
    if ph == 4: return w["nba_honors_classic"]
    if ph == 5: return w["nba_honors_expansion"]
    return 1.0


def build_name_resolver(career_info: dict[str, dict]):
    by_norm: dict[str, list[str]] = defaultdict(list)
    for pid, info in career_info.items():
        n = norm_name(info["player"])
        by_norm[n].append(pid)
        base = re.sub(r"\b(jr|sr|ii|iii|iv)\b$", "", n).strip()
        if base and base != n:
            by_norm[base + "__nosuf"].append(pid)

    def resolve(name: str, season: int | None = None) -> str | None:
        n = norm_name(name)
        cands = by_norm.get(n)
        if not cands:
            base = re.sub(r"\b(jr|sr|ii|iii|iv)\b$", "", n).strip()
            cands = by_norm.get(base) or by_norm.get(base + "__nosuf")
        if not cands:
            return None
        if len(cands) == 1:
            return cands[0]
        if season is not None:
            in_range = [
                pid for pid in cands
                if (career_info[pid]["from"] - 1) <= season <= (career_info[pid]["to"] + 1)
            ]
            if len(in_range) == 1:
                return in_range[0]
            if in_range:
                cands = in_range
        cands.sort(
            key=lambda pid: (
                career_info[pid]["to"] >= 1977,
                career_info[pid]["to"] - career_info[pid]["from"],
            ),
            reverse=True,
        )
        return cands[0]

    return resolve


def main(staging_status_path: Path | None = None, with_monolith: bool = False):
    print("1/8 Loading Sumitro Datta BBR CSVs (All-Time 1947-2026)...", flush=True)
    career_rows = read_csv_rows(SUMITRO / "Player Career Info.csv")
    career_info: dict[str, dict] = {}
    for r in career_rows:
        pid = r["player_id"].strip()
        career_info[pid] = {
            "player_id": pid,
            "player": r["player"].strip(),
            "pos": r.get("pos", "").strip() or "G/F",
            "from": ival(r.get("from"), 0),
            "to": ival(r.get("to"), 0),
            "hof": str(r.get("hof", "")).strip().upper() == "TRUE",
        }
    _raw_resolve = build_name_resolver(career_info)
    unresolved_by_source: dict[str, list[dict]] = defaultdict(list)

    def resolve_pid(name: str, season: int | None = None, source: str = "other") -> str | None:
        if not name or not str(name).strip():
            return None
        pid = _raw_resolve(name, season)
        if pid is None:
            n = norm_name(name)
            if n and n not in NON_PLAYER_HONORS:
                unresolved_by_source[source].append({"name": str(name).strip(), "norm": n, "season": season})
        return pid

    # Load Team Summaries
    team_rows = read_csv_rows(SUMITRO / "Team Summaries.csv")
    lg_meta: dict[tuple[str, int], dict] = {}
    team_meta: dict[tuple[str, int, str], dict] = {}
    pace_acc = defaultdict(list)
    ts_acc = defaultdict(list)
    drtg_acc = defaultdict(list)
    for r in team_rows:
        lg = r["lg"].strip()
        season = ival(r["season"])
        if season <= 0 or season > MAX_COMPLETED_SEASON:
            continue
        abbr = r["abbreviation"].strip()
        p = fval(r.get("pace"))
        ts = fval(r.get("ts_percent"))
        dr = fval(r.get("d_rtg"))
        if not abbr or abbr == "NA":
            if p: pace_acc[(lg, season)].append(p)
            if ts: ts_acc[(lg, season)].append(ts)
            if dr: drtg_acc[(lg, season)].append(dr)
            continue
        team_meta[(lg, season, abbr)] = {
            "playoffs": str(r.get("playoffs", "")).strip().upper() == "TRUE",
            "w": ival(r.get("w"), 0),
            "l": ival(r.get("l"), 0),
            "pace": p,
            "ts": ts,
            "drtg": dr,
        }
        if p: pace_acc[(lg, season)].append(p)
        if ts: ts_acc[(lg, season)].append(ts)
        if dr: drtg_acc[(lg, season)].append(dr)

    for key in set(pace_acc) | set(ts_acc) | set(drtg_acc):
        lg_meta[key] = {
            "pace": sum(pace_acc[key]) / len(pace_acc[key]) if pace_acc[key] else 95.0,
            "ts": sum(ts_acc[key]) / len(ts_acc[key]) if ts_acc[key] else 0.500,
            "drtg": sum(drtg_acc[key]) / len(drtg_acc[key]) if drtg_acc[key] else 98.0,
        }

    print("2/8 Indexing ALL NBA/ABA/BAA regular seasons (1947-2026)...", flush=True)

    def load_season_table(filename: str) -> tuple[dict, dict]:
        rows = read_csv_rows(SUMITRO / filename)
        grouped = defaultdict(list)
        for r in rows:
            season = ival(r.get("season"))
            if season <= 0 or season > MAX_COMPLETED_SEASON:
                continue
            pid = r["player_id"].strip()
            lg = r["lg"].strip()
            grouped[(pid, lg, season)].append(r)
        picked = {}
        teams_map = {}
        for k, lst in grouped.items():
            singles = [x for x in lst if not is_multi_team(x.get("team", ""))]
            singles.sort(key=lambda x: fval(x.get("mp"), 0.0) or 0.0, reverse=True)
            tms = [x["team"].strip() for x in singles if x.get("team", "").strip()]
            teams_map[k] = tms
            tot = [x for x in lst if is_multi_team(x.get("team", ""))]
            picked[k] = tot[0] if tot else lst[0]
        return picked, teams_map

    adv_map, teams_by_season = load_season_table("Advanced.csv")
    p100_map, _ = load_season_table("Per 100 Poss.csv")
    tot_map, _ = load_season_table("Player Totals.csv")
    pg_map, _ = load_season_table("Player Per Game.csv")

    all_pids: set[str] = set()
    post_merger_pids: set[str] = set()
    for (pid, lg, season), row in adv_map.items():
        if ival(row.get("g"), 0) <= 0:
            continue
        all_pids.add(pid)
        if lg == "NBA" and 1977 <= season <= MAX_COMPLETED_SEASON:
            post_merger_pids.add(pid)
    print(f"   All-Time universe (1947-2026): {len(all_pids):,} players | Post-Merger (1977-2026): {len(post_merger_pids):,}", flush=True)

    # -----------------------------------------------------------------------
    # 3. Era-Adjusted Regular Season 5-Dimension Z-Scores (1947-2026) + RAPTOR RS Gravity Blend (1977-2022)
    # -----------------------------------------------------------------------
    print("3/8 Computing era-adjusted Regular Season 5-dimension Z-scores (with 1977-2022 RAPTOR RS blend)...", flush=True)

    # Load pure Regular Season RAPTOR (orthogonal Offense + Defense, 1977-2022)
    raptor_rs_acc: dict[tuple[str, int], list[tuple[float, float, float]]] = defaultdict(list)
    raptor_csv = RAW / "raptor" / "historical_RAPTOR_by_team.csv"
    if raptor_csv.exists():
        for row in read_csv_rows(raptor_csv):
            if row.get("season_type") != "RS":
                continue
            s_yr = ival(row.get("season"), 0)
            pid_r = (row.get("player_id") or "").strip()
            mp_r = fval(row.get("mp"), 0.0) or 0.0
            roff = fval(row.get("raptor_offense"))
            rdef = fval(row.get("raptor_defense"))
            if pid_r and s_yr >= 1977 and mp_r > 0 and roff is not None and rdef is not None:
                raptor_rs_acc[(pid_r, s_yr)].append((roff, rdef, mp_r))
    raptor_rs_map: dict[tuple[str, int], tuple[float, float]] = {}
    for k_r, lst_r in raptor_rs_acc.items():
        w_tot = sum(m for _, _, m in lst_r) or 1.0
        raptor_rs_map[k_r] = (
            sum(o * m for o, _, m in lst_r) / w_tot,
            sum(d * m for _, d, m in lst_r) / w_tot,
        )

    by_lg_season: dict[tuple[str, int], list[tuple[str, dict]]] = defaultdict(list)
    for (pid, lg, season), adv in adv_map.items():
        g = ival(adv.get("g"), 0)
        if g <= 0:
            continue
        p100 = p100_map.get((pid, lg, season), {})
        tot = tot_map.get((pid, lg, season), {})
        pg = pg_map.get((pid, lg, season), {})
        meta = lg_meta.get((lg, season), {"pace": 95.0, "ts": 0.500, "drtg": 98.0})
        lg_pace = meta["pace"]
        lg_ts = meta["ts"]
        g_sched = SEASON_GAMES.get(season, 82)

        pts_tot = fval(tot.get("pts"), 0.0) or 0.0
        fga_tot = fval(tot.get("fga"), 0.0) or 0.0
        mp = fval(adv.get("mp"))
        if mp is None or mp <= 0:
            # Pre-1952 missing minutes fallback (e.g., Mikan 1949-51): estimate from FGA/game
            fga_pg = fga_tot / max(g, 1)
            est_mpg = clamp(10.0 + 1.55 * fga_pg, 8.0, 41.0)
            mp = g * est_mpg

        pts100 = fval(p100.get("pts_per_100_poss"))
        if pts100 is not None:
            pts75 = pts100 * 0.75
        else:
            pts75 = (pts_tot / mp) * (48.0 * 75.0 / max(lg_pace, 72.0)) if mp > 0 else 0.0

        ts_pct = fval(adv.get("ts_percent"))
        rts = (ts_pct - lg_ts) if ts_pct is not None else 0.0

        dbpm = fval(adv.get("dbpm"))
        dws = fval(adv.get("dws"), 0.0) or 0.0
        dws48 = (dws / mp * 48.0) if mp > 0 else 0.0
        stl_pct = fval(adv.get("stl_percent"))
        blk_pct = fval(adv.get("blk_percent"))

        tms = teams_by_season.get((pid, lg, season), [])
        tm_drtgs = [
            team_meta[(lg, season, t)]["drtg"]
            for t in tms
            if (lg, season, t) in team_meta and team_meta[(lg, season, t)]["drtg"]
        ]
        # Weight team relative DRtg by player's defensive minutes share (so Russell playing 44 MPG owns Boston's defense, bench players don't)
        mp_share = clamp((mp / max(g_sched * 48.0, 1.0)) / 0.70, 0.15, 1.0)
        team_def_rel = ((meta["drtg"] - (sum(tm_drtgs) / len(tm_drtgs))) * mp_share) if tm_drtgs else 0.0

        ast_tot = fval(tot.get("ast"), 0.0) or 0.0
        tov_tot = fval(tot.get("tov"))
        ast_pct = fval(adv.get("ast_percent"))
        if ast_pct is None:
            # Pace-adjusted AST/75 proxy for pre-1965 seasons (Cousy, Oscar, West)
            ast_pct = (ast_tot / mp) * (48.0 * 75.0 / max(lg_pace, 72.0)) if mp > 0 else 0.0
        tov_pct = fval(adv.get("tov_percent"))
        ast_tov = (ast_tot / (tov_tot + 12.0)) if (tov_tot is not None) else None

        obpm = fval(adv.get("obpm"))
        bpm = fval(adv.get("bpm"))
        ows = fval(adv.get("ows"), 0.0) or 0.0
        ows48 = (ows / mp * 48.0) if mp > 0 else 0.0
        ws = fval(adv.get("ws"), 0.0) or 0.0
        ws48 = fval(adv.get("ws_48"))
        if ws48 is None:
            ws48 = (ws / mp * 48.0) if mp > 0 else 0.0
        per = fval(adv.get("per"))
        if per is None:
            per = ws48 * 100.0
        fta_tot = fval(tot.get("fta"), 0.0) or 0.0
        usg = fval(adv.get("usg_percent"))
        if usg is None:
            # Pre-1968 usage proxy from pace-normalized FGA + 0.44*FTA per 36 min
            usg = ((fga_tot + 0.44 * fta_tot) / mp) * (36.0 * 95.0 / max(lg_pace, 72.0)) if mp > 0 else 18.0

        orb_pct = fval(adv.get("orb_percent"))
        drb_pct = fval(adv.get("drb_percent"))
        trb_tot = fval(tot.get("trb"))
        trb_pct = fval(adv.get("trb_percent"))
        if trb_pct is None and trb_tot is not None and trb_tot > 0:
            # Pace-adjusted TRB/75 proxy for 1951-1970 seasons (Bill Russell, Wilt Chamberlain!)
            trb_pct = (trb_tot / mp) * (48.0 * 75.0 / max(lg_pace, 72.0)) if mp > 0 else 0.0

        raw_tm = adv.get("team", "").strip()
        disp_tm = "/".join(tms) if (is_multi_team(raw_tm) and tms) else raw_tm
        rap_pair = raptor_rs_map.get((pid, season)) if lg == "NBA" else None
        gs_raw = fval(adv.get("gs"), None)
        gs_val = int(round(gs_raw)) if gs_raw is not None else None
        season_pos = adv.get("pos", "").strip() or career_info.get(pid, {}).get("pos", "G/F")
        rec = {
            "pid": pid, "lg": lg, "season": season,
            "team": disp_tm,
            "teams": tms or [raw_tm],
            "pos": season_pos,
            "age": ival(adv.get("age"), 0),
            "g": g, "gs": gs_val, "mp": mp,
            "ppg": fval(pg.get("pts_per_game"), pts_tot / g if g else 0.0) or 0.0,
            "rpg": fval(pg.get("trb_per_game"), (trb_tot / g) if (trb_tot is not None and g) else 0.0) or 0.0,
            "apg": fval(pg.get("ast_per_game"), ast_tot / g if g else 0.0) or 0.0,
            "ts": ts_pct if ts_pct is not None else lg_ts,
            "rts": rts,
            "pts75": pts75,
            "usg": usg,
            "dbpm": dbpm, "dws48": dws48, "stl_pct": stl_pct, "blk_pct": blk_pct,
            "team_def_rel": team_def_rel,
            "ast_pct": ast_pct, "ast_tov": ast_tov, "tov_pct": tov_pct,
            "obpm": obpm, "ows48": ows48,
            "bpm": bpm, "ws48": ws48, "ws": ws, "per": per,
            "raptor_off": rap_pair[0] if rap_pair else None,
            "raptor_def": rap_pair[1] if rap_pair else None,
            "orb_pct": orb_pct, "drb_pct": drb_pct, "trb_pct": trb_pct,
            "pts_tot": pts_tot, "trb_tot": trb_tot, "ast_tot": ast_tot,
            "stl_tot": fval(tot.get("stl")), "blk_tot": fval(tot.get("blk")),
            "fgm": fval(tot.get("fg"), 0.0) or 0.0, "fga": fga_tot,
            "x3pm": fval(tot.get("x3p"), 0.0) or 0.0, "x3pa": fval(tot.get("x3pa"), 0.0) or 0.0,
            "ftm": fval(tot.get("ft"), 0.0) or 0.0, "fta": fta_tot,
        }
        by_lg_season[(lg, season)].append((pid, rec))

    rs_season_scores: dict[tuple[str, str, int], dict] = {}
    for (lg, season), items in by_lg_season.items():
        g_sched = SEASON_GAMES.get(season, 82)
        min_qual = 350.0 * (g_sched / 82.0)
        qual = [rec for _, rec in items if rec["mp"] >= min_qual]
        if len(qual) < 16:
            qual = [rec for _, rec in items if rec["mp"] >= 100.0] or [rec for _, rec in items]

        def stats_of(field, subset=None):
            src = subset if subset is not None else qual
            pairs = [(r[field], r["mp"]) for r in src if r[field] is not None]
            return robust_weighted_mean_std(pairs) if len(pairs) >= 6 else (0.0, 1.0)

        ms = {
            f: stats_of(f)
            for f in [
                "pts75", "rts", "usg", "dbpm", "dws48", "stl_pct", "blk_pct",
                "team_def_rel", "ast_pct", "ast_tov", "tov_pct",
                "obpm", "ows48", "per", "raptor_off", "raptor_def",
                "orb_pct", "drb_pct", "trb_pct",
            ]
        }
        qual_by_pg = defaultdict(list)
        for r in qual:
            qual_by_pg[pos_group(r["pos"])].append(r)
        ms_pg = {}
        for pg_key in ("G", "F", "C"):
            sub = qual_by_pg[pg_key] if len(qual_by_pg[pg_key]) >= 8 else qual
            ms_pg[pg_key] = {
                f: stats_of(f, sub)
                for f in ["dbpm", "stl_pct", "blk_pct", "ast_pct", "ast_tov", "orb_pct", "drb_pct", "trb_pct"]
            }

        has_bpm = sum(1 for r in qual if r["obpm"] is not None) > len(qual) * 0.5
        has_raptor = sum(1 for r in qual if r["raptor_off"] is not None) > len(qual) * 0.5
        has_tov = sum(1 for r in qual if r["tov_pct"] is not None) > len(qual) * 0.5
        has_orb = sum(1 for r in qual if r["orb_pct"] is not None) > len(qual) * 0.5
        has_trb = sum(1 for r in qual if r["trb_pct"] is not None) > len(qual) * 0.5
        has_drtg = sum(1 for r in qual if r["team_def_rel"] != 0.0) > len(qual) * 0.4
        has_reb = has_orb or has_trb

        # Step 3a: Compute 5 raw orthogonal dimensions per player
        raw_dims_by_pid = {}
        dim_qual_pairs: list[list[tuple[float, float]]] = [[] for _ in range(5)]
        for pid, r in items:
            pgk = pos_group(r["pos"])
            mpg = ms_pg[pgk]

            def z_blend(field):
                return 0.50 * zscore(r[field], *ms[field]) + 0.50 * zscore(r[field], *mpg[field])

            # Dim 0: Scoring & Usage-Adjusted Shot Creation (rewards high burden ONLY when efficient!)
            z_pts75 = zscore(r["pts75"], *ms["pts75"])
            z_rts = zscore(r["rts"], *ms["rts"])
            z_usg = zscore(r["usg"], *ms["usg"])
            inter = 0.10 * z_pts75 * z_rts if z_pts75 > 0 else 0.0
            usg_load = (0.16 * max(0.0, z_usg) * (1.0 + 0.25 * clamp(z_rts, 0.0, 2.5))) if r["rts"] >= -0.005 else 0.0
            d_scoring = 0.52 * z_pts75 + 0.40 * z_rts + inter + usg_load

            # Dim 1: Defense (pure defensive inputs — zero overlap with Dim 3!)
            if has_bpm:
                box_def = (
                    0.40 * z_blend("dbpm")
                    + 0.32 * zscore(r["dws48"], *ms["dws48"])
                    + 0.14 * z_blend("stl_pct")
                    + 0.14 * z_blend("blk_pct")
                )
                if has_raptor and r["raptor_def"] is not None:
                    d_defense = 0.75 * box_def + 0.25 * zscore(r["raptor_def"], *ms["raptor_def"])
                else:
                    d_defense = box_def
            elif has_drtg:
                d_defense = (
                    0.56 * zscore(r["dws48"], *ms["dws48"])
                    + 0.44 * zscore(r["team_def_rel"], *ms["team_def_rel"])
                )
            else:
                d_defense = zscore(r["dws48"], *ms["dws48"])

            # Dim 2: Playmaking & Ball Care
            if has_tov:
                d_playmaking = (
                    0.58 * z_blend("ast_pct")
                    + 0.27 * z_blend("ast_tov")
                    + 0.15 * (-zscore(r["tov_pct"], *ms["tov_pct"]))
                )
            else:
                d_playmaking = z_blend("ast_pct")

            # Dim 3: Offensive Impact (100% orthogonal to Defense: OBPM + OWS/48 + RAPTOR Offense!)
            if has_bpm:
                box_off = 0.55 * zscore(r["obpm"], *ms["obpm"]) + 0.45 * zscore(r["ows48"], *ms["ows48"])
                if has_raptor and r["raptor_off"] is not None:
                    d_off_imp = 0.70 * box_off + 0.30 * zscore(r["raptor_off"], *ms["raptor_off"])
                else:
                    d_off_imp = box_off
            else:
                d_off_imp = 0.78 * zscore(r["ows48"], *ms["ows48"]) + 0.22 * zscore(r["per"], *ms["per"])

            # Dim 4: Rebounding (None if pre-1951 unrecorded so weight renormalizes dynamically!)
            if has_orb:
                d_rebounding = 0.45 * z_blend("orb_pct") + 0.55 * z_blend("drb_pct")
            elif has_trb:
                d_rebounding = z_blend("trb_pct")
            else:
                d_rebounding = None

            raw_dims_by_pid[pid] = (d_scoring, d_defense, d_playmaking, d_off_imp, d_rebounding)
            if r["mp"] >= min_qual:
                for k_d, dv in enumerate(raw_dims_by_pid[pid]):
                    if dv is not None:
                        dim_qual_pairs[k_d].append((dv, r["mp"]))

        # Step 3b: Standardize EVERY dimension to exact unit variance (mu=0, sd=1) so nominal weights == effective weights!
        dim_ms = [robust_weighted_mean_std(dim_qual_pairs[k_d]) if dim_qual_pairs[k_d] else (0.0, 1.0) for k_d in range(5)]
        w_dims = (
            DEFAULT_WEIGHTS["dim_scoring"],
            DEFAULT_WEIGHTS["dim_defense"],
            DEFAULT_WEIGHTS["dim_playmaking"],
            DEFAULT_WEIGHTS["dim_off_impact"],
            DEFAULT_WEIGHTS["dim_rebounding"],
        )
        wm = DEFAULT_WEIGHTS["weakness_mult"]
        raw_pairs = []
        unit_dims_by_pid = {}
        rs_raw_by_pid = {}
        for pid, r in items:
            rd = raw_dims_by_pid[pid]
            ud = [
                clamp((rd[k_d] - dim_ms[k_d][0]) / dim_ms[k_d][1], -4.5, 5.0) if rd[k_d] is not None else None
                for k_d in range(5)
            ]
            unit_dims_by_pid[pid] = ud
            # Dynamically renormalize weights over available dimensions (pre-1951 missing rebounds!)
            w_avail = sum(w_dims[k_d] for k_d in range(5) if ud[k_d] is not None) or 1.0
            rs_raw = sum(
                (w_dims[k_d] / w_avail) * (ud[k_d] if ud[k_d] >= 0 else ud[k_d] * wm)
                for k_d in range(5)
                if ud[k_d] is not None
            )
            rs_raw_by_pid[pid] = rs_raw
            if r["mp"] >= min_qual:
                raw_pairs.append((rs_raw, r["mp"]))

        rs_mean, rs_std = robust_weighted_mean_std(raw_pairs, trim=0.05)
        for pid, r in items:
            ud = unit_dims_by_pid[pid]
            rs_z = zscore(rs_raw_by_pid[pid], rs_mean, rs_std, cap=5.0)
            rs_avail = min(1.0, math.sqrt(r["mp"] / (2000.0 * (g_sched / 82.0))))
            r["dims"] = tuple(0.0 if v is None else v for v in ud)
            r["dims_opt"] = ud  # preserves None for pre-1951 missing rebounds
            r["rs_z"] = rs_z
            r["rs_avail"] = rs_avail
            r["live_prog"] = 0.0
            rs_season_scores[(pid, lg, season)] = r

    # Track most recent historical per-season position per player for live-season fallback
    last_hist_pos: dict[str, tuple[int, str]] = {}
    for (pid_h, _lg_h, yr_h), rec_h in rs_season_scores.items():
        if rec_h.get("pos"):
            prev_p = last_hist_pos.get(pid_h)
            if prev_p is None or yr_h >= prev_p[0]:
                last_hist_pos[pid_h] = (yr_h, rec_h["pos"])

    # -----------------------------------------------------------------------
    # 3b. Live In-Progress NBA Season Integration (Official stats.nba.com Feed)
    # -----------------------------------------------------------------------
    live_meta: dict = {}
    live_season = 0
    live_prog = 0.0
    has_live_po = False
    live_rs_count = 0
    live_rookies_added = 0

    status_src = staging_status_path if (staging_status_path and staging_status_path.exists()) else LIVE_STATUS
    if status_src.exists() and LIVE_RS_CSV.exists():
        try:
            live_meta = json.loads(status_src.read_text(encoding="utf-8"))
        except Exception:
            live_meta = {}

    if live_meta and LIVE_RS_CSV.exists():
        live_season = int(live_meta.get("live_season", 2027))
        live_prog = float(live_meta.get("season_progress", 0.30))
        has_live_po = bool(live_meta.get("has_live_playoffs", False))
        raw_live_rows = read_csv_rows(LIVE_RS_CSV)
        live_grouped: dict[str, list[dict]] = defaultdict(list)
        for row in raw_live_rows:
            s_yr = ival(row.get("season"), live_season)
            if s_yr <= MAX_COMPLETED_SEASON:
                continue
            gp = ival(row.get("gp"), 0)
            mp = fval(row.get("min"), 0.0) or 0.0
            if gp <= 0 or mp <= 0:
                continue
            pname = (row.get("player_name") or "").strip()
            if not pname:
                continue
            pid = _raw_resolve(pname, s_yr)
            if not pid:
                slug = re.sub(r"[^a-z0-9]+", "", norm_name(pname))
                pid = f"live_{slug}"
                if pid not in career_info:
                    reb_p = fval(row.get("reb_pct"), 0.08) or 0.08
                    ast_p = fval(row.get("ast_pct"), 0.12) or 0.12
                    inf_pos = "C" if (reb_p >= 0.14 and ast_p < 0.16) else ("G" if (ast_p >= 0.20 or reb_p < 0.085) else "F")
                    career_info[pid] = {
                        "player_id": pid,
                        "player": pname,
                        "pos": inf_pos,
                        "from": s_yr,
                        "to": s_yr,
                        "hof": False,
                    }
                    live_rookies_added += 1
            all_pids.add(pid)
            post_merger_pids.add(pid)
            live_grouped[pid].append((s_yr, gp, mp, row))

        live_by_pid: dict[str, dict] = {}
        for pid, stint_list in live_grouped.items():
            s_yr = stint_list[0][0]
            # Sort stints by minutes desc and aggregate multi-team trades cleanly
            stint_list.sort(key=lambda x: x[2], reverse=True)
            gp = sum(x[1] for x in stint_list)
            mp = sum(x[2] for x in stint_list)
            poss = sum((fval(x[3].get("poss"), x[2] * 2.0) or (x[2] * 2.0)) for x in stint_list)
            pts = sum((fval(x[3].get("pts"), 0.0) or 0.0) for x in stint_list)
            reb = sum((fval(x[3].get("reb"), 0.0) or 0.0) for x in stint_list)
            ast = sum((fval(x[3].get("ast"), 0.0) or 0.0) for x in stint_list)
            tov = sum((fval(x[3].get("tov"), 0.0) or 0.0) for x in stint_list)
            stl = sum((fval(x[3].get("stl"), 0.0) or 0.0) for x in stint_list)
            blk = sum((fval(x[3].get("blk"), 0.0) or 0.0) for x in stint_list)
            dws = sum((fval(x[3].get("def_ws"), 0.0) or 0.0) for x in stint_list)

            def wavg_live(col: str, default: float) -> float:
                num = 0.0
                den = 0.0
                for _, _, smp, r_st in stint_list:
                    v = fval(r_st.get(col), None)
                    if v is not None:
                        num += v * smp
                        den += smp
                return (num / den) if den > 0 else default

            tms_uniq = []
            for _, _, _, r_st in stint_list:
                for tok in (r_st.get("team_abbrev") or "NBA").strip().split("/"):
                    t = tok.strip()
                    if t and t not in tms_uniq:
                        tms_uniq.append(t)
            if not tms_uniq:
                tms_uniq = ["NBA"]
            ts_pct = wavg_live("ts_pct", 0.57)
            live_pos = last_hist_pos[pid][1] if pid in last_hist_pos else career_info.get(pid, {}).get("pos", "G/F")

            live_by_pid[pid] = {
                "pid": pid, "lg": "NBA", "season": s_yr,
                "team": "/".join(tms_uniq),
                "teams": tms_uniq,
                "pos": live_pos,
                "age": ival(stint_list[0][3].get("age"), 0),
                "g": gp, "gs": None, "mp": mp,
                "ppg": pts / gp, "rpg": reb / gp, "apg": ast / gp,
                "ts": ts_pct,
                "pts75": (pts / poss * 75.0) if poss > 0 else 0.0,
                "usg": wavg_live("usg_pct", 0.20),
                "off_rtg": wavg_live("off_rating", 114.0),
                "def_rtg": wavg_live("def_rating", 114.0),
                "dws48": (dws / mp * 48.0) if mp > 0 else 0.0,
                "stl75": (stl / poss * 75.0) if poss > 0 else 0.0,
                "blk75": (blk / poss * 75.0) if poss > 0 else 0.0,
                "ast_pct": wavg_live("ast_pct", 0.0),
                "ast_tov": wavg_live("ast_to", ast / (tov + 4.0)) if len(stint_list) == 1 else (ast / (tov + 4.0)),
                "tov_pct": wavg_live("tm_tov_pct", 12.0),
                "pie": wavg_live("pie", 0.08),
                "net_rtg": wavg_live("net_rating", 0.0),
                "orb_pct": wavg_live("oreb_pct", 0.0),
                "drb_pct": wavg_live("dreb_pct", 0.0),
                "bpm": None,
                "ws": 0.0,
                "live_prog": live_prog,
            }

        live_items = list(live_by_pid.values())
        if live_items:
            min_qual_live = max(80.0, 350.0 * live_prog)
            qual_live = [r for r in live_items if r["mp"] >= min_qual_live]
            if len(qual_live) < 30:
                qual_live = [r for r in live_items if r["mp"] >= 30.0] or live_items

            # Minutes-weighted league TS% for current live season
            tot_q_mp = sum(r["mp"] for r in qual_live) or 1.0
            lg_ts_live = sum(r["ts"] * r["mp"] for r in qual_live) / tot_q_mp
            for r in live_items:
                r["rts"] = r["ts"] - lg_ts_live

            def live_stats_of(field, subset=None):
                src = subset if subset is not None else qual_live
                pairs = [(r[field], r["mp"]) for r in src if r[field] is not None]
                return robust_weighted_mean_std(pairs) if len(pairs) >= 6 else (0.0, 1.0)

            lms = {
                f: live_stats_of(f)
                for f in [
                    "pts75", "rts", "usg", "off_rtg", "def_rtg", "dws48", "stl75", "blk75",
                    "ast_pct", "ast_tov", "tov_pct", "pie", "orb_pct", "drb_pct",
                ]
            }
            lqual_pg = defaultdict(list)
            for r in qual_live:
                lqual_pg[pos_group(r["pos"])].append(r)
            lms_pg = {}
            for pg_key in ("G", "F", "C"):
                sub = lqual_pg[pg_key] if len(lqual_pg[pg_key]) >= 8 else qual_live
                lms_pg[pg_key] = {
                    f: live_stats_of(f, sub)
                    for f in ["def_rtg", "stl75", "blk75", "ast_pct", "ast_tov", "orb_pct", "drb_pct"]
                }

            lraw_dims_by_pid = {}
            ldim_qual_pairs: list[list[tuple[float, float]]] = [[] for _ in range(5)]
            for r in live_items:
                pgk = pos_group(r["pos"])
                mpg = lms_pg[pgk]

                def lz_blend(field):
                    return 0.50 * zscore(r[field], *lms[field]) + 0.50 * zscore(r[field], *mpg[field])

                z_pts75 = zscore(r["pts75"], *lms["pts75"])
                z_rts = zscore(r["rts"], *lms["rts"])
                z_usg = zscore(r["usg"], *lms["usg"])
                usg_load = 0.16 * max(0.0, z_usg) * (1.0 + 0.25 * clamp(z_rts, 0.0, 2.5)) if r["rts"] >= -0.005 else 0.0
                d_sc = 0.52 * z_pts75 + 0.40 * z_rts + (0.10 * z_pts75 * z_rts if z_pts75 > 0 else 0.0) + usg_load
                d_df = (
                    0.38 * (-lz_blend("def_rtg"))
                    + 0.30 * zscore(r["dws48"], *lms["dws48"])
                    + 0.16 * lz_blend("stl75")
                    + 0.16 * lz_blend("blk75")
                )
                d_pm = (
                    0.55 * lz_blend("ast_pct")
                    + 0.30 * lz_blend("ast_tov")
                    + 0.15 * (-zscore(r["tov_pct"], *lms["tov_pct"]))
                )
                # Orthogonal Offensive Impact (OffRtg + PIE; removes direct -DefRtg double-counting)
                d_im = 0.58 * zscore(r["off_rtg"], *lms["off_rtg"]) + 0.42 * zscore(r["pie"], *lms["pie"])
                d_rb = 0.45 * lz_blend("orb_pct") + 0.55 * lz_blend("drb_pct")

                lraw_dims_by_pid[r["pid"]] = (d_sc, d_df, d_pm, d_im, d_rb)
                if r["mp"] >= min_qual_live:
                    for k_d, dv in enumerate(lraw_dims_by_pid[r["pid"]]):
                        ldim_qual_pairs[k_d].append((dv, r["mp"]))

            ldim_ms = [robust_weighted_mean_std(ldim_qual_pairs[k_d]) if ldim_qual_pairs[k_d] else (0.0, 1.0) for k_d in range(5)]
            lw_dims = (
                DEFAULT_WEIGHTS["dim_scoring"],
                DEFAULT_WEIGHTS["dim_defense"],
                DEFAULT_WEIGHTS["dim_playmaking"],
                DEFAULT_WEIGHTS["dim_off_impact"],
                DEFAULT_WEIGHTS["dim_rebounding"],
            )
            wm = DEFAULT_WEIGHTS["weakness_mult"]
            lraw_pairs = []
            lunit_dims_by_pid = {}
            lrs_raw_by_pid = {}
            for r in live_items:
                rd = lraw_dims_by_pid[r["pid"]]
                ud = [clamp((rd[k_d] - ldim_ms[k_d][0]) / ldim_ms[k_d][1], -4.5, 5.0) for k_d in range(5)]
                lunit_dims_by_pid[r["pid"]] = ud
                rs_raw = sum(lw_dims[k_d] * (ud[k_d] if ud[k_d] >= 0 else ud[k_d] * wm) for k_d in range(5))
                lrs_raw_by_pid[r["pid"]] = rs_raw
                if r["mp"] >= min_qual_live:
                    lraw_pairs.append((rs_raw, r["mp"]))

            lrs_mean, lrs_std = robust_weighted_mean_std(lraw_pairs, trim=0.05)
            for r in live_items:
                ud = lunit_dims_by_pid[r["pid"]]
                r["dims"] = tuple(ud)
                r["dims_opt"] = ud
                r["rs_z"] = zscore(lrs_raw_by_pid[r["pid"]], lrs_mean, lrs_std, cap=5.0)
                r["rs_avail"] = min(1.0, math.sqrt(r["mp"] / max(2000.0 * live_prog, 1.0)))
                rs_season_scores[(r["pid"], "NBA", r["season"])] = r
                live_rs_count += 1
            print(
                f"   Live {live_meta.get('live_season_label')} RS synced: {live_rs_count} active players "
                f"(+{live_rookies_added} rookies, progress={live_prog*100:.1f}%, lgTS={lg_ts_live*100:.1f}%)",
                flush=True,
            )

    # -----------------------------------------------------------------------
    # 4. Orthogonal Playoff Performance + Bayesian RS-Prior Shrinkage + Zero-Leakage Pre-1977
    # -----------------------------------------------------------------------
    print("4/8 Computing orthogonal Playoff performance & Bayesian RS-prior shrinkage (1947-2026)...", flush=True)

    raptor_po_by_season: dict[int, list[dict]] = defaultdict(list)
    for row in read_csv_rows(RAW / "raptor" / "historical_RAPTOR_by_team.csv"):
        if row.get("season_type") != "PO":
            continue
        season = ival(row.get("season"))
        pid = row["player_id"].strip()
        mp = fval(row.get("mp"), 0.0) or 0.0
        if mp <= 0:
            continue
        raptor_po_by_season[season].append({
            "pid": pid, "season": season,
            "team": row.get("team", "").strip(),
            "mp": mp,
            "r_off": fval(row.get("raptor_offense"), 0.0) or 0.0,
            "r_def": fval(row.get("raptor_defense"), 0.0) or 0.0,
            "war": fval(row.get("war_total"), 0.0) or 0.0,
        })

    raptor_po_z: dict[tuple[str, int], dict] = {}
    for season, lst in raptor_po_by_season.items():
        qual = [x for x in lst if x["mp"] >= 120.0]
        if len(qual) < 15:
            qual = [x for x in lst if x["mp"] >= 60.0] or lst
        mo, so = robust_weighted_mean_std([(x["r_off"], x["mp"]) for x in qual])
        md, sd = robust_weighted_mean_std([(x["r_def"], x["mp"]) for x in qual])
        raw_list = []
        tmp = {}
        wm = DEFAULT_WEIGHTS["weakness_mult"]
        for x in lst:
            # 100% orthogonal Playoff RAPTOR (Offense 58% + Defense 42%; drops redundant raptor_total)
            zo = zscore(x["r_off"], mo, so)
            zd = zscore(x["r_def"], md, sd)
            raw = 0.58 * (zo if zo >= 0 else zo * wm) + 0.42 * (zd if zd >= 0 else zd * wm)
            tmp[x["pid"]] = raw
            if x["mp"] >= 120.0:
                raw_list.append((raw, x["mp"]))
        mr, sr = robust_weighted_mean_std(raw_list)
        for x in lst:
            po_rel = zscore(tmp[x["pid"]], mr, sr, cap=4.5)
            # Unshrunk observed playoff league z (Bayesian shrinkage toward 0.76*RS_Z applied once in unified_po!)
            po_obs_z = clamp((po_rel * 1.22 if po_rel >= 0 else po_rel * 1.08) + 0.30, -4.5, 5.2)
            raptor_po_z[(x["pid"], season)] = {
                "po_obs_z": po_obs_z, "po_mp": x["mp"], "po_war": x["war"], "team": x["team"],
            }

    brescou_adv, brescou_trad = {}, {}
    for row in read_csv_rows(RAW / "brescou" / "player_stats_advanced_po.csv"):
        s_str = row.get("SEASON", "")
        if "-" in s_str:
            season = int(s_str.split("-")[0]) + 1
            pid = resolve_pid(row.get("PLAYER_NAME", ""), season, "brescou_po_adv")
            if pid: brescou_adv[(pid, season)] = row
    for row in read_csv_rows(RAW / "brescou" / "player_stats_traditional_po.csv"):
        s_str = row.get("SEASON", "")
        if "-" in s_str:
            season = int(s_str.split("-")[0]) + 1
            pid = resolve_pid(row.get("PLAYER_NAME", ""), season, "brescou_po_trad")
            if pid: brescou_trad[(pid, season)] = row

    nba_po_by_season: dict[int, list[dict]] = defaultdict(list)
    for (pid, season), a in brescou_adv.items():
        if season > 2023:
            continue
        t = brescou_trad.get((pid, season), {})
        gp = ival(a.get("GP"), 0)
        mp_pg = fval(a.get("MIN"), 0.0) or 0.0
        mp = mp_pg * gp if mp_pg <= 55.0 else mp_pg
        if mp <= 0 or gp <= 0:
            continue
        poss = fval(a.get("POSS"), mp * 2.0) or (mp * 2.0)
        pts_pg = fval(t.get("PTS"), 0.0) or 0.0
        ast_pg = fval(t.get("AST"), 0.0) or 0.0
        tov_pg = fval(t.get("TOV"), 0.0) or 0.0
        stl_pg = fval(t.get("STL"), 0.0) or 0.0
        blk_pg = fval(t.get("BLK"), 0.0) or 0.0
        nba_po_by_season[season].append({
            "pid": pid, "season": season, "team": a.get("TEAM_ABBREVIATION", "").strip(),
            "mp": mp, "poss": poss, "gp": gp,
            "pts75": (pts_pg * gp / poss * 75.0) if poss > 0 else 0.0,
            "ts": fval(a.get("TS_PCT"), 0.54) or 0.54,
            "usg": fval(a.get("USG_PCT"), 0.20) or 0.20,
            "ast_pct": fval(a.get("AST_PCT"), 0.0) or 0.0,
            "ast_to": fval(a.get("AST_TO"), ast_pg / (tov_pg + 0.5)) or 0.0,
            "tov_pct": fval(a.get("TM_TOV_PCT"), 12.0) or 12.0,
            "oreb_pct": fval(a.get("OREB_PCT"), 0.0) or 0.0,
            "dreb_pct": fval(a.get("DREB_PCT"), 0.0) or 0.0,
            "stl75": (stl_pg * gp / poss * 75.0) if poss > 0 else 0.0,
            "blk75": (blk_pg * gp / poss * 75.0) if poss > 0 else 0.0,
            "off_rtg": fval(a.get("OFF_RATING"), 108.0) or 108.0,
            "def_rtg": fval(a.get("DEF_RATING"), 108.0) or 108.0,
            "pie": fval(a.get("PIE"), 0.08) or 0.08,
            "def_ws48": None,
        })

    po_csv_sources = [RAW / "billmill" / "playoffs_2024_2026.csv"]
    if LIVE_PO_CSV.exists():
        po_csv_sources.append(LIVE_PO_CSV)
    for po_src in po_csv_sources:
        for row in read_csv_rows(po_src):
            season = ival(row.get("season"))
            raw_pnm = row.get("player_name", "")
            pid = _raw_resolve(raw_pnm, season)
            if not pid:
                slug = re.sub(r"[^a-z0-9]+", "", norm_name(raw_pnm))
                cand = f"live_{slug}"
                pid = cand if cand in career_info else None
            if not pid:
                resolve_pid(raw_pnm, season, f"po_csv:{po_src.name}")
                continue
            mp = fval(row.get("min"), 0.0) or 0.0
            gp = ival(row.get("gp"), 0)
            if mp <= 0 or gp <= 0:
                continue
            poss = fval(row.get("poss"), mp * 2.0) or (mp * 2.0)
            pts = fval(row.get("pts"), 0.0) or 0.0
            stl = fval(row.get("stl"), 0.0) or 0.0
            blk = fval(row.get("blk"), 0.0) or 0.0
            ast = fval(row.get("ast"), 0.0) or 0.0
            tov = fval(row.get("tov"), 0.0) or 0.0
            dws = fval(row.get("def_ws"), 0.0) or 0.0
            nba_po_by_season[season].append({
                "pid": pid, "season": season, "team": (row.get("team_abbrev") or "").strip(),
                "mp": mp, "poss": poss, "gp": gp,
                "pts75": (pts / poss * 75.0) if poss > 0 else 0.0,
                "ts": fval(row.get("ts_pct"), 0.56) or 0.56,
                "usg": fval(row.get("usg_pct"), 0.20) or 0.20,
                "ast_pct": fval(row.get("ast_pct"), 0.0) or 0.0,
                "ast_to": fval(row.get("ast_to"), ast / (tov + 3.0)) or 0.0,
                "tov_pct": fval(row.get("tm_tov_pct"), 12.0) or 12.0,
                "oreb_pct": fval(row.get("oreb_pct"), 0.0) or 0.0,
                "dreb_pct": fval(row.get("dreb_pct"), 0.0) or 0.0,
                "stl75": (stl / poss * 75.0) if poss > 0 else 0.0,
                "blk75": (blk / poss * 75.0) if poss > 0 else 0.0,
                "off_rtg": fval(row.get("off_rating"), 112.0) or 112.0,
                "def_rtg": fval(row.get("def_rating"), 112.0) or 112.0,
                "pie": fval(row.get("pie"), 0.08) or 0.08,
                "def_ws48": dws / mp * 48.0 if mp > 0 else 0.0,
            })

    modern_po_z: dict[tuple[str, int], dict] = {}
    po_w_dims = (
        DEFAULT_WEIGHTS["dim_scoring"],
        DEFAULT_WEIGHTS["dim_defense"],
        DEFAULT_WEIGHTS["dim_playmaking"],
        DEFAULT_WEIGHTS["dim_off_impact"],
        DEFAULT_WEIGHTS["dim_rebounding"],
    )
    for season, lst in nba_po_by_season.items():
        qual = [x for x in lst if x["mp"] >= 120.0]
        if len(qual) < 15:
            qual = [x for x in lst if x["mp"] >= 60.0] or lst
        tot_po_mp_q = sum(x["mp"] for x in qual) or 1.0
        lg_ts_po = sum(x["ts"] * x["mp"] for x in qual) / tot_po_mp_q
        for x in lst:
            x["rts"] = x["ts"] - lg_ts_po
        ms = {f: robust_weighted_mean_std([(x[f], x["mp"]) for x in qual]) for f in [
            "pts75", "rts", "usg", "ast_pct", "ast_to", "tov_pct", "oreb_pct", "dreb_pct",
            "stl75", "blk75", "off_rtg", "def_rtg", "pie",
        ]}
        has_dws = all(x["def_ws48"] is not None for x in qual)
        if has_dws:
            ms["def_ws48"] = robust_weighted_mean_std([(x["def_ws48"], x["mp"]) for x in qual])
        po_raw_dims = {}
        po_dim_qual: list[list[tuple[float, float]]] = [[] for _ in range(5)]
        for x in lst:
            z_pts = zscore(x["pts75"], *ms["pts75"])
            z_rts = zscore(x["rts"], *ms["rts"])
            z_usg = zscore(x["usg"], *ms["usg"])
            usg_load = 0.16 * max(0.0, z_usg) * (1.0 + 0.25 * clamp(z_rts, 0.0, 2.5)) if x["rts"] >= -0.005 else 0.0
            d_sc = 0.52 * z_pts + 0.40 * z_rts + (0.10 * z_pts * z_rts if z_pts > 0 else 0.0) + usg_load
            z_drtg = -zscore(x["def_rtg"], *ms["def_rtg"])
            z_stl = zscore(x["stl75"], *ms["stl75"])
            z_blk = zscore(x["blk75"], *ms["blk75"])
            d_df = (0.40 * z_drtg + 0.25 * zscore(x["def_ws48"], *ms["def_ws48"]) + 0.175 * z_stl + 0.175 * z_blk) if has_dws else (0.50 * z_drtg + 0.25 * z_stl + 0.25 * z_blk)
            d_pm = 0.55 * zscore(x["ast_pct"], *ms["ast_pct"]) + 0.30 * zscore(x["ast_to"], *ms["ast_to"]) + 0.15 * (-zscore(x["tov_pct"], *ms["tov_pct"]))
            # Orthogonal Playoff Offensive Impact (OffRtg + PIE; removes direct -DefRtg double-counting)
            d_im = 0.58 * zscore(x["off_rtg"], *ms["off_rtg"]) + 0.42 * zscore(x["pie"], *ms["pie"])
            d_rb = 0.45 * zscore(x["oreb_pct"], *ms["oreb_pct"]) + 0.55 * zscore(x["dreb_pct"], *ms["dreb_pct"])
            po_raw_dims[x["pid"]] = (d_sc, d_df, d_pm, d_im, d_rb)
            if x["mp"] >= 120.0:
                for k_d, dv in enumerate(po_raw_dims[x["pid"]]):
                    po_dim_qual[k_d].append((dv, x["mp"]))

        po_dim_ms = [robust_weighted_mean_std(po_dim_qual[k_d]) if po_dim_qual[k_d] else (0.0, 1.0) for k_d in range(5)]
        raw_pairs, tmp = [], {}
        wm = DEFAULT_WEIGHTS["weakness_mult"]
        for x in lst:
            rd = po_raw_dims[x["pid"]]
            ud = [clamp((rd[k_d] - po_dim_ms[k_d][0]) / po_dim_ms[k_d][1], -4.5, 5.0) for k_d in range(5)]
            raw = sum(po_w_dims[k_d] * (ud[k_d] if ud[k_d] >= 0 else ud[k_d] * wm) for k_d in range(5))
            tmp[x["pid"]] = (raw, x)
            if x["mp"] >= 120.0:
                raw_pairs.append((raw, x["mp"]))
        mr, sr = robust_weighted_mean_std(raw_pairs)
        for pid, (raw, x) in tmp.items():
            po_rel = zscore(raw, mr, sr, cap=4.5)
            po_obs_z = clamp((po_rel * 1.22 if po_rel >= 0 else po_rel * 1.08) + 0.30, -4.5, 5.2)
            modern_po_z[(pid, season)] = {
                "po_obs_z": po_obs_z, "po_mp": x["mp"],
                "po_share_val": max(0.0, x["pie"]) * x["mp"], "team": x["team"],
            }

    unified_po: dict[tuple[str, str, int], dict] = {}
    for (pid, lg, season), rs in rs_season_scores.items():
        if lg == "NBA" and season >= 1977:
            r_rec = raptor_po_z.get((pid, season))
            m_rec = modern_po_z.get((pid, season))
            if r_rec or m_rec:
                if r_rec and m_rec:
                    po_mp = max(m_rec["po_mp"], r_rec["po_mp"])
                    po_obs = 0.55 * m_rec["po_obs_z"] + 0.45 * r_rec["po_obs_z"]
                    tm_po = r_rec["team"] or m_rec["team"]
                elif m_rec:
                    po_mp = m_rec["po_mp"]
                    po_obs = m_rec["po_obs_z"]
                    tm_po = m_rec["team"]
                else:
                    po_mp = r_rec["po_mp"]
                    po_obs = r_rec["po_obs_z"]
                    tm_po = r_rec["team"]
                # Bayesian shrinkage toward player's own OLS expected playoff level (r = 0.76 * RS_Z)
                po_prior = 0.76 * rs["rs_z"]
                po_z = clamp((po_mp * po_obs + 140.0 * po_prior) / (po_mp + 140.0), -4.5, 5.0)
                # Balanced single playoff availability curve ((po_mp / 520)^0.42) rewards deep runs without over-penalizing 1st round
                po_avail = min(1.0, (po_mp / 520.0) ** 0.42)
                unified_po[(pid, lg, season)] = {
                    "po_z": po_z, "po_mp": po_mp, "po_avail": po_avail,
                    "po_share_val": max(0.0, po_z + 1.0) * po_mp,
                    "team": tm_po, "est_po": 0,
                }
        elif season <= 1976:
            tms = rs["teams"]
            po_tms = [t for t in tms if team_meta.get((lg, season, t), {}).get("playoffs", False)]
            if po_tms and rs["mp"] >= 220:
                champ_tm = NBA_CHAMPIONS.get(season) if lg != "ABA" else ABA_CHAMPIONS.get(season)
                ru_tm = NBA_FINALS_RUNNERS_UP.get(season) if lg != "ABA" else ABA_FINALS_RUNNERS_UP.get(season)
                is_champ = champ_tm in tms
                is_ru = (not is_champ) and (ru_tm in tms)
                tm_info = team_meta.get((lg, season, po_tms[-1]), {"w": 42, "l": 35})
                wpct = tm_info["w"] / max(tm_info["w"] + tm_info["l"], 1)
                po_base = 380.0 if season <= 1974 else 460.0
                if is_champ:
                    est_mp = po_base
                elif is_ru:
                    est_mp = po_base * 0.92
                else:
                    est_mp = clamp(po_base * (0.42 + (wpct - 0.45) * 1.65), po_base * 0.40, po_base * 0.84)
                # ZERO HONORS LEAKAGE: pure RS-derived estimate (no FMVP/title bonus injected into Ability!)
                po_z = clamp(rs["rs_z"] * 0.92, -4.5, 4.8)
                eff_mp = est_mp * rs["rs_avail"]
                unified_po[(pid, lg, season)] = {
                    "po_z": po_z, "po_mp": eff_mp,
                    "po_avail": min(1.0, (eff_mp / po_base) ** 0.42),
                    "po_share_val": max(0.0, rs["rs_z"] + 1.0) * rs["mp"],
                    "team": champ_tm if is_champ else (ru_tm if is_ru else po_tms[-1]),
                    "est_po": 1,
                }

    # Precompute baseline season A-scores (needed for Context-Weighted Championship Teammate Support!)
    def calc_season_a_score(
        rs_z: float, rs_av: float, po_z: float, po_av: float, po_mp: float,
        lp: float, est_po: int, ph: int, w: dict, live_po_flag: bool,
    ) -> float:
        k_lg = ability_phase_mult(ph, w)
        rs_contrib = rs_av * rs_z
        if lp > 0 and po_mp <= 0 and not live_po_flag:
            raw_a = rs_contrib * 0.85
        elif est_po == 1:
            # Pre-1977 estimated playoff seasons: cap estimated PO share at 35% (65% RS / 35% Est. PO)
            po_w = min(w["po_share"], 0.35)
            raw_a = (1.0 - po_w) * rs_contrib + po_w * (po_av * po_z)
        else:
            raw_a = w["rs_share"] * rs_contrib + w["po_share"] * (po_av * po_z)
        # Apply era competition discount ONLY to positive seasons so poor early-era seasons are never softened
        return (k_lg * raw_a) if raw_a >= 0 else raw_a

    base_a_score_map: dict[tuple[str, str, int], float] = {}
    for (pid, lg, season), rs in rs_season_scores.items():
        po = unified_po.get((pid, lg, season))
        ph = era_phase_id(lg, season)
        base_a_score_map[(pid, lg, season)] = calc_season_a_score(
            rs["rs_z"], rs["rs_avail"],
            po["po_z"] if po else 0.0,
            po["po_avail"] if po else 0.0,
            po["po_mp"] if po else 0.0,
            rs.get("live_prog", 0.0),
            po["est_po"] if po else 0,
            ph, DEFAULT_WEIGHTS, has_live_po,
        )

    # -----------------------------------------------------------------------
    # 5. Assemble Complete 6-Tier Official Honors Tagged by Era Phase (0..5)
    # -----------------------------------------------------------------------
    print("5/8 Assembling complete 6-tier official NBA/ABA/BAA honors (1947-2026)...", flush=True)

    # honors_by_phase[pid][ph][award_key] = numeric_value
    honors_by_phase: dict[str, dict[int, dict[str, float]]] = defaultdict(lambda: defaultdict(lambda: defaultdict(float)))
    # honors_by_year[pid][(yr, ph, key)] = val (yr=0 means career-aggregated periodic honor, pro-rated when time/team slicing)
    honors_by_year: dict[str, dict[tuple[int, int, str], float]] = defaultdict(lambda: defaultdict(float))
    # Also keep plain ring counts (NBA + ABA) for display
    ring_counts: dict[str, dict[str, int]] = defaultdict(lambda: {"nba": 0, "aba": 0})
    aba_display: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))

    def add_honor(pid: str | None, lg: str, season: int, key: str, val: float = 1.0, exact_year: bool = True):
        if not pid:
            return
        ph = era_phase_id(lg, season)
        honors_by_phase[pid][ph][key] += val
        yr_tag = season if exact_year else 0
        honors_by_year[pid][(yr_tag, ph, key)] += val
        if lg == "ABA":
            aba_display[pid][key] += val

    # 5a. Sumitro Player Award Shares (1948-2025) + 2026 (Winners + Non-Winning MVP/DPOY Voting Shares)
    for r in read_csv_rows(SUMITRO / "Player Award Shares.csv"):
        season = ival(r.get("season"))
        if season > MAX_COMPLETED_SEASON:
            continue
        pid = r["player_id"].strip()
        aw = r["award"].strip().lower()
        is_win = str(r.get("winner", "")).strip().upper() == "TRUE"
        if is_win:
            if aw == "nba mvp": add_honor(pid, "NBA", season, "mvp")
            elif aw == "aba mvp": add_honor(pid, "ABA", season, "mvp")
            elif aw == "nba dpoy": add_honor(pid, "NBA", season, "dpoy")
            elif aw in ("nba roy", "baa roy"): add_honor(pid, "NBA", season, "roy")
            elif aw == "aba roy": add_honor(pid, "ABA", season, "roy")
            elif aw == "nba smoy": add_honor(pid, "NBA", season, "smoy")
            elif aw == "nba mip": add_honor(pid, "NBA", season, "mip")
            elif aw == "nba clutch_poy": add_honor(pid, "NBA", season, "clutch_poy")
        else:
            sh = fval(r.get("share"), 0.0) or 0.0
            if sh > 0.01:
                if aw == "nba mvp": add_honor(pid, "NBA", season, "mvp_share_rem", sh)
                elif aw == "aba mvp": add_honor(pid, "ABA", season, "mvp_share_rem", sh)
                elif aw == "nba dpoy": add_honor(pid, "NBA", season, "dpoy_share_rem", sh)

    for season, aw, name in EXTRA_2026_MAJOR_AWARDS:
        pid = resolve_pid(name, season, "extra_2026_awards")
        k_map = {"nba mvp": "mvp", "nba dpoy": "dpoy", "nba roy": "roy", "nba smoy": "smoy", "nba mip": "mip", "nba clutch_poy": "clutch_poy"}
        add_honor(pid, "NBA", season, k_map[aw])

    for season, key, name, sh in EXTRA_2026_AWARD_SHARES:
        add_honor(resolve_pid(name, season, "extra_2026_shares"), "NBA", season, key, sh)

    # 5b. End of Season Teams (1947-2025 + 2026)
    for r in read_csv_rows(SUMITRO / "End of Season Teams.csv"):
        season = ival(r.get("season"))
        if season > MAX_COMPLETED_SEASON:
            continue
        pid = r["player_id"].strip()
        lg = r["lg"].strip()
        typ = r["type"].strip()
        num = r["number_tm"].strip()
        if typ in ("All-NBA", "All-BAA", "All-ABA"):
            if num == "1st": add_honor(pid, lg, season, "all_nba_1")
            elif num == "2nd": add_honor(pid, lg, season, "all_nba_2")
            elif num == "3rd": add_honor(pid, lg, season, "all_nba_3")
        elif typ == "All-Defense":
            if lg == "ABA" or num == "1st": add_honor(pid, lg, season, "all_def_1")
            elif num == "2nd": add_honor(pid, lg, season, "all_def_2")
        elif typ == "All-Rookie":
            if lg == "ABA" or num == "1st": add_honor(pid, lg, season, "all_rookie_1")
            elif num == "2nd": add_honor(pid, lg, season, "all_rookie_2")

    for season, typ, num, name in EXTRA_2026_TEAMS:
        pid = resolve_pid(name, season, "extra_2026_teams")
        if typ == "All-NBA":
            add_honor(pid, "NBA", season, {"1st": "all_nba_1", "2nd": "all_nba_2", "3rd": "all_nba_3"}[num])
        elif typ == "All-Defense":
            add_honor(pid, "NBA", season, {"1st": "all_def_1", "2nd": "all_def_2"}[num])
        elif typ == "All-Rookie":
            add_honor(pid, "NBA", season, {"1st": "all_rookie_1", "2nd": "all_rookie_2"}[num])

    # 5c. All-Star Selections (1951-2026) with Diminishing Returns (1-10 = 1.0x, 11+ = 0.55x)
    all_star_rows = []
    for r in read_csv_rows(SUMITRO / "All-Star Selections.csv"):
        season = ival(r.get("season"))
        if season <= MAX_COMPLETED_SEASON:
            all_star_rows.append((r["player_id"].strip(), season, r["lg"].strip()))
    all_star_rows.sort(key=lambda x: (x[0], x[1], x[2]))
    all_star_seen: dict[str, int] = defaultdict(int)
    for pid_as, season_as, lg_as in all_star_rows:
        all_star_seen[pid_as] += 1
        as_wt = 1.0 if all_star_seen[pid_as] <= 10 else 0.55
        add_honor(pid_as, lg_as, season_as, "all_star", as_wt)

    # 5d. Finals MVP, ABA Playoff MVP, CFMVP, NBA Cup, ASG MVP, Tier 6
    for season, name in NBA_FINALS_MVP.items():
        add_honor(resolve_pid(name, season, "fmvp"), "NBA", season, "fmvp")
    for season, name in ABA_PLAYOFFS_MVP.items():
        add_honor(resolve_pid(name, season, "aba_fmvp"), "ABA", season, "fmvp")
    for season, name in CONFERENCE_FINALS_MVP:
        add_honor(resolve_pid(name, season, "cfmvp"), "NBA", season, "cfmvp")
    cup_max_season = max(MAX_COMPLETED_SEASON, live_season)
    for season, name in NBA_CUP_MVP:
        if season <= cup_max_season:
            add_honor(resolve_pid(name, season, "cup_mvp"), "NBA", season, "cup_mvp")
    for season, name in NBA_CUP_ALL_TOURNAMENT:
        if season <= cup_max_season:
            add_honor(resolve_pid(name, season, "cup_all_tourn"), "NBA", season, "cup_all_tourn")
    for season, tm in NBA_CUP_CHAMPION_TEAMS.items():
        if season <= cup_max_season:
            min_cup_mp = 150 if season > MAX_COMPLETED_SEASON else 300
            for (pid, lg, s), rs in rs_season_scores.items():
                if lg == "NBA" and s == season and tm in rs["teams"] and rs["mp"] >= min_cup_mp:
                    add_honor(pid, "NBA", season, "cup_champ")
    for season, name in NBA_ASG_MVP:
        add_honor(resolve_pid(name, season, "asg_mvp"), "NBA", season, "asg_mvp")
    for season, name in ABA_ASG_MVP:
        add_honor(resolve_pid(name, season, "aba_asg_mvp"), "ABA", season, "asg_mvp")
    for season, name in NBA_HUSTLE:
        add_honor(resolve_pid(name, season, "hustle"), "NBA", season, "hustle")
    for season, name in NBA_TEAMMATE:
        add_honor(resolve_pid(name, season, "teammate"), "NBA", season, "teammate")
    for season, name in NBA_SPORTSMANSHIP:
        add_honor(resolve_pid(name, season, "sportsmanship"), "NBA", season, "sportsmanship")
    for season, name in NBA_CITIZENSHIP:
        add_honor(resolve_pid(name, season, "citizenship"), "NBA", season, "citizenship")
    for season, name in NBA_SOCIAL_JUSTICE:
        add_honor(resolve_pid(name, season, "social_justice"), "NBA", season, "social_justice")
    for season, lg, name in ALL_STAR_EVENTS:
        if season <= MAX_COMPLETED_SEASON:
            add_honor(resolve_pid(name, season, "asg_event"), lg, season, "asg_event")

    # 5e. Context-Weighted Championships (Solo Carry / Star Duo / Big Three / Ensemble), Dynasty & Finals Runners-Up
    def norm_tm(t: str) -> str:
        t = (t or "").strip().upper()
        return TEAM_ALIAS.get(t, t)

    champ_events: dict[str, list[tuple[int, str, float, str]]] = defaultdict(list)
    ring_meta: dict[str, list[list]] = defaultdict(list)  # [[yr, tm, archetype, pts], ...]
    champ_team_audit: list[tuple[int, str, str, str, float, float, float]] = []
    repeat_counts: dict[str, int] = defaultdict(int)
    threepeat_counts: dict[str, int] = defaultdict(int)
    finals_loss_counts: dict[str, int] = defaultdict(int)

    def _get_playoff_roster(season: int, target_tm: str, lg_filter: str) -> list[tuple[str, float, float, float]]:
        """Return [(pid, playoff_val, mp, season_a_pos)] for every qualifying player on the team."""
        target_norm = norm_tm(target_tm)
        roster = []
        if lg_filter == "NBA" and season >= 1977:
            for (pid, l, s), po in unified_po.items():
                if l == "NBA" and s == season:
                    tm_po = norm_tm(po.get("team", ""))
                    rs_tms = [norm_tm(x) for x in rs_season_scores.get((pid, l, s), {}).get("teams", [])]
                    if tm_po == target_norm or (not tm_po and target_norm in rs_tms):
                        a_pos = max(0.0, base_a_score_map.get((pid, l, s), 0.0))
                        roster.append((pid, po["po_share_val"], po["po_mp"], a_pos))
        if not roster:
            for (pid, l, s), rs in rs_season_scores.items():
                lg_ok = (l == "ABA") if lg_filter == "ABA" else (l in ("NBA", "BAA"))
                if lg_ok and s == season and target_tm in rs["teams"]:
                    a_pos = max(0.0, base_a_score_map.get((pid, l, s), 0.0))
                    val = max(0.0, rs["rs_z"] + 1.0) * rs["mp"]
                    roster.append((pid, val, rs["mp"], a_pos))
        return roster

    def _classify_champ_archetype(entries: list[tuple[str, float, float, float]], sup1: float) -> str:
        """Auto-classify championship roster as Solo Carry, Star Duo, Big Three, or Ensemble."""
        by_sh = sorted(entries, key=lambda x: x[1], reverse=True)
        by_a = sorted(entries, key=lambda x: x[3], reverse=True)
        s1 = by_sh[0][1] if len(by_sh) > 0 else 0.0
        s2 = by_sh[1][1] if len(by_sh) > 1 else 0.0
        s3 = by_sh[2][1] if len(by_sh) > 2 else 0.0
        a1 = by_a[0][3] if len(by_a) > 0 else 0.0
        a2 = by_a[1][3] if len(by_a) > 1 else 0.0
        a3 = by_a[2][3] if len(by_a) > 2 else 0.0
        # 1. Ensemble: no clear superstar alpha (2004 DET, 2014 SAS) or super flat collective share
        if a1 < 2.15 or (s1 < 0.225 and (s1 - s2) < 0.055):
            return "Ensemble"
        # 2. Big Three / Superteam: 3 genuine high-impact playoff contributors (2008 BOS, 2017-18 GSW, 2016 CLE)
        if (
            (s3 >= 0.145 and a2 >= 1.35 and a3 >= 0.90 and sup1 >= 3.35)
            or (a3 >= 1.45 and s3 >= 0.120)
            or (sup1 >= 4.80 and a3 >= 1.15)
        ):
            return "Big Three"
        # 3. Solo Carry: dominant lone engine with wide share gap and no All-NBA #2 star (1994 HOU, 2003 SAS, 2011 DAL, 2023 DEN)
        if s1 >= 0.275 and (s1 - s2) >= 0.085 and a2 < 1.72 and sup1 < 3.35 and (s2 < 0.215 or sup1 < 2.70 or a2 < 1.45):
            return "Solo Carry"
        # 4. Star Duo: two primary stars driving the title run (90s CHI, 00-02 LAL, 2012-13 MIA, 2020 LAL)
        return "Star Duo"

    # First pass across all championship & runner-up rosters to calibrate global Teammate Support baseline (mean, std)
    def _prepare_team_runs(team_dict: dict[int, str], lg_filter: str) -> list[dict]:
        runs = []
        for season, tm_code in team_dict.items():
            if season > MAX_COMPLETED_SEASON:
                continue
            roster = [x for x in _get_playoff_roster(season, tm_code, lg_filter) if x[2] >= 10]
            if not roster:
                continue
            tot_val = sum(v for _, v, _, _ in roster)
            if tot_val <= 0:
                tot_val = sum(mp for _, _, mp, _ in roster) or 1.0
                roster = [(pid, mp, mp, a_pos) for pid, _, mp, a_pos in roster]
            entries = [(pid, val / tot_val, mp, a_pos) for pid, val, mp, a_pos in roster]
            # For each player, support_i = sum of top-3 teammates' positive season A-score
            sup_map = {}
            for pid, sh, mp, a_pos in entries:
                other_a = sorted((oa for opid, _, _, oa in entries if opid != pid), reverse=True)
                sup_map[pid] = sum(other_a[:3])
            top_pid_run = max(entries, key=lambda x: x[1])[0]
            runs.append({
                "season": season, "tm": tm_code, "tm_norm": norm_tm(tm_code),
                "lg": lg_filter, "entries": entries, "sup_map": sup_map,
                "archetype": _classify_champ_archetype(entries, sup_map[top_pid_run]),
            })
        return runs

    nba_champ_runs = _prepare_team_runs(NBA_CHAMPIONS, "NBA")
    aba_champ_runs = _prepare_team_runs(ABA_CHAMPIONS, "ABA")
    nba_ru_runs = _prepare_team_runs(NBA_FINALS_RUNNERS_UP, "NBA")
    aba_ru_runs = _prepare_team_runs(ABA_FINALS_RUNNERS_UP, "ABA")

    # Star-level teammate support distribution across all NBA/ABA title runs (share >= 0.14)
    star_sup_vals = [
        run["sup_map"][pid]
        for run in (nba_champ_runs + aba_champ_runs)
        for pid, sh, _, _ in run["entries"]
        if sh >= 0.14
    ]
    sup_mean = (sum(star_sup_vals) / len(star_sup_vals)) if star_sup_vals else 4.2
    sup_var = (sum((v - sup_mean) ** 2 for v in star_sup_vals) / max(len(star_sup_vals), 1)) if star_sup_vals else 1.0
    sup_std = math.sqrt(sup_var) if sup_var > 1e-6 else 1.0

    def _calc_context_rw(share: float, support: float, max_rw: float = 1.35) -> float:
        # Uncapped share curve (no artificial 0.96 FMVP floor; FMVP already has its own 12-pt trophy!)
        base_rw = 0.08 + 0.92 * (clamp(share / 0.28, 0.0, 1.22) ** 1.15)
        sup_z = clamp((sup_mean - support) / sup_std, -2.5, 2.5)
        m_sup = clamp(1.0 + 0.11 * sup_z, 0.85, 1.15)
        # Apply Teammate Support multiplier fully to core contributors (share >= 0.16), blended to 1.0 for bench players
        sup_blend = clamp((share - 0.06) / 0.10, 0.0, 1.0)
        m_sup_eff = 1.0 + sup_blend * (m_sup - 1.0)
        return clamp(base_rw * m_sup_eff, 0.08, max_rw)

    for run in (nba_champ_runs + aba_champ_runs):
        season, tm_code, tm_norm, lg_f, arch = run["season"], run["tm"], run["tm_norm"], run["lg"], run["archetype"]
        top_pid, top_sh, _, _ = max(run["entries"], key=lambda x: x[1])
        top_rw = _calc_context_rw(top_sh, run["sup_map"][top_pid], max_rw=1.35)
        champ_team_audit.append((season, tm_code, lg_f, arch, top_sh, run["sup_map"][top_pid], top_rw * 10.0))
        for pid, sh, mp, _ in run["entries"]:
            rw = _calc_context_rw(sh, run["sup_map"][pid], max_rw=1.35)
            add_honor(pid, lg_f, season, "champ_role", rw)
            ring_counts[pid]["aba" if lg_f == "ABA" else "nba"] += 1
            champ_events[pid].append((season, tm_norm, rw, lg_f))
            ring_meta[pid].append([season, tm_code, arch, round(rw * 10.0, 1)])

    for run in (nba_ru_runs + aba_ru_runs):
        season, lg_f = run["season"], run["lg"]
        for pid, sh, mp, _ in run["entries"]:
            rw = _calc_context_rw(sh, run["sup_map"][pid], max_rw=1.20)
            add_honor(pid, lg_f, season, "finals_app", rw)
            finals_loss_counts[pid] += 1

    # Consecutive Same-Franchise Dynasty Repeat (+15%) & Three-Peat (+30%, capped at Year 3+) Bonus
    for pid, evs in champ_events.items():
        evs.sort(key=lambda x: x[0])
        streak = 0
        prev_yr, prev_tm, prev_lg = -99, "", ""
        for yr, tm_c, rw, lg_f in evs:
            if yr == prev_yr + 1 and tm_c == prev_tm and lg_f == prev_lg:
                streak += 1
            else:
                streak = 1
            if streak == 2:
                add_honor(pid, lg_f, yr, "dynasty_bonus", rw * 0.15)
                if rw >= 0.30:
                    repeat_counts[pid] += 1
            elif streak >= 3:
                add_honor(pid, lg_f, yr, "dynasty_bonus", rw * 0.30)
                if rw >= 0.30:
                    threepeat_counts[pid] += 1
            prev_yr, prev_tm, prev_lg = yr, tm_c, lg_f

    # 5f. Official Statistical League Leaders (1947-2026 NBA/BAA/ABA)
    for (lg, season), items in by_lg_season.items():
        if season < 1947 or season > MAX_COMPLETED_SEASON:
            continue
        g_sched = SEASON_GAMES.get(season, 82)
        min_g = int(round(g_sched * (0.79 if season >= 2024 else 0.70)))

        def pick_rate_leader(tot_key: str, min_tot_fallback: float):
            best_pid, best_val = None, -1.0
            for pid, r in items:
                val_tot = r.get(tot_key)
                if val_tot is None or val_tot <= 0:
                    continue
                denom = r["g"] if r["g"] >= min_g else max(min_g, 1)
                rate = val_tot / denom
                if rate > best_val and val_tot >= min_tot_fallback * (g_sched / 82.0):
                    best_val = rate
                    best_pid = pid
            return best_pid

        def pick_pct_leader(m_key: str, a_key: str, min_makes: float):
            best_pid, best_val = None, -1.0
            for pid, r in items:
                m, a = r[m_key], r[a_key]
                if m >= min_makes * (g_sched / 82.0) and a > 0:
                    pct = m / a
                    if pct > best_val:
                        best_val = pct
                        best_pid = pid
            return best_pid

        add_honor(pick_rate_leader("pts_tot", 500), lg, season, "scoring_title")
        if season >= 1951:
            add_honor(pick_rate_leader("trb_tot", 300), lg, season, "reb_title")
        add_honor(pick_rate_leader("ast_tot", 150), lg, season, "ast_title")
        if season >= 1974:
            add_honor(pick_rate_leader("stl_tot", 60), lg, season, "stl_title")
            add_honor(pick_rate_leader("blk_tot", 50), lg, season, "blk_title")
        add_honor(pick_pct_leader("fgm", "fga", 220 if season <= 1955 else 300), lg, season, "pct_title")
        add_honor(pick_pct_leader("ftm", "fta", 125), lg, season, "pct_title")
        if lg == "ABA" or season >= 1980:
            add_honor(pick_pct_leader("x3pm", "x3pa", 82 if season >= 2014 else (55 if season >= 1995 else 25)), lg, season, "pct_title")

    # 5g. Periodic Awards (POW 1979-2026, POM, DPOM, ROM) — all Modern Phase 0
    for r in read_csv_rows(RAW / "honors" / "NBA_player_of_the_week_1984_2019.csv"):
        season = ival(r.get("Season short"), 0)
        pid = resolve_pid(r.get("Player", ""), season or None, "pow_csv")
        if not pid:
            continue
        conf = (r.get("Conference") or "").strip()
        add_honor(pid, "NBA", max(season, 1980), "pow_pre01" if (season <= 2001 or not conf) else "pow_post01")

    for name, extra in POW_POST_2020_SUPPLEMENTS.items():
        add_honor(resolve_pid(name, 2024, "pow_supp"), "NBA", 2024, "pow_post01", extra, exact_year=False)

    for name, (pre01, post01) in POM_CAREER_VERIFIED.items():
        pid = resolve_pid(name, 2000 if pre01 > 0 else 2022, "pom_verified")
        if pre01: add_honor(pid, "NBA", 1995, "pom_pre01", pre01, exact_year=False)
        if post01: add_honor(pid, "NBA", 2020, "pom_post01", post01, exact_year=False)

    for season, name in DEFENSIVE_POM:
        add_honor(resolve_pid(name, season, "dpom"), "NBA", season, "dpom")

    for name, (pre01, post01) in ROM_VERIFIED.items():
        pid = resolve_pid(name, 1995 if pre01 > 0 else 2022, "rom_verified")
        rookie_yr = career_info.get(pid, {}).get("from", 1995 if pre01 > 0 else 2020) if pid else 2020
        if pre01: add_honor(pid, "NBA", rookie_yr, "rom_pre01", pre01)
        if post01: add_honor(pid, "NBA", rookie_yr, "rom_post01", post01)

    # 5h. Toggleable Meta-Honors (Phase 0, default weight 0)
    for name in NBA_75TH_TEAM:
        add_honor(resolve_pid(name, None, "nba_75"), "NBA", 2021, "nba_75")
    for name in NBA_50TH_TEAM:
        add_honor(resolve_pid(name, None, "nba_50"), "NBA", 1996, "nba_50")
    for pid, info in career_info.items():
        if info["hof"]:
            hof_yr = max(1959, (info.get("to") or 2015) + 5)
            add_honor(pid, "NBA", hof_yr, "hof")

    # 5i. Load Official NBA Draft Pick History (1947-2026)
    draft_by_pid: dict[str, tuple[int, int]] = {}
    draft_by_name: dict[str, tuple[int, int]] = {}
    draft_csv = SUMITRO / "Draft Pick History.csv"
    if draft_csv.exists():
        for r in read_csv_rows(draft_csv):
            d_yr = ival(r.get("season"), 0)
            d_pk = ival(r.get("overall_pick"), 0)
            if d_yr <= 0 or d_pk <= 0:
                continue
            dpid = (r.get("player_id") or "").strip()
            dnm = norm_name(r.get("player") or "")
            if dpid and dpid not in draft_by_pid:
                draft_by_pid[dpid] = (d_yr, d_pk)
            if dnm and dnm not in draft_by_name:
                draft_by_name[dnm] = (d_yr, d_pk)

    # 5j. Per-Season Objective Honors Pool Normalization (1947-2026)
    # Separates objective award availability from pure Era Competition Strength!
    PERIODIC_KEYS = {"pow_pre01", "pow_post01", "pom_pre01", "pom_post01", "rom_pre01", "rom_post01"}
    META_KEYS = {"nba_75", "nba_50", "hof"}
    base_hw = DEFAULT_WEIGHTS["honors"]
    season_award_pool: dict[tuple[str, int], float] = defaultdict(float)
    for pid_h, hy_d in honors_by_year.items():
        for (yr, ph, k), val in hy_d.items():
            if yr <= 0 or yr > MAX_COMPLETED_SEASON or k in PERIODIC_KEYS or k in META_KEYS:
                continue
            lg_key = "ABA" if ph in (1, 2) else "NBA"
            season_award_pool[(lg_key, yr)] += val * base_hw.get(k, 0.0)
    # Add statutory annual periodic award pool (POW/POM/ROM) for NBA seasons where they existed (1980+)
    for yr in range(1980, MAX_COMPLETED_SEASON + 1):
        if ("NBA", yr) in season_award_pool:
            season_award_pool[("NBA", yr)] += 12.0 if yr <= 2001 else 15.0

    ref_pools = sorted(season_award_pool[("NBA", y)] for y in range(2002, 2022) if ("NBA", y) in season_award_pool)
    ref_pool = ref_pools[len(ref_pools) // 2] if ref_pools else 220.0
    honor_avail_map: dict[str, float] = {}
    for (lg_key, yr), pool_v in sorted(season_award_pool.items()):
        if pool_v > 10.0:
            mult = clamp((ref_pool / pool_v) ** 0.50, 0.90, 1.38)
            honor_avail_map[f"{lg_key}_{yr}"] = round(mult, 4)

    def honor_avail_mult(ph: int, yr: int) -> float:
        if yr <= 0 or yr > MAX_COMPLETED_SEASON:
            return 1.0
        lg_key = "ABA" if ph in (1, 2) else "NBA"
        return honor_avail_map.get(f"{lg_key}_{yr}", 1.0)

    print(
        f"   Objective Honors Pool: RefPool(2002-21)={ref_pool:.1f} | "
        f"NBA 1962={honor_avail_map.get('NBA_1962', 1.0):.3f}x | "
        f"NBA 1974={honor_avail_map.get('NBA_1974', 1.0):.3f}x | "
        f"NBA 1986={honor_avail_map.get('NBA_1986', 1.0):.3f}x | "
        f"NBA 2016={honor_avail_map.get('NBA_2016', 1.0):.3f}x | "
        f"NBA 2025={honor_avail_map.get('NBA_2025', 1.0):.3f}x | "
        f"ABA 1974={honor_avail_map.get('ABA_1974', 1.0):.3f}x",
        flush=True,
    )

    # -----------------------------------------------------------------------
    # 6. Compute PSI v1.4 (7-Yr Prime Kernel + Smooth Bayesian Consistency + Top-5 Robust Scale)
    # -----------------------------------------------------------------------
    print("6/8 Computing PSI v1.4 scores across ALL 1947-2027 players...", flush=True)

    seasons_by_pid: dict[str, list[dict]] = defaultdict(list)
    for (pid, lg, season), rs in rs_season_scores.items():
        po = unified_po.get((pid, lg, season))
        ph = era_phase_id(lg, season)
        po_z = po["po_z"] if po else 0.0
        po_avail = po["po_avail"] if po else 0.0
        po_mp = po["po_mp"] if po else 0.0
        est_po = po["est_po"] if po else 0
        lp = rs.get("live_prog", 0.0)

        # Quantize once before scoring so Python and browser JS evaluate the EXACT same floats (0/5,481 drift!)
        mp_q = int(round(rs["mp"]))
        po_mp_q = int(round(po_mp))
        rs_z_q = round(rs["rs_z"], 4)
        rs_av_q = round(rs["rs_avail"], 4)
        po_z_q = round(po_z, 4)
        po_av_q = round(po_avail, 4)
        lp_q = round(lp, 4)
        a_q = calc_season_a_score(rs_z_q, rs_av_q, po_z_q, po_av_q, po_mp_q, lp_q, est_po, ph, DEFAULT_WEIGHTS, has_live_po)

        seasons_by_pid[pid].append({
            "y": season, "lg": lg, "ph": ph, "tm": rs["team"],
            "g": rs["g"], "gs": rs.get("gs"), "pos": rs.get("pos", ""),
            "mp": mp_q, "po_mp": po_mp_q,
            "ppg": round(rs["ppg"], 1), "rpg": round(rs["rpg"], 1), "apg": round(rs["apg"], 1),
            "ts": round(rs["ts"] * 100.0, 1), "rts": round(rs["rts"] * 100.0, 2),
            "bpm": round(rs["bpm"], 1) if rs["bpm"] is not None else None,
            "ws": round(rs["ws"], 1),
            "rs_z": rs_z_q, "rs_av": rs_av_q,
            "po_z": po_z_q, "po_av": po_av_q,
            "a": a_q,
            "dims": [round(d, 3) for d in rs["dims"]],
            "dims_opt": [round(d, 2) if d is not None else None for d in rs.get("dims_opt", rs["dims"])],
            "est_po": est_po,
            "live_prog": lp_q,
        })

    honor_keys_list = list(DEFAULT_WEIGHTS["honors"].keys())
    honor_key_idx = {k: i for i, k in enumerate(honor_keys_list)}

    def top5_anchor(vals: list[float], mode: str) -> float:
        s = sorted(vals, reverse=True)
        if not s or s[0] <= 1e-9:
            return 1.0
        if mode == "linear":
            return s[0]
        k = min(5, len(s))
        return sum(s[:k]) / k

    def score_pool(player_objs: list[dict], w: dict, include_live: bool = True) -> list[dict]:
        """Score & normalize any subset (All-Time or Post-Merger) using exact quantized JSON parity math."""
        p_dec = w["prime_decay"]
        c_dec = w["cum_decay"]
        prior = w["bayes_prior"]
        aging_tax = w.get("active_aging_tax", 0.0)
        norm_mode = w.get("norm_mode", "robust")
        hw = w["honors"]

        active_objs = []
        for p in player_objs:
            s_list = p["seasons"] if include_live else [s for s in p["seasons"] if s.get("live_prog", 0.0) <= 0]
            if not s_list:
                continue
            active_objs.append(p)
            a_vals = []
            s_wts = []
            peak_cands = []
            cum_items = []
            for s in s_list:
                lp = s.get("live_prog", 0.0)
                is_live_rs_only = (lp > 0 and s["po_mp"] <= 0 and not has_live_po)
                a = calc_season_a_score(
                    s["rs_z"], s["rs_av"], s["po_z"], s["po_av"],
                    s["po_mp"], lp, s["est_po"], s["ph"], w, has_live_po,
                )
                if is_live_rs_only:
                    sw = lp * clamp(s["mp"] / max(1000.0 * lp, 1.0), 0.25, 1.0)
                    prog_wt = lp
                    pk_c = a * min(1.0, lp / 0.65)
                else:
                    sw = clamp((s["mp"] + s["po_mp"]) / 1000.0, 0.25, 1.0)
                    prog_wt = 1.0
                    pk_c = a
                a_vals.append(a)
                s_wts.append(sw)
                peak_cands.append(pk_c)
                cum_items.append((a, prog_wt))

            # 1. 7-Year Exponential Prime Kernel (handles short 3-yr, standard 5-yr & extended 7-yr primes cleanly!)
            sorted_pk = sorted((max(0.0, v) for v in peak_cands), reverse=True)
            prime_raw = sum(sorted_pk[k] * (p_dec ** k) for k in range(min(len(sorted_pk), 7)))

            # 2. Full-Career Cumulative Longevity (0.92 pos decay / 0.25 symmetric negative drag)
            cum_val = 0.0
            pos_idx = 0.0
            for v, pwt in sorted(cum_items, key=lambda x: x[0], reverse=True):
                if v >= 0:
                    cum_val += v * pwt * (c_dec ** pos_idx)
                    pos_idx += pwt
                else:
                    cum_val += v * pwt * 0.25

            # 3. Smooth Bayesian Career Consistency: sum(Aw) / (sum(w) + prior)
            tot_sw = sum(s_wts)
            consistency = sum(a * sw for a, sw in zip(a_vals, s_wts)) / (tot_sw + prior)
            if aging_tax > 0 and p["active"] == 1 and tot_sw < 15.0:
                consistency *= (1.0 - aging_tax * clamp((15.0 - tot_sw) / 10.0, 0.0, 1.0))

            p["_peak_raw"] = prime_raw
            p["_cum_raw"] = cum_val
            p["_mean_raw"] = consistency

            # 4. Objective Per-Season Availability * Pure Era Competition Honors Score (from exact exported compact_hy!)
            h_raw = 0.0
            for yr, ph, k_idx, val in p["compact_hy"]:
                if (not include_live) and yr > MAX_COMPLETED_SEASON:
                    continue
                k = honor_keys_list[k_idx]
                wt = hw.get(k, 0.0)
                if wt:
                    h_raw += val * wt * honors_phase_mult(ph, w) * honor_avail_mult(ph, yr)
            p["_honors_raw"] = h_raw

        anc_pk = top5_anchor([p["_peak_raw"] for p in active_objs], norm_mode)
        anc_cm = top5_anchor([p["_cum_raw"] for p in active_objs], norm_mode)
        anc_mn = top5_anchor([p["_mean_raw"] for p in active_objs], norm_mode)
        anc_hn = top5_anchor([p["_honors_raw"] for p in active_objs], norm_mode)

        for p in active_objs:
            pk_n = robust_scale_value(p["_peak_raw"], anc_pk, norm_mode)
            cm_n = robust_scale_value(p["_cum_raw"], anc_cm, norm_mode)
            mn_n = robust_scale_value(p["_mean_raw"], anc_mn, norm_mode)
            p["_pk_n"] = pk_n
            p["_cm_n"] = cm_n
            p["_mn_n"] = mn_n
            p["_ab_blend"] = w["peak_share"] * pk_n + w["cum_share"] * cm_n + w["mean_share"] * mn_n

        anc_ab = top5_anchor([p["_ab_blend"] for p in active_objs], norm_mode)
        for p in active_objs:
            p["_ab_idx"] = robust_scale_value(p["_ab_blend"], anc_ab, norm_mode)
            p["_hn_idx"] = robust_scale_value(p["_honors_raw"], anc_hn, norm_mode) if anc_hn > 1e-6 else 0.0
            p["_psi"] = w["ability_share"] * p["_ab_idx"] + w["honors_share"] * p["_hn_idx"]

        # Full-precision canonical deterministic tie-breaker matching JS recalculatePool bit-for-bit
        ranked = sorted(active_objs, key=lambda x: (-x["_psi"], -x["_ab_idx"], -x["_hn_idx"], x["id"]))
        for i, p in enumerate(ranked, 1):
            p["_rank"] = i
        return ranked

    players_all = []
    for pid in sorted(all_pids):
        s_list = sorted(seasons_by_pid.get(pid, []), key=lambda x: (x["y"], x["lg"]))
        if not s_list:
            continue
        info = career_info.get(pid, {"player": pid, "pos": "G/F", "from": s_list[0]["y"], "to": s_list[-1]["y"], "hof": False})
        tot_mp = sum(s["mp"] for s in s_list) or 1.0
        career_dims = [round(sum(s["dims"][j] * s["mp"] for s in s_list) / tot_mp, 3) for j in range(5)]
        def _pk_sort_key(s):
            lp = s.get("live_prog", 0.0)
            return s["a"] * min(1.0, lp / 0.65) if (lp > 0 and s["po_mp"] <= 0 and not has_live_po) else s["a"]
        top5_s = sorted(s_list, key=_pk_sort_key, reverse=True)[:5]
        top5_mp = sum(s["mp"] for s in top5_s) or 1.0
        peak_dims = [round(sum(s["dims"][j] * s["mp"] for s in top5_s) / top5_mp, 3) for j in range(5)]

        tot_g = sum(s["g"] for s in s_list)
        tot_po_mp = sum(s["po_mp"] for s in s_list)
        avg_ppg = sum(s["ppg"] * s["g"] for s in s_list) / max(tot_g, 1)
        avg_rpg = sum(s["rpg"] * s["g"] for s in s_list) / max(tot_g, 1)
        avg_apg = sum(s["apg"] * s["g"] for s in s_list) / max(tot_g, 1)

        ph_map = honors_by_phase.get(pid, {})
        # Aggregate total honors across all phases for clean ledger display
        h_tot = defaultdict(float)
        for ph, d in ph_map.items():
            for k, v in d.items():
                h_tot[k] += v
        if all_star_seen.get(pid):
            h_tot["all_star_cnt"] = all_star_seen[pid]
        rc = ring_counts.get(pid, {"nba": 0, "aba": 0})
        if rc["nba"]: h_tot["champ_count"] = rc["nba"]
        if rc["aba"]: h_tot["aba_champ_count"] = rc["aba"]
        if repeat_counts.get(pid): h_tot["repeat_cnt"] = repeat_counts[pid]
        if threepeat_counts.get(pid): h_tot["threepeat_cnt"] = threepeat_counts[pid]
        if finals_loss_counts.get(pid): h_tot["finals_loss_cnt"] = finals_loss_counts[pid]
        # Store ABA display breakdown if any
        aba_d = aba_display.get(pid, {})
        if aba_d.get("mvp"): h_tot["aba_mvp_cnt"] = aba_d["mvp"]
        if aba_d.get("fmvp"): h_tot["aba_fmvp_cnt"] = aba_d["fmvp"]
        if aba_d.get("all_star"): h_tot["aba_all_star_cnt"] = round(aba_d["all_star"])
        if aba_d.get("all_nba_1") or aba_d.get("all_nba_2"):
            h_tot["all_aba_cnt"] = aba_d.get("all_nba_1", 0) + aba_d.get("all_nba_2", 0)

        hy_raw = honors_by_year.get(pid, {})
        compact_hy = []
        for (yr, ph, k), v in sorted(hy_raw.items()):
            if v and k in honor_key_idx:
                v_clean = round(v, 4) if isinstance(v, float) and v != int(v) else int(v)
                compact_hy.append([yr, ph, honor_key_idx[k], v_clean])

        players_all.append({
            "id": pid,
            "name": info["player"],
            "pos": info["pos"],
            "from": s_list[0]["y"],
            "to": s_list[-1]["y"],
            "seasons_n": len(s_list),
            "pm": 1 if pid in post_merger_pids else 0,
            "active": 1 if s_list[-1]["y"] >= MAX_COMPLETED_SEASON else 0,
            "aba": 1 if any(s["lg"] == "ABA" for s in s_list) else 0,
            "g": tot_g,
            "mp": round(tot_mp),
            "po_mp": round(tot_po_mp),
            "ppg": round(avg_ppg, 1),
            "rpg": round(avg_rpg, 1),
            "apg": round(avg_apg, 1),
            "career_dims": career_dims,
            "peak_dims": peak_dims,
            "h_tot": dict(h_tot),
            "he_raw": {int(ph): dict(d) for ph, d in ph_map.items() if d},
            "compact_hy": compact_hy,
            "ring_meta": sorted(ring_meta.get(pid, []), key=lambda x: x[0]),
            "seasons": s_list,
        })

    def compute_pool_po_elevation(pool_objs: list[dict], include_live: bool = True) -> dict[str, tuple[float | None, int, int]]:
        """Mirror JS computePlayoffElevation + within-pool OLS stats bit-for-bit for precomputed leaderboard hydration."""
        po_w = 0.0
        rs_sum = 0.0
        po_sum = 0.0
        for p in pool_objs:
            for s in p["seasons"]:
                if (not include_live) and s.get("live_prog", 0.0) > 0:
                    continue
                if s["po_mp"] >= 40 and s["est_po"] != 1:
                    rs_sum += s["rs_z"] * s["po_mp"]
                    po_sum += s["po_z"] * s["po_mp"]
                    po_w += s["po_mp"]
        rs_mu = (rs_sum / po_w) if po_w > 0 else 0.7
        po_mu = (po_sum / po_w) if po_w > 0 else 0.2
        rs_var = 0.0
        po_var = 0.0
        cov = 0.0
        for p in pool_objs:
            for s in p["seasons"]:
                if (not include_live) and s.get("live_prog", 0.0) > 0:
                    continue
                if s["po_mp"] >= 40 and s["est_po"] != 1:
                    dr = s["rs_z"] - rs_mu
                    dp = s["po_z"] - po_mu
                    rs_var += s["po_mp"] * dr * dr
                    po_var += s["po_mp"] * dp * dp
                    cov += s["po_mp"] * dr * dp
        rs_sd = max(0.5, math.sqrt(rs_var / po_w)) if po_w > 0 else 1.15
        po_sd = max(0.5, math.sqrt(po_var / po_w)) if po_w > 0 else 0.95
        corr = clamp((cov / po_w) / (rs_sd * po_sd), 0.4, 0.95) if po_w > 0 else 0.72

        out: dict[str, tuple[float | None, int, int]] = {}
        for p in pool_objs:
            num = 0.0
            pmp = 0.0
            for s in p["seasons"]:
                if (not include_live) and s.get("live_prog", 0.0) > 0:
                    continue
                if s["po_mp"] >= 40 and s["est_po"] != 1:
                    z_rs = (s["rs_z"] - rs_mu) / rs_sd
                    z_po = (s["po_z"] - po_mu) / po_sd
                    num += (z_po - corr * z_rs) * s["po_mp"]
                    pmp += s["po_mp"]
            if pmp < 40:
                out[p["id"]] = (None, 0, 0)
            else:
                shrunk = (num / pmp) * (pmp / (pmp + 700.0))
                out[p["id"]] = (round(shrunk, 4), int(round(pmp)), 1 if pmp >= 500 else 0)
        return out

    # Compute Completed-Only ranks (through 2025-26) first, then default Live All-Time & Post-Merger ranks
    ranked_all_comp = score_pool(players_all, DEFAULT_WEIGHTS, include_live=False)
    comp_rank_map = {p["id"]: p["_rank"] for p in ranked_all_comp}
    comp_psi_map = {p["id"]: round(p["_psi"], 2) for p in ranked_all_comp}

    ranked_all = score_pool(players_all, DEFAULT_WEIGHTS, include_live=True)
    all_rank_map = {p["id"]: (p["_rank"], p["_psi"], p["_ab_idx"], p["_hn_idx"], p["_pk_n"], p["_cm_n"], p["_mn_n"], p["_honors_raw"], p["_peak_raw"], p["_cum_raw"], p["_mean_raw"]) for p in ranked_all}
    all_po_elev_map = compute_pool_po_elevation(ranked_all, include_live=True)
    bench_all = {
        "maxPeak": round(top5_anchor([p["_peak_raw"] for p in ranked_all], DEFAULT_WEIGHTS["norm_mode"]), 6),
        "maxCum": round(top5_anchor([p["_cum_raw"] for p in ranked_all], DEFAULT_WEIGHTS["norm_mode"]), 6),
        "maxMean": round(top5_anchor([p["_mean_raw"] for p in ranked_all], DEFAULT_WEIGHTS["norm_mode"]), 6),
        "maxAb": round(top5_anchor([p["_ab_blend"] for p in ranked_all], DEFAULT_WEIGHTS["norm_mode"]), 6),
        "maxHon": round(top5_anchor([p["_honors_raw"] for p in ranked_all], DEFAULT_WEIGHTS["norm_mode"]), 6),
        "normMode": DEFAULT_WEIGHTS["norm_mode"],
        "n": len(ranked_all),
    }

    pm_subset = [p for p in players_all if p["pm"] == 1]
    ranked_pm = score_pool(pm_subset, DEFAULT_WEIGHTS, include_live=True)
    pm_rank_map = {p["id"]: (p["_rank"], p["_psi"], p["_ab_idx"], p["_hn_idx"], p["_pk_n"], p["_cm_n"], p["_mn_n"], p["_honors_raw"], p["_peak_raw"], p["_cum_raw"], p["_mean_raw"]) for p in ranked_pm}
    pm_po_elev_map = compute_pool_po_elevation(ranked_pm, include_live=True)
    bench_pm = {
        "maxPeak": round(top5_anchor([p["_peak_raw"] for p in ranked_pm], DEFAULT_WEIGHTS["norm_mode"]), 6),
        "maxCum": round(top5_anchor([p["_cum_raw"] for p in ranked_pm], DEFAULT_WEIGHTS["norm_mode"]), 6),
        "maxMean": round(top5_anchor([p["_mean_raw"] for p in ranked_pm], DEFAULT_WEIGHTS["norm_mode"]), 6),
        "maxAb": round(top5_anchor([p["_ab_blend"] for p in ranked_pm], DEFAULT_WEIGHTS["norm_mode"]), 6),
        "maxHon": round(top5_anchor([p["_honors_raw"] for p in ranked_pm], DEFAULT_WEIGHTS["norm_mode"]), 6),
        "normMode": DEFAULT_WEIGHTS["norm_mode"],
        "n": len(ranked_pm),
    }

    # -----------------------------------------------------------------------
    # 7. Export Compact JSON, Daily Rank Snapshot Archive, Audit Report & Top 100 CSVs
    # -----------------------------------------------------------------------
    print("7/8 Exporting All-Time + Post-Merger PSI v1.4 JSON database, rank snapshots and Top 100 CSVs...", flush=True)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_CSV_ALL.parent.mkdir(parents=True, exist_ok=True)

    export_players = []
    lb_players = []
    seasons_modern: dict[str, dict] = {}
    seasons_classic: dict[str, dict] = {}

    for p in ranked_all:
        r_all, psi_all, ab_all, hn_all, pk_all, cm_all, mn_all, hraw_all, pkraw_all, cmraw_all, mnraw_all = all_rank_map[p["id"]]
        pm_rec = pm_rank_map.get(p["id"])
        r_pm = pm_rec[0] if pm_rec else 0
        r_comp = comp_rank_map.get(p["id"], 0)

        compact_h = {k: (round(v, 3) if isinstance(v, float) and v != int(v) else int(v)) for k, v in p["h_tot"].items() if v}
        # Only store per-phase `he` if player has any non-modern honors (ph > 0); otherwise phase 0 == compact_h!
        has_non_modern_h = any(ph != 0 for ph in p["he_raw"])
        compact_he = None
        if has_non_modern_h:
            compact_he = {
                str(ph): {k: (round(v, 3) if isinstance(v, float) and v != int(v) else int(v)) for k, v in d.items() if v}
                for ph, d in p["he_raw"].items()
            }

        compact_hy = p["compact_hy"]

        # Official Draft Year & Pick
        d_info = draft_by_pid.get(p["id"]) or draft_by_name.get(norm_name(p["name"]))

        # Unique career team list (enables instant team search before lazy seasons chunks hydrate)
        tms_seen: list[str] = []
        for s in p["seasons"]:
            for part in str(s["tm"] or "").split("/"):
                code = part.strip()
                if code and code not in tms_seen:
                    tms_seen.append(code)

        # Compact season row (22 cols):
        # [y, ph, tm, g, mp, po_mp, ppg, rpg, apg, ts, bpm, ws, rs_z, rs_av, po_z, po_av, rts, live_prog, dims10, est_po, gs, pos]
        compact_seasons = [
            [
                s["y"], s["ph"], s["tm"], s["g"], s["mp"], s["po_mp"],
                s["ppg"], s["rpg"], s["apg"], s["ts"], s["bpm"], s["ws"],
                s["rs_z"], s["rs_av"], s["po_z"], s["po_av"], s["rts"], s.get("live_prog", 0),
                [int(round(d * 10)) if d is not None else None for d in s["dims_opt"]],
                s["est_po"],
                s["gs"],
                s["pos"],
            ]
            for s in p["seasons"]
        ]

        has_live_flag = 1 if any(s.get("live_prog", 0) > 0 for s in p["seasons"]) else 0
        has_est_po_flag = 1 if any(s["est_po"] == 1 for s in p["seasons"]) else 0
        pe_all = all_po_elev_map.get(p["id"], (None, 0, 0))
        flags_bits = (1 if pe_all[2] else 0) | (2 if has_live_flag else 0) | (4 if has_est_po_flag else 0)
        pa_arr = [
            round(psi_all, 2), round(ab_all, 1), round(hn_all, 1),
            round(pk_all, 1), round(cm_all, 1), round(mn_all, 1), round(hraw_all, 1),
            round(pe_all[0], 2) if pe_all[0] is not None else None,
            pe_all[1], flags_bits,
        ]
        pp_arr = None
        if pm_rec:
            _, psi_pm, ab_pm, hn_pm, pk_pm, cm_pm, mn_pm, _hraw_pm, *_rest = pm_rec
            pe_pm = pm_po_elev_map.get(p["id"], (None, 0, 0))
            pp_arr = [
                round(psi_pm, 2), round(ab_pm, 1), round(hn_pm, 1),
                round(pk_pm, 1), round(cm_pm, 1), round(mn_pm, 1),
                round(pe_pm[0], 2) if pe_pm[0] is not None else None,
            ]

        base_obj = {
            "r": r_all,
            "rpm": r_pm,
            "rc": r_comp,
            "id": p["id"],
            "n": p["name"],
            "pos": p["pos"],
            "fr": p["from"],
            "to": p["to"],
            "sn": p["seasons_n"],
            "pm": p["pm"],
            "act": p["active"],
            "aba": p["aba"],
            "g": p["g"],
            "mp": p["mp"],
            "pomp": p["po_mp"],
            "ppg": p["ppg"],
            "rpg": p["rpg"],
            "apg": p["apg"],
            "tms": tms_seen,
            "h": compact_h,
        }
        if d_info:
            base_obj["dy"] = d_info[0]
            base_obj["dp"] = d_info[1]

        # Full monolithic row (backward compatibility & tests)
        row_obj = dict(base_obj)
        row_obj["cd"] = p["career_dims"]
        row_obj["pd"] = p["peak_dims"]
        row_obj["s"] = compact_seasons
        if p["ring_meta"]:
            row_obj["rm"] = p["ring_meta"]
        if compact_he is not None:
            row_obj["he"] = compact_he
        if compact_hy:
            row_obj["hy"] = compact_hy
        export_players.append(row_obj)

        # Lightweight leaderboard chunk row (~350KB gz initial wire payload!)
        lb_row = dict(base_obj)
        lb_row["pa"] = pa_arr
        if pp_arr is not None:
            lb_row["pp"] = pp_arr
        lb_players.append(lb_row)

        # Lazy seasons & detail chunk entry (split into modern post-merger vs pre-1976 classic)
        s_entry: dict = {"s": compact_seasons, "cd": p["career_dims"], "pd": p["peak_dims"]}
        if p["ring_meta"]:
            s_entry["rm"] = p["ring_meta"]
        if compact_hy:
            s_entry["hy"] = compact_hy
        if compact_he is not None:
            s_entry["he"] = compact_he
        if p["pm"] == 1:
            seasons_modern[p["id"]] = s_entry
        else:
            seasons_classic[p["id"]] = s_entry

    meta_obj = {
        "version": "PSI v1.4",
        "completed_through": "2025-26",
        "completed_season": MAX_COMPLETED_SEASON,
        "live_season": live_season,
        "alltime_count": len(export_players),
        "postmerger_count": len(ranked_pm),
        "season_cols": [
            "y", "ph", "tm", "g", "mp", "po_mp", "ppg", "rpg", "apg", "ts", "bpm", "ws",
            "rs_z", "rs_av", "po_z", "po_av", "rts", "live_prog", "dims10", "est_po", "gs", "pos",
        ],
        "dim_labels": ["Scoring & Creation", "Defense", "Playmaking", "Off. Impact", "Rebounding"],
        "honor_keys": honor_keys_list,
        "honor_avail": honor_avail_map,
        "franchises": FRANCHISES_META,
        "team_alias": TEAM_ALIAS,
        "live": {
            "enabled": live_rs_count > 0,
            "season": live_season,
            "season_label": live_meta.get("live_season_label", ""),
            "source_mode": live_meta.get("source_mode", ""),
            "source_updated_utc": live_meta.get("source_updated_utc", ""),
            "latest_game_date": live_meta.get("latest_game_date", ""),
            "completed_games": live_meta.get("completed_games", 0),
            "in_progress_games": live_meta.get("in_progress_games", 0),
            "season_progress": live_prog,
            "has_live_playoffs": has_live_po,
            "live_rs_players": live_rs_count,
            "data_version": live_meta.get("data_version", 0),
        },
    }

    if with_monolith:
        payload = {
            "meta": meta_obj,
            "defaults": DEFAULT_WEIGHTS,
            "players": export_players,
        }
        atomic_write_json(OUT_JSON, payload)

    # Emit split content-hashed immutable chunks + manifest.json (fast ~350KB gz initial load!)
    OUT_CHUNKS_DIR.mkdir(parents=True, exist_ok=True)
    lb_payload = {
        "meta": meta_obj,
        "defaults": DEFAULT_WEIGHTS,
        "benchmarks": {"alltime": bench_all, "postmerger": bench_pm},
        "players": lb_players,
    }
    chunk_specs = {
        "leaderboard": lb_payload,
        "seasons_modern": seasons_modern,
        "seasons_classic": seasons_classic,
    }
    chunk_manifest_paths: dict[str, str] = {}
    chunk_sizes: dict[str, int] = {}
    written_files: set[str] = set()
    for cname, cdata in chunk_specs.items():
        raw_bytes = json.dumps(cdata, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        h8 = hashlib.sha256(raw_bytes).hexdigest()[:8]
        fname = f"{cname}.{h8}.json"
        fpath = OUT_CHUNKS_DIR / fname
        atomic_write_bytes(fpath, raw_bytes)
        written_files.add(fname)
        chunk_manifest_paths[cname] = f"chunks/{fname}"
        chunk_sizes[cname] = len(raw_bytes)

    # Prune stale hashed chunk files so repository & CDN never accumulate dead snapshots
    for old_f in OUT_CHUNKS_DIR.glob("*.json"):
        if old_f.name not in written_files:
            try:
                old_f.unlink()
            except OSError:
                pass

    manifest_payload = {
        "version": "PSI v1.4",
        "data_version": live_meta.get("data_version", 0),
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "alltime_count": len(export_players),
        "postmerger_count": len(ranked_pm),
        "chunks": chunk_manifest_paths,
        "sizes": chunk_sizes,
    }
    atomic_write_json(OUT_MANIFEST, manifest_payload, indent=2)
    print(
        f"   Split chunks ready: leaderboard={chunk_sizes['leaderboard']:,} B | "
        f"seasons_modern={chunk_sizes['seasons_modern']:,} B | "
        f"seasons_classic={chunk_sizes['seasons_classic']:,} B -> {OUT_MANIFEST}",
        flush=True,
    )

    # Emit structured build audit report (unresolved names, rookie splits, database counts)
    unresolved_summary = {
        src: sorted({(x["name"], x["norm"], x["season"]) for x in items})
        for src, items in sorted(unresolved_by_source.items())
        if items
    }
    audit_payload = {
        "version": "PSI v1.4",
        "alltime_count": len(export_players),
        "postmerger_count": len(ranked_pm),
        "live_rs_players": live_rs_count,
        "live_rookies_added": live_rookies_added,
        "unresolved_total": sum(len(v) for v in unresolved_summary.values()),
        "unresolved_by_source": {
            src: [{"name": n, "norm": nm, "season": yr} for n, nm, yr in lst]
            for src, lst in unresolved_summary.items()
        },
    }
    atomic_write_json(AUDIT_REPORT, audit_payload, indent=2)
    print(
        f"   Audit report: {audit_payload['unresolved_total']} unique unresolved rows across "
        f"{len(unresolved_summary)} sources -> {AUDIT_REPORT}",
        flush=True,
    )

    # Maintain Rolling Daily Rank Snapshot Archive for "Overnight Movers & Shakers"
    hist_obj = {"snapshots": []}
    if RANK_HISTORY_PROC.exists():
        try:
            hist_obj = json.loads(RANK_HISTORY_PROC.read_text(encoding="utf-8"))
        except Exception:
            hist_obj = {"snapshots": []}
    snaps = hist_obj.get("snapshots", [])

    # Keep Top 250 + all live 2026-27 active players in each snapshot
    tracked_ids = {p["id"] for p in ranked_all[:250]} | {
        p["id"] for p in ranked_all if any(s.get("live_prog", 0) > 0 for s in p["seasons"])
    }
    baseline_snap = {
        "date": "2025-26-final",
        "label": "Completed 2025-26 Baseline",
        "completed_games": 0,
        "players": {
            pid: [comp_rank_map[pid], comp_psi_map[pid]]
            for pid in tracked_ids
            if pid in comp_rank_map
        },
    }
    snaps = [s for s in snaps if s.get("date") != "2025-26-final"]
    snaps.insert(0, baseline_snap)

    if live_rs_count > 0:
        live_date = live_meta.get("latest_game_date") or "live-current"
        today_snap = {
            "date": live_date,
            "label": f"{live_meta.get('live_season_label', '2026-27')} Live · Through {live_date} ({live_meta.get('completed_games', 0)} Finals)",
            "updated_utc": live_meta.get("source_updated_utc", ""),
            "completed_games": live_meta.get("completed_games", 0),
            "players": {
                pid: [all_rank_map[pid][0], round(all_rank_map[pid][1], 2)]
                for pid in tracked_ids
                if pid in all_rank_map
            },
        }
        snaps = [s for s in snaps if s.get("date") != live_date]
        snaps.append(today_snap)
        # Keep baseline + last 45 game dates
        if len(snaps) > 46:
            snaps = [snaps[0]] + snaps[-45:]

    hist_obj = {"snapshots": snaps}
    atomic_write_json(RANK_HISTORY_PROC, hist_obj)
    atomic_write_json(RANK_HISTORY_APP, hist_obj)

    def write_csv(path: Path, rlist: list[dict], rmap: dict):
        buf = io.StringIO()
        w = csv.writer(buf, lineterminator="\n")
        w.writerow(["Rank", "Player", "From", "To", "Seasons", "PostMerger", "ABA", "PSI", "AbilityIdx", "HonorsIdx", "Prime7", "Cumul", "BayesCons", "HonorsRaw", "Rings", "FMVP", "MVP"])
        for p in rlist[:100]:
            rk, psi, ab, hn, pk, cm, mn, hraw = rmap[p["id"]][:8]
            h = p["h_tot"]
            rings = int(h.get("champ_count", 0) + h.get("aba_champ_count", 0))
            w.writerow([rk, p["name"], p["from"], p["to"], p["seasons_n"], p["pm"], p["aba"], round(psi, 2), round(ab, 2), round(hn, 2), round(pk, 1), round(cm, 1), round(mn, 1), round(hraw, 1), rings, int(h.get("fmvp", 0)), int(h.get("mvp", 0))])
        atomic_write_text(path, buf.getvalue())

    write_csv(OUT_CSV_ALL, ranked_all, all_rank_map)
    write_csv(OUT_CSV_PM, ranked_pm, pm_rank_map)
    if with_monolith and OUT_JSON.exists():
        print(f"   Saved optional monolith {OUT_JSON} ({OUT_JSON.stat().st_size:,} B)", flush=True)

    # -----------------------------------------------------------------------
    # 8. Print Dual Calibration Audits (All-Time Top 35 + Post-Merger Top 25 + Stress Tests)
    # -----------------------------------------------------------------------
    def print_board(title: str, rlist: list[dict], rmap: dict, limit: int = 30):
        print(f"\n================ {title} ================")
        print(f"{'Rk':>3} {'Player':<24} {'Span':<9} {'PSI':>6} | {'Abil':>5} {'Prm7':>5} {'Cum':>5} {'Cons':>5} | {'Hon':>5} {'HRaw':>6} | {'Ring':>4} {'FMVP':>4} {'MVP':>3}")
        print("-" * 108)
        for p in rlist[:limit]:
            rk, psi, ab, hn, pk, cm, mn, hraw = rmap[p["id"]][:8]
            h = p["h_tot"]
            rings = int(h.get("champ_count", 0) + h.get("aba_champ_count", 0))
            span = f"{p['from']}-{str(p['to'])[-2:]}"
            print(f"{rk:>3} {p['name']:<24} {span:<9} {psi:>6.2f} | {ab:>5.1f} {pk:>5.1f} {cm:>5.1f} {mn:>5.1f} | {hn:>5.1f} {hraw:>6.1f} | {rings:>4} {int(h.get('fmvp', 0)):>4} {int(h.get('mvp', 0)):>3}")

    print_board("ALL-TIME TOP 35 (1947-2027 · PSI v1.4)", ranked_all, all_rank_map, 35)
    print_board("POST-MERGER TOP 25 (1976-2027 · PSI v1.4)", ranked_pm, pm_rank_map, 25)

    # Diagnostic: Key Legends, Active Prime Stars & Historical Comparisons
    by_n = {p["name"]: p for p in ranked_all}
    print("\n=== PSI v1.4 DIAGNOSTIC: Legends, Active Prime Stars & Edge Cases ===")
    for nm in [
        "Michael Jordan", "LeBron James", "Kareem Abdul-Jabbar", "Bill Russell", "Wilt Chamberlain",
        "Tim Duncan", "Magic Johnson", "Shaquille O'Neal", "Larry Bird", "Kobe Bryant",
        "Hakeem Olajuwon", "Stephen Curry", "Nikola Jokić", "Kevin Durant", "Dirk Nowitzki",
        "Chris Paul", "John Stockton", "Jerry West", "Oscar Robertson", "Julius Erving",
        "Giannis Antetokounmpo", "Shai Gilgeous-Alexander", "Luka Dončić", "Victor Wembanyama",
        "Robert Horry",
    ]:
        p = by_n.get(nm)
        if not p:
            print(f"  [MISSING] {nm}")
            continue
        rk, psi, ab, hn, pk, cm, mn, hraw = all_rank_map[p["id"]][:8]
        pm_r = pm_rank_map[p["id"]][0] if p["id"] in pm_rank_map else "Pre76"
        print(f"  AllTime #{rk:<4} (PM #{str(pm_r):<5}) {nm:<24} PSI={psi:>5.2f} | Abil={ab:>5.1f} [Prm7={pk:.1f} Cm={cm:.1f} Cons={mn:.1f}] | Hon={hn:>5.1f} ({hraw:.1f})")

    # Championship Context & Archetype Audit
    print(f"\n=== CHAMPIONSHIP CONTEXT ARCHETYPE AUDIT (Teammate Support mean={sup_mean:.2f}, std={sup_std:.2f}) ===")
    spot_yrs = {1991, 1994, 1996, 2000, 2003, 2004, 2008, 2011, 2012, 2014, 2016, 2017, 2022, 2023, 2024, 2025, 2026}
    for yr, tm_c, lg_f, arch, top_sh, top_sup, top_pts in sorted(champ_team_audit):
        if lg_f == "NBA" and yr in spot_yrs:
            print(f"  {yr} {tm_c:<3} | {arch:<11} | #1 Share={top_sh*100:4.1f}% | #1 Support={top_sup:4.2f} | #1 Ring Pts={top_pts:4.1f}")

    # Verify MJ Full Career vs Bulls-Only (Wizards Accountability Test under Smooth Bayesian Consistency)
    mj = by_n["Michael Jordan"]
    s_bulls = [s for s in mj["seasons"] if s["y"] <= 1998]
    p_dec, c_dec, prior, mode = DEFAULT_WEIGHTS["prime_decay"], DEFAULT_WEIGHTS["cum_decay"], DEFAULT_WEIGHTS["bayes_prior"], DEFAULT_WEIGHTS["norm_mode"]
    anc_pk = top5_anchor([p["_peak_raw"] for p in ranked_all], mode)
    anc_cm = top5_anchor([p["_cum_raw"] for p in ranked_all], mode)
    anc_mn = top5_anchor([p["_mean_raw"] for p in ranked_all], mode)
    anc_ab = top5_anchor([p["_ab_blend"] for p in ranked_all], mode)
    a_b = [s["a"] for s in s_bulls]
    sw_b = [clamp((s["mp"] + s["po_mp"]) / 1000.0, 0.25, 1.0) for s in s_bulls]
    spk_b = sorted((max(0.0, v) for v in a_b), reverse=True)
    pk_b = sum(spk_b[k] * (p_dec ** k) for k in range(min(len(spk_b), 7)))
    cm_b = sum(v * (c_dec ** i) for i, v in enumerate(sorted((v for v in a_b if v >= 0), reverse=True)))
    mn_b = sum(a * sw for a, sw in zip(a_b, sw_b)) / (sum(sw_b) + prior)
    ab_blend_b = DEFAULT_WEIGHTS["peak_share"] * robust_scale_value(pk_b, anc_pk, mode) + DEFAULT_WEIGHTS["cum_share"] * robust_scale_value(cm_b, anc_cm, mode) + DEFAULT_WEIGHTS["mean_share"] * robust_scale_value(mn_b, anc_mn, mode)
    ab_b = robust_scale_value(ab_blend_b, anc_ab, mode)
    psi_b = DEFAULT_WEIGHTS["ability_share"] * ab_b + DEFAULT_WEIGHTS["honors_share"] * all_rank_map[mj["id"]][3]
    print(f"\n=== WIZARDS MJ TEST (PSI v1.4 Smooth Bayesian Consistency) ===")
    print(f"  MJ Full Career (15 yrs, w/ Wizards): PSI={all_rank_map[mj['id']][1]:.2f} (Abil={all_rank_map[mj['id']][2]:.2f}, Cons={all_rank_map[mj['id']][6]:.2f})")
    print(f"  MJ Bulls Only  (13 yrs, no Wizards): PSI={psi_b:.2f} (Abil={ab_b:.2f}, Cons={robust_scale_value(mn_b, anc_mn, mode):.2f})")


if __name__ == "__main__":
    _ap = argparse.ArgumentParser(description="Build PSI v1.4 NBA/ABA Player Database")
    _ap.add_argument("--staging-status", type=Path, default=None, help="Optional pending live_status.json staging path")
    _ap.add_argument("--with-monolith", action="store_true", help="Also write legacy monolithic app/data/psi_database.json")
    _args = _ap.parse_args()
    main(staging_status_path=_args.staging_status, with_monolith=_args.with_monolith)
