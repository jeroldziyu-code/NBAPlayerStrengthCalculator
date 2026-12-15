"""Resilient Live NBA Stats Provider Abstraction (PSI v1.4).

Eliminates single-point-of-failure dependency on a single third-party mirror:
  1. Primary: `BillMillProvider` (fast ~140 KB Parquet mirror of official stats.nba.com)
  2. Direct Scoreboard Probe: `probe_direct_nba_cdn()` (official cdn.nba.com live scoreboard)
  3. Optional Fallback: `SwarNbaApiProvider` (uses optional `nba_api` package directly against
     stats.nba.com if primary mirror is unavailable and `nba_api` is installed)
"""

from __future__ import annotations

import abc
import csv
import datetime as dt
import gzip
import io
import json
import os
import time
import urllib.request
from pathlib import Path

import duckdb

from .io_utils import atomic_write_bytes, atomic_write_text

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


def _sql_path(p: Path) -> str:
    rp = p.resolve()
    s = str(rp).replace("\\", "/")
    if "'" in s:
        raise ValueError(f"Unsafe quote in path: {s}")
    return s


class LiveStatsProvider(abc.ABC):
    """Abstract interface for fetching current-season NBA regular-season & playoff aggregates."""

    name: str = "abstract"

    @abc.abstractmethod
    def check_metadata(self) -> dict:
        """Return {'live_season': int, 'season_label': str, 'source_updated_utc': str}."""

    @abc.abstractmethod
    def sync_season_csvs(
        self,
        live_season: int,
        work_dir: Path,
        rs_csv: Path,
        po_csv: Path,
    ) -> dict:
        """Write live_season_rs.csv & live_season_po.csv atomically and return summary metrics."""


class BillMillProvider(LiveStatsProvider):
    """Primary automated Parquet mirror of official stats.nba.com (~140 KB total)."""

    name = "billmill"

    def __init__(self, base_url: str = BILLMILL_BASE):
        self.base_url = base_url.rstrip("/")

    def check_metadata(self) -> dict:
        meta = json.loads(fetch_bytes(f"{self.base_url}/metadata.json", timeout=15))
        ds = meta.get("datasets", {})
        pss_meta = ds.get("player_season_stats", {})
        games_meta = ds.get("games", {})
        live_season = int(pss_meta.get("last_season", 2027))
        source_updated = pss_meta.get("updated") or games_meta.get("updated") or ""
        season_label = f"{live_season - 1}-{str(live_season)[-2:]}"
        return {
            "live_season": live_season,
            "season_label": season_label,
            "source_updated_utc": source_updated,
        }

    def sync_season_csvs(
        self,
        live_season: int,
        work_dir: Path,
        rs_csv: Path,
        po_csv: Path,
    ) -> dict:
        work_dir.mkdir(parents=True, exist_ok=True)
        files = {
            "stats": f"stats/player_season_stats/season={live_season}/data.parquet",
            "players": f"stats/player_seasons/season={live_season}/data.parquet",
            "teams": f"stats/team_seasons/season={live_season}/data.parquet",
            "games": f"stats/games/season={live_season}/data.parquet",
            "schedule": f"stats/schedule/season={live_season}/data.parquet",
        }
        local_paths: dict[str, Path] = {}
        for key, rel in files.items():
            dst = work_dir / f"live_{key}_{live_season}.parquet"
            data = fetch_bytes(f"{self.base_url}/{rel}", timeout=25)
            atomic_write_bytes(dst, data)
            local_paths[key] = dst

        con = duckdb.connect()
        con.execute("SET TimeZone='UTC'")
        p_s = _sql_path(local_paths["stats"])
        p_p = _sql_path(local_paths["players"])
        p_t = _sql_path(local_paths["teams"])
        p_g = _sql_path(local_paths["games"])
        p_sc = _sql_path(local_paths["schedule"])

        def export_split(season_type: str, dst_csv: Path) -> int:
            if season_type not in ("regular_season", "playoffs"):
                raise ValueError(f"Unexpected season_type: {season_type}")
            tmp_csv = dst_csv.with_name(f".{dst_csv.name}.{os.getpid()}.tmp")
            tmp_s = _sql_path(tmp_csv)
            try:
                con.execute(
                    f"""
                    CREATE OR REPLACE TEMP VIEW _split_export AS
                    SELECT
                        MAX(s.season) AS season,
                        ANY_VALUE(p.name) AS player_name,
                        STRING_AGG(DISTINCT t.nba_abbrev, '/' ORDER BY s.min ASC) AS team_abbrev,
                        MAX(s.age) AS age,
                        SUM(s.gp) AS gp,
                        SUM(s.w) AS w,
                        SUM(s.l) AS l,
                        SUM(s.min) AS min,
                        SUM(s.poss) AS poss,
                        SUM(s.pts) AS pts,
                        SUM(s.fgm) AS fgm,
                        SUM(s.fga) AS fga,
                        SUM(s.fg3m) AS fg3m,
                        SUM(s.fg3a) AS fg3a,
                        SUM(s.ftm) AS ftm,
                        SUM(s.fta) AS fta,
                        SUM(s.ast) AS ast,
                        SUM(s.tov) AS tov,
                        SUM(s.oreb) AS oreb,
                        SUM(s.dreb) AS dreb,
                        SUM(s.reb) AS reb,
                        SUM(s.stl) AS stl,
                        SUM(s.blk) AS blk,
                        SUM(s.ts_pct * s.min) / NULLIF(SUM(CASE WHEN s.ts_pct IS NOT NULL THEN s.min ELSE 0 END), 0) AS ts_pct,
                        SUM(s.ast_pct * s.min) / NULLIF(SUM(CASE WHEN s.ast_pct IS NOT NULL THEN s.min ELSE 0 END), 0) AS ast_pct,
                        SUM(s.ast_to * s.min) / NULLIF(SUM(CASE WHEN s.ast_to IS NOT NULL THEN s.min ELSE 0 END), 0) AS ast_to,
                        SUM(s.tm_tov_pct * s.min) / NULLIF(SUM(CASE WHEN s.tm_tov_pct IS NOT NULL THEN s.min ELSE 0 END), 0) AS tm_tov_pct,
                        SUM(s.oreb_pct * s.min) / NULLIF(SUM(CASE WHEN s.oreb_pct IS NOT NULL THEN s.min ELSE 0 END), 0) AS oreb_pct,
                        SUM(s.dreb_pct * s.min) / NULLIF(SUM(CASE WHEN s.dreb_pct IS NOT NULL THEN s.min ELSE 0 END), 0) AS dreb_pct,
                        SUM(s.reb_pct * s.min) / NULLIF(SUM(CASE WHEN s.reb_pct IS NOT NULL THEN s.min ELSE 0 END), 0) AS reb_pct,
                        SUM(s.usg_pct * s.min) / NULLIF(SUM(CASE WHEN s.usg_pct IS NOT NULL THEN s.min ELSE 0 END), 0) AS usg_pct,
                        SUM(s.off_rating * s.min) / NULLIF(SUM(CASE WHEN s.off_rating IS NOT NULL THEN s.min ELSE 0 END), 0) AS off_rating,
                        SUM(s.def_rating * s.min) / NULLIF(SUM(CASE WHEN s.def_rating IS NOT NULL THEN s.min ELSE 0 END), 0) AS def_rating,
                        SUM(s.net_rating * s.min) / NULLIF(SUM(CASE WHEN s.net_rating IS NOT NULL THEN s.min ELSE 0 END), 0) AS net_rating,
                        SUM(s.def_ws) AS def_ws,
                        SUM(s.pie * s.min) / NULLIF(SUM(CASE WHEN s.pie IS NOT NULL THEN s.min ELSE 0 END), 0) AS pie,
                        SUM(s.pace * s.min) / NULLIF(SUM(CASE WHEN s.pace IS NOT NULL THEN s.min ELSE 0 END), 0) AS pace
                    FROM read_parquet('{p_s}') s
                    LEFT JOIN read_parquet('{p_p}') p USING (player_id)
                    LEFT JOIN read_parquet('{p_t}') t USING (team_id)
                    WHERE s.season_type = ? AND s.gp > 0 AND s.min > 0
                    GROUP BY s.player_id
                    ORDER BY SUM(s.pts) DESC
                    """,
                    [season_type],
                )
                con.execute(f"COPY _split_export TO '{tmp_s}' (HEADER, DELIMITER ',')")
                row_cnt = int(con.execute("SELECT COUNT(*) FROM _split_export").fetchone()[0])
                os.replace(tmp_csv, dst_csv)
                return row_cnt
            finally:
                if tmp_csv.exists():
                    try:
                        tmp_csv.unlink()
                    except OSError:
                        pass

        rs_rows = export_split("regular_season", rs_csv)
        po_rows = export_split("playoffs", po_csv)

        max_gdate, completed_games = con.execute(
            f"SELECT CAST(MAX(game_date) AS VARCHAR), COUNT(*) FROM read_parquet('{p_g}') WHERE game_type != ?",
            ["preseason"],
        ).fetchone()
        in_progress_games = int(
            con.execute(
                f"SELECT COUNT(*) FROM read_parquet('{p_sc}') WHERE game_type != ? AND status = ?",
                ["preseason", "in_progress"],
            ).fetchone()[0]
            or 0
        )
        max_gp_row = con.execute(
            f"SELECT COALESCE(MAX(gp), 0) FROM read_parquet('{p_s}') WHERE season_type = ?",
            ["regular_season"],
        ).fetchone()
        max_gp = int(max_gp_row[0] or 0)
        season_progress = round(min(1.0, max(0.05, max_gp / 82.0)), 4)

        recent_finals = []
        for row in con.execute(
            f"""
            SELECT CAST(sc.game_date AS VARCHAR),
                   COALESCE(t1.nba_abbrev, '?') || ' @ ' || COALESCE(t2.nba_abbrev, '?') AS matchup,
                   sc.status_text, sc.label
            FROM read_parquet('{p_sc}') sc
            LEFT JOIN read_parquet('{p_t}') t1 ON sc.away_team_id = t1.team_id
            LEFT JOIN read_parquet('{p_t}') t2 ON sc.home_team_id = t2.team_id
            WHERE sc.game_type != ? AND sc.status = ?
            ORDER BY sc.game_date DESC, sc.start_time DESC
            LIMIT 12
            """,
            ["preseason", "final"],
        ).fetchall():
            recent_finals.append({
                "date": row[0],
                "matchup": row[1],
                "status": (row[2] or "Final").strip(),
                "label": (row[3] or "").strip(),
            })

        upcoming_games = []
        for row in con.execute(
            f"""
            SELECT CAST(sc.game_date AS VARCHAR),
                   COALESCE(t1.nba_abbrev, '?') || ' @ ' || COALESCE(t2.nba_abbrev, '?') AS matchup,
                   sc.status, sc.status_text, sc.label
            FROM read_parquet('{p_sc}') sc
            LEFT JOIN read_parquet('{p_t}') t1 ON sc.away_team_id = t1.team_id
            LEFT JOIN read_parquet('{p_t}') t2 ON sc.home_team_id = t2.team_id
            WHERE sc.game_type != ? AND sc.status != ?
            ORDER BY sc.game_date ASC, sc.start_time ASC
            LIMIT 12
            """,
            ["preseason", "final"],
        ).fetchall():
            upcoming_games.append({
                "date": row[0],
                "matchup": row[1],
                "live": row[2] == "in_progress",
                "status": (row[3] or "Scheduled").strip(),
                "label": (row[4] or "").strip(),
            })

        return {
            "rs_rows": rs_rows,
            "po_rows": po_rows,
            "latest_game_date": max_gdate,
            "completed_games": int(completed_games or 0),
            "in_progress_games": in_progress_games,
            "max_player_gp": max_gp,
            "season_progress": season_progress,
            "recent_finals": recent_finals,
            "upcoming_games": upcoming_games,
            "provider_label": "Official stats.nba.com Automated Feed (via NBA Data Mirror)",
        }


class SwarNbaApiProvider(LiveStatsProvider):
    """Graceful fallback provider calling stats.nba.com directly via optional `nba_api`."""

    name = "nba_api"

    @staticmethod
    def is_available() -> bool:
        try:
            import nba_api.stats.endpoints  # noqa: F401
            return True
        except ImportError:
            return False

    def check_metadata(self) -> dict:
        """Probe live NBA reachability and return a deterministic game-date + finals stamp."""
        now = dt.datetime.now(dt.timezone.utc)
        live_season = now.year + 1 if now.month >= 10 else now.year
        season_label = f"{live_season - 1}-{str(live_season)[-2:]}"

        cdn = probe_direct_nba_cdn()
        if cdn.get("reachable"):
            gdate = str(cdn.get("game_date") or now.strftime("%Y-%m-%d"))
            finals = int(cdn.get("final_games") or 0)
            return {
                "live_season": live_season,
                "season_label": season_label,
                "source_updated_utc": f"{gdate}#finals={finals}",
            }

        # Fallback reachability probe via stats.nba.com scoreboardv2 when cdn.nba.com is unavailable
        from nba_api.stats.endpoints import scoreboardv2

        day_str = now.strftime("%Y-%m-%d")
        sb = scoreboardv2.ScoreboardV2(game_date=day_str, timeout=12).get_normalized_dict()
        headers = sb.get("GameHeader", [])
        finals = sum(1 for g in headers if str(g.get("GAME_STATUS_ID")) == "3")
        return {
            "live_season": live_season,
            "season_label": season_label,
            "source_updated_utc": f"{day_str}#finals={finals}",
        }

    def sync_season_csvs(
        self,
        live_season: int,
        work_dir: Path,
        rs_csv: Path,
        po_csv: Path,
    ) -> dict:
        from nba_api.stats.endpoints import leaguedashplayerstats

        season_str = f"{live_season - 1}-{str(live_season)[-2:]}"
        headers = [
            "season", "player_name", "team_abbrev", "age", "gp", "w", "l", "min", "poss",
            "pts", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "ast", "tov", "oreb", "dreb",
            "reb", "stl", "blk", "ts_pct", "ast_pct", "ast_to", "tm_tov_pct", "oreb_pct",
            "dreb_pct", "reb_pct", "usg_pct", "off_rating", "def_rating", "net_rating",
            "def_ws", "pie", "pace",
        ]

        def fetch_split(season_type_api: str, dst: Path) -> tuple[int, int]:
            base_rows = leaguedashplayerstats.LeagueDashPlayerStats(
                season=season_str,
                season_type_all_star=season_type_api,
                per_mode_detailed="Totals",
                measure_type_detailed_defense="Base",
                timeout=25,
            ).get_normalized_dict().get("LeagueDashPlayerStats", [])
            adv_rows = leaguedashplayerstats.LeagueDashPlayerStats(
                season=season_str,
                season_type_all_star=season_type_api,
                per_mode_detailed="Totals",
                measure_type_detailed_defense="Advanced",
                timeout=25,
            ).get_normalized_dict().get("LeagueDashPlayerStats", [])
            adv_by_id = {r["PLAYER_ID"]: r for r in adv_rows}

            def_by_id: dict = {}
            try:
                def_rows = leaguedashplayerstats.LeagueDashPlayerStats(
                    season=season_str,
                    season_type_all_star=season_type_api,
                    per_mode_detailed="Totals",
                    measure_type_detailed_defense="Defense",
                    timeout=25,
                ).get_normalized_dict().get("LeagueDashPlayerStats", [])
                def_by_id = {r["PLAYER_ID"]: r for r in def_rows}
            except Exception as def_err:
                print(f"[nba_api] Warning: Defense measure fetch failed ({def_err}); DEF_WS left empty.", flush=True)

            buf = io.StringIO()
            w = csv.writer(buf, lineterminator="\n")
            w.writerow(headers)
            cnt = 0
            max_gp = 0
            for b in base_rows:
                gp = int(b.get("GP") or 0)
                mp = float(b.get("MIN") or 0.0)
                if gp <= 0 or mp <= 0:
                    continue
                pid = b["PLAYER_ID"]
                a = adv_by_id.get(pid, {})
                d = def_by_id.get(pid, {})
                max_gp = max(max_gp, gp)
                cnt += 1
                w.writerow([
                    live_season, b.get("PLAYER_NAME", ""), b.get("TEAM_ABBREVIATION", ""),
                    b.get("AGE", ""), gp, b.get("W", 0), b.get("L", 0), mp, a.get("POSS", ""),
                    b.get("PTS", 0), b.get("FGM", 0), b.get("FGA", 0), b.get("FG3M", 0),
                    b.get("FG3A", 0), b.get("FTM", 0), b.get("FTA", 0), b.get("AST", 0),
                    b.get("TOV", 0), b.get("OREB", 0), b.get("DREB", 0), b.get("REB", 0),
                    b.get("STL", 0), b.get("BLK", 0), a.get("TS_PCT", ""), a.get("AST_PCT", ""),
                    a.get("AST_TO", ""), a.get("TM_TOV_PCT", ""), a.get("OREB_PCT", ""),
                    a.get("DREB_PCT", ""), a.get("REB_PCT", ""), a.get("USG_PCT", ""),
                    a.get("OFF_RATING", ""), a.get("DEF_RATING", ""), a.get("NET_RATING", ""),
                    d.get("DEF_WS", ""), a.get("PIE", ""), a.get("PACE", ""),
                ])
            atomic_write_text(dst, buf.getvalue())
            return cnt, max_gp

        rs_rows, max_gp = fetch_split("Regular Season", rs_csv)
        try:
            po_rows, _ = fetch_split("Playoffs", po_csv)
        except Exception:
            atomic_write_text(po_csv, ",".join(headers) + "\n")
            po_rows = 0

        today_str = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
        return {
            "rs_rows": rs_rows,
            "po_rows": po_rows,
            "latest_game_date": today_str,
            "completed_games": 0,
            "in_progress_games": 0,
            "max_player_gp": max_gp,
            "season_progress": round(min(1.0, max(0.05, max_gp / 82.0)), 4),
            "recent_finals": [],
            "upcoming_games": [],
            "provider_label": "Direct stats.nba.com Fallback (nba_api)",
        }
