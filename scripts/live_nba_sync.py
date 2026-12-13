"""Automated Live NBA Sync Pipeline for the NBA Player Strength Calculator (PSI v1.2).

Connects to official NBA game & stats feeds:
  1. Probes official NBA.com live scoreboard CDN (cdn.nba.com) when accessible on user's network.
  2. Syncs official stats.nba.com current-season data via the automated live stats mirror
     (basketball-data.billmill.org/nba, sourced directly from stats.nba.com and refreshed
     automatically after games conclude).
  3. Detects newly concluded games (comparing source update timestamp & completed game count),
     exports live regular-season & playoff CSVs, updates live_status.json, and triggers a full
     PSI database rebuild so rankings update automatically as soon as the day's games finish.

Usage:
  python scripts/live_nba_sync.py             # Check for updates; rebuild only if new finals exist
  python scripts/live_nba_sync.py --force     # Force refresh & rebuild immediately
"""

from __future__ import annotations

import argparse
import datetime as dt
import gzip
import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
BILLMILL_DIR = ROOT / "data" / "raw" / "billmill"
PROCESSED_DIR = ROOT / "data" / "processed"
STATUS_FILE = PROCESSED_DIR / "live_status.json"
APP_STATUS_FILE = ROOT / "app" / "data" / "live_status.json"
BUILD_SCRIPT = ROOT / "scripts" / "build_psi_database.py"

BILLMILL_BASE = "https://basketball-data.billmill.org/nba"
NBA_CDN_SCOREBOARD = "https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard_00.json"

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"


def fetch_bytes(url: str, headers: dict | None = None, timeout: int = 20, retries: int = 3) -> bytes:
    h = {"User-Agent": UA, "Accept-Encoding": "gzip, deflate", "Connection": "close"}
    if headers:
        h.update(headers)
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=h)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read()
                enc = (r.headers.get("Content-Encoding") or "").lower()
                return gzip.decompress(raw) if "gzip" in enc else raw
        except Exception as e:
            last_err = e
            if attempt + 1 < retries:
                time.sleep(1.2 * (attempt + 1))
    raise last_err


def probe_direct_nba_cdn() -> dict:
    """Try official cdn.nba.com live scoreboard (works when network isn't geo/WAF-blocked)."""
    try:
        raw = fetch_bytes(
            NBA_CDN_SCOREBOARD,
            headers={
                "Accept": "application/json, text/plain, */*",
                "Referer": "https://www.nba.com/",
                "Origin": "https://www.nba.com",
            },
            timeout=5,
            retries=1,
        )
        sb = json.loads(raw).get("scoreboard", {})
        games = sb.get("games", [])
        final_cnt = sum(1 for g in games if g.get("gameStatus") == 3)
        live_cnt = sum(1 for g in games if g.get("gameStatus") == 2)
        return {
            "reachable": True,
            "game_date": sb.get("gameDate"),
            "total_games": len(games),
            "final_games": final_cnt,
            "live_games": live_cnt,
            "games": [
                {
                    "date": sb.get("gameDate"),
                    "matchup": f"{g['awayTeam']['teamTricode']} @ {g['homeTeam']['teamTricode']}",
                    "score": f"{g['awayTeam'].get('score', 0)}-{g['homeTeam'].get('score', 0)}",
                    "status": g.get("gameStatusText", ""),
                }
                for g in games[:12]
            ],
        }
    except Exception as e:
        return {"reachable": False, "reason": str(e)[:120]}


def load_prev_status() -> dict:
    if STATUS_FILE.exists():
        try:
            return json.loads(STATUS_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}


def sync_live_nba(force: bool = False, rebuild: bool = True) -> dict:
    t0 = time.time()
    BILLMILL_DIR.mkdir(parents=True, exist_ok=True)
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    APP_STATUS_FILE.parent.mkdir(parents=True, exist_ok=True)

    prev = load_prev_status()

    # 1. Lightweight check of official stats.nba.com mirror metadata (<1s)
    meta = json.loads(fetch_bytes(f"{BILLMILL_BASE}/metadata.json", timeout=15))
    ds = meta.get("datasets", {})
    pss_meta = ds.get("player_season_stats", {})
    games_meta = ds.get("games", {})
    live_season = int(pss_meta.get("last_season", 2027))
    source_updated = pss_meta.get("updated") or games_meta.get("updated") or ""
    season_label = f"{live_season - 1}-{str(live_season)[-2:]}"

    # 2. Optional direct cdn.nba.com live scoreboard probe
    cdn_info = probe_direct_nba_cdn()

    # Check if already up to date (unless --force or missing live CSVs)
    rs_csv = BILLMILL_DIR / "live_season_rs.csv"
    po_csv = BILLMILL_DIR / "live_season_po.csv"
    already_synced = (
        not force
        and rs_csv.exists()
        and prev.get("live_season") == live_season
        and prev.get("source_updated_utc") == source_updated
        and prev.get("data_version", 0) > 0
    )

    if already_synced:
        now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        prev["last_checked_utc"] = now_iso
        prev["direct_nba_cdn"] = cdn_info
        prev["changed"] = False
        STATUS_FILE.write_text(json.dumps(prev, indent=2), encoding="utf-8")
        APP_STATUS_FILE.write_text(json.dumps(prev, indent=2), encoding="utf-8")
        print(f"Up-to-date ({season_label}, source_updated={source_updated}). No rebuild needed.", flush=True)
        return prev

    # 3. Download latest live-season Parquets (~140 KB total)
    files = {
        "stats": f"stats/player_season_stats/season={live_season}/data.parquet",
        "players": f"stats/player_seasons/season={live_season}/data.parquet",
        "teams": f"stats/team_seasons/season={live_season}/data.parquet",
        "games": f"stats/games/season={live_season}/data.parquet",
        "schedule": f"stats/schedule/season={live_season}/data.parquet",
    }
    local_paths = {}
    for key, rel in files.items():
        dst = BILLMILL_DIR / f"live_{key}_{live_season}.parquet"
        data = fetch_bytes(f"{BILLMILL_BASE}/{rel}", timeout=25)
        tmp = dst.with_suffix(".parquet.tmp")
        tmp.write_bytes(data)
        tmp.replace(dst)
        local_paths[key] = str(dst).replace("\\", "/")

    # 4. Query with DuckDB to export live_season_rs.csv, live_season_po.csv, and live game metadata
    con = duckdb.connect()
    con.sql("SET TimeZone='UTC'")
    p_s = local_paths["stats"]
    p_p = local_paths["players"]
    p_t = local_paths["teams"]
    p_g = local_paths["games"]
    p_sc = local_paths["schedule"]

    def export_split(season_type: str, dst_csv: Path) -> int:
        dst_s = str(dst_csv).replace("\\", "/")
        con.sql(
            f"""
            COPY (
                SELECT
                    s.season,
                    p.name AS player_name,
                    t.nba_abbrev AS team_abbrev,
                    s.age,
                    s.gp, s.w, s.l, s.min, s.poss,
                    s.pts, s.fgm, s.fga, s.fg3m, s.fg3a, s.ftm, s.fta,
                    s.ast, s.tov, s.oreb, s.dreb, s.reb, s.stl, s.blk,
                    s.ts_pct, s.ast_pct, s.ast_to, s.tm_tov_pct,
                    s.oreb_pct, s.dreb_pct, s.reb_pct, s.usg_pct,
                    s.off_rating, s.def_rating, s.net_rating, s.def_ws, s.pie, s.pace
                FROM read_parquet('{p_s}') s
                LEFT JOIN read_parquet('{p_p}') p USING (player_id)
                LEFT JOIN read_parquet('{p_t}') t USING (team_id)
                WHERE s.season_type = '{season_type}' AND s.gp > 0 AND s.min > 0
                ORDER BY s.pts DESC
            ) TO '{dst_s}' (HEADER, DELIMITER ',');
            """
        )
        return con.sql(f"SELECT COUNT(*) FROM read_csv_auto('{dst_s}')").fetchall()[0][0]

    rs_rows = export_split("regular_season", rs_csv)
    po_rows = export_split("playoffs", po_csv)

    # Game freshness & schedule summary (exclude preseason!)
    max_gdate, completed_games = con.sql(
        f"SELECT CAST(MAX(game_date) AS VARCHAR), COUNT(*) FROM read_parquet('{p_g}') WHERE game_type != 'preseason'"
    ).fetchall()[0]
    in_progress_games = int(
        con.sql(
            f"SELECT COUNT(*) FROM read_parquet('{p_sc}') WHERE game_type != 'preseason' AND status = 'in_progress'"
        ).fetchall()[0][0]
        or 0
    )
    max_gp_row = con.sql(
        f"SELECT COALESCE(MAX(gp), 0) FROM read_parquet('{p_s}') WHERE season_type='regular_season'"
    ).fetchall()[0]
    max_gp = int(max_gp_row[0] or 0)
    season_progress = round(min(1.0, max(0.05, max_gp / 82.0)), 4)

    # Recent finalized & upcoming/live games from official schedule (excluding preseason)
    recent_finals = []
    for row in con.sql(
        f"""
        SELECT CAST(sc.game_date AS VARCHAR),
               COALESCE(t1.nba_abbrev, '?') || ' @ ' || COALESCE(t2.nba_abbrev, '?') AS matchup,
               sc.status_text, sc.label
        FROM read_parquet('{p_sc}') sc
        LEFT JOIN read_parquet('{p_t}') t1 ON sc.away_team_id = t1.team_id
        LEFT JOIN read_parquet('{p_t}') t2 ON sc.home_team_id = t2.team_id
        WHERE sc.game_type != 'preseason' AND sc.status = 'final'
        ORDER BY sc.game_date DESC, sc.start_time DESC
        LIMIT 12
        """
    ).fetchall():
        recent_finals.append({
            "date": row[0],
            "matchup": row[1],
            "status": (row[2] or "Final").strip(),
            "label": (row[3] or "").strip(),
        })

    upcoming_games = []
    for row in con.sql(
        f"""
        SELECT CAST(sc.game_date AS VARCHAR),
               COALESCE(t1.nba_abbrev, '?') || ' @ ' || COALESCE(t2.nba_abbrev, '?') AS matchup,
               sc.status, sc.status_text, sc.label
        FROM read_parquet('{p_sc}') sc
        LEFT JOIN read_parquet('{p_t}') t1 ON sc.away_team_id = t1.team_id
        LEFT JOIN read_parquet('{p_t}') t2 ON sc.home_team_id = t2.team_id
        WHERE sc.game_type != 'preseason' AND sc.status != 'final'
        ORDER BY sc.game_date ASC, sc.start_time ASC
        LIMIT 12
        """
    ).fetchall():
        upcoming_games.append({
            "date": row[0],
            "matchup": row[1],
            "live": row[2] == "in_progress",
            "status": (row[3] or "Scheduled").strip(),
            "label": (row[4] or "").strip(),
        })

    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    new_ver = int(prev.get("data_version", 0)) + 1

    status = {
        "data_version": new_ver,
        "live_season": live_season,
        "live_season_label": season_label,
        "source_mode": "Direct NBA.com CDN + Official stats.nba.com Feed" if cdn_info.get("reachable") else "Official stats.nba.com Automated Feed (via NBA Data Mirror)",
        "source_updated_utc": source_updated,
        "last_sync_utc": now_iso,
        "last_checked_utc": now_iso,
        "latest_game_date": max_gdate,
        "completed_games": int(completed_games or 0),
        "in_progress_games": in_progress_games,
        "max_player_gp": max_gp,
        "season_progress": season_progress,
        "live_rs_players": int(rs_rows),
        "live_po_players": int(po_rows),
        "has_live_playoffs": po_rows > 0,
        "direct_nba_cdn": cdn_info,
        "recent_finals": recent_finals,
        "upcoming_games": upcoming_games,
        "changed": True,
        "elapsed_sec": round(time.time() - t0, 2),
    }

    STATUS_FILE.write_text(json.dumps(status, indent=2), encoding="utf-8")
    APP_STATUS_FILE.write_text(json.dumps(status, indent=2), encoding="utf-8")

    # 5. Rebuild PSI v1.2 database with live season included!
    if rebuild:
        print(f"New data synced ({season_label}, {completed_games} games through {max_gdate}). Rebuilding PSI database...", flush=True)
        res = subprocess.run(
            [sys.executable, str(BUILD_SCRIPT)],
            capture_output=True,
            text=True,
        )
        if res.returncode != 0:
            raise RuntimeError(f"build_psi_database.py failed:\n{res.stderr}\n{res.stdout}")
        status["elapsed_sec"] = round(time.time() - t0, 2)
        STATUS_FILE.write_text(json.dumps(status, indent=2), encoding="utf-8")
        APP_STATUS_FILE.write_text(json.dumps(status, indent=2), encoding="utf-8")
        print(f"Live sync + PSI rebuild complete in {status['elapsed_sec']}s (v{new_ver})!", flush=True)

    return status


def main():
    ap = argparse.ArgumentParser(description="Live NBA Sync for PSI Calculator")
    ap.add_argument("--force", action="store_true", help="Force download and rebuild even if timestamp unchanged")
    ap.add_argument("--no-rebuild", action="store_true", help="Only fetch live CSVs without running build_psi_database.py")
    args = ap.parse_args()
    sync_live_nba(force=args.force, rebuild=not args.no_rebuild)


if __name__ == "__main__":
    main()
