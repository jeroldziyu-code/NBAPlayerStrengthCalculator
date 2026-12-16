"""Canonical PSI v1.4 configuration, era schedules, franchise lineage & default weights."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
RAW = ROOT / "data" / "raw"
SUMITRO = RAW / "sumitro"
ALIASES_CONFIG = ROOT / "data" / "config" / "player_aliases.json"
HEADSHOTS_CONFIG = ROOT / "data" / "config" / "nba_headshots_verified.json"
SEASONAL_HEADSHOTS_CONFIG = ROOT / "data" / "config" / "nba_headshots_seasonal_verified.json"
LOCAL_PORTRAITS_DIR = ROOT / "app" / "assets" / "portraits"

MAX_COMPLETED_SEASON = 2026

SEASON_GAMES = {
    1947: 60, 1948: 48, 1949: 60, 1950: 68, 1951: 68, 1952: 66, 1953: 70,
    1954: 72, 1955: 72, 1956: 72, 1957: 72, 1958: 72, 1959: 72, 1960: 75,
    1961: 79, 1962: 80, 1963: 80, 1964: 80, 1965: 80, 1966: 80, 1967: 81,
    1999: 50, 2012: 66, 2020: 72, 2021: 72,
}


def load_alias_config() -> tuple[dict[str, str], set[str]]:
    if ALIASES_CONFIG.exists():
        cfg = json.loads(ALIASES_CONFIG.read_text(encoding="utf-8"))
        return dict(cfg.get("aliases", {})), set(cfg.get("non_player_honors", []))
    return {}, set()


def load_verified_headshots() -> dict[str, int]:
    """Load build-time verified non-silhouette bbref_id -> NBA PERSON_ID map."""
    if HEADSHOTS_CONFIG.exists():
        cfg = json.loads(HEADSHOTS_CONFIG.read_text(encoding="utf-8"))
        return {str(k): int(v) for k, v in cfg.get("verified_nba_ids", {}).items() if v}
    return {}


def load_seasonal_headshots() -> dict[str, dict]:
    """Load empirically HEAD-verified 2015-16..2026-27 cdn.nba.com per-team/per-season portrait map."""
    if SEASONAL_HEADSHOTS_CONFIG.exists():
        cfg = json.loads(SEASONAL_HEADSHOTS_CONFIG.read_text(encoding="utf-8"))
        raw = cfg.get("players", {})
        if isinstance(raw, dict):
            return raw
    return {}


def scan_local_team_portraits() -> dict[str, list[str]]:
    """Scan self-hosted app/assets/portraits/{pid}/{TEAM}.webp archive for pre-2016 team portraits."""
    out: dict[str, list[str]] = {}
    if not LOCAL_PORTRAITS_DIR.exists():
        return out
    for pid_dir in sorted(LOCAL_PORTRAITS_DIR.iterdir()):
        if not pid_dir.is_dir():
            continue
        tms: list[str] = []
        for f in sorted(pid_dir.glob("*.webp")):
            try:
                if f.stat().st_size >= 300:
                    tm = f.stem.strip().upper()
                    if 2 <= len(tm) <= 4 and tm.isalpha():
                        tms.append(tm)
            except OSError:
                pass
        if tms:
            out[pid_dir.name] = tms
    return out


NAME_ALIASES, NON_PLAYER_HONORS = load_alias_config()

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
#   0 = Modern NBA (1977-present)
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
    "peak_share": 0.40,
    "cum_share": 0.38,
    "mean_share": 0.22,
    "prime_decay": 0.72,
    "cum_decay": 0.92,
    "bayes_prior": 6.0,
    "active_aging_tax": 0.0,
    "weakness_mult": 1.15,
    "norm_mode": "robust",
    "dim_scoring": 0.28,
    "dim_defense": 0.26,
    "dim_playmaking": 0.14,
    "dim_off_impact": 0.21,
    "dim_rebounding": 0.11,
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
        "dynasty_bonus": 10.0,
        "finals_app": 2.5,
        "cfmvp": 3.0,
        "mvp": 10.0,
        "mvp_share_rem": 2.5,
        "dpoy": 5.5,
        "dpoy_share_rem": 1.2,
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
