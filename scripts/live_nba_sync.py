"""Automated Live NBA Sync Pipeline for the NBA Player Strength Calculator (PSI v1.4).

Connects to official NBA game & stats feeds through resilient provider abstractions:
  1. Acquires a cross-platform OS file lock (data/.sync.lock) so concurrent daemon/cron runs never race.
  2. Probes official NBA.com live scoreboard CDN (cdn.nba.com) when accessible.
  3. Syncs official stats.nba.com current-season stats via `BillMillProvider` (primary) with
     automatic graceful fallback to `SwarNbaApiProvider` when `nba_api` is installed.
  4. Stages pending live status into .pending_live_status.json, rebuilds split PSI chunks atomically,
     and flips live_status.json LAST as the atomic publication commit pointer.

Usage:
  python scripts/live_nba_sync.py             # Check for updates; rebuild only if new finals exist
  python scripts/live_nba_sync.py --force     # Force refresh & rebuild immediately
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import subprocess
import sys
import time
from pathlib import Path

from io_utils import SyncLockError, atomic_write_json, os_file_lock
from psi_core.providers import (
    BillMillProvider,
    LiveStatsProvider,
    SwarNbaApiProvider,
    probe_direct_nba_cdn,
)

ROOT = Path(__file__).resolve().parent.parent
BILLMILL_DIR = ROOT / "data" / "raw" / "billmill"
PROCESSED_DIR = ROOT / "data" / "processed"
STATUS_FILE = PROCESSED_DIR / "live_status.json"
PENDING_STATUS_FILE = PROCESSED_DIR / ".pending_live_status.json"
APP_STATUS_FILE = ROOT / "app" / "data" / "live_status.json"
LOCK_FILE = ROOT / "data" / ".sync.lock"
BUILD_SCRIPT = ROOT / "scripts" / "build_psi_database.py"


def load_prev_status() -> dict:
    if STATUS_FILE.exists():
        try:
            return json.loads(STATUS_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}


def resolve_live_provider(providers: list[LiveStatsProvider] | None = None) -> tuple[LiveStatsProvider, dict]:
    """Probe providers in priority order; returns (active_provider, metadata_dict)."""
    chain = providers or (
        [BillMillProvider()] + ([SwarNbaApiProvider()] if SwarNbaApiProvider.is_available() else [])
    )
    last_err: Exception | None = None
    for prov in chain:
        try:
            meta = prov.check_metadata()
            return prov, meta
        except Exception as err:
            last_err = err
            print(f"[live_sync] Provider '{prov.name}' unavailable: {err}", flush=True)
    raise RuntimeError(f"All live NBA providers failed; last error: {last_err}") from last_err


def sync_live_nba(force: bool = False, rebuild: bool = True, providers: list[LiveStatsProvider] | None = None) -> dict:
    t0 = time.time()
    BILLMILL_DIR.mkdir(parents=True, exist_ok=True)
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    APP_STATUS_FILE.parent.mkdir(parents=True, exist_ok=True)

    try:
        with os_file_lock(LOCK_FILE, blocking=False):
            return _sync_live_nba_locked(force=force, rebuild=rebuild, t0=t0, providers=providers)
    except SyncLockError:
        print("Sync already in progress in another process; skipping duplicate run.", flush=True)
        prev = load_prev_status()
        prev["changed"] = False
        prev["lock_busy"] = True
        return prev


def _sync_live_nba_locked(
    force: bool,
    rebuild: bool,
    t0: float,
    providers: list[LiveStatsProvider] | None = None,
) -> dict:
    prev = load_prev_status()

    # 1. Resolve resilient live provider & check lightweight metadata (<1s)
    provider, meta = resolve_live_provider(providers)
    live_season = int(meta["live_season"])
    source_updated = str(meta.get("source_updated_utc") or "")
    season_label = str(meta.get("season_label") or f"{live_season - 1}-{str(live_season)[-2:]}")

    # 2. Optional direct cdn.nba.com live scoreboard probe
    cdn_info = probe_direct_nba_cdn()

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
        prev["provider"] = provider.name
        prev["changed"] = False
        atomic_write_json(STATUS_FILE, prev, indent=2)
        atomic_write_json(APP_STATUS_FILE, prev, indent=2)
        print(f"Up-to-date ({season_label}, provider={provider.name}, source_updated={source_updated}). No rebuild needed.", flush=True)
        return prev

    # 3. Sync RS & PO live CSVs through active provider (with automatic fallback if primary sync errors)
    try:
        sync_res = provider.sync_season_csvs(live_season, BILLMILL_DIR, rs_csv, po_csv)
    except Exception as primary_err:
        if provider.name == "billmill" and SwarNbaApiProvider.is_available():
            print(f"[live_sync] Primary BillMill sync failed ({primary_err}); falling back to nba_api...", flush=True)
            provider = SwarNbaApiProvider()
            sync_res = provider.sync_season_csvs(live_season, BILLMILL_DIR, rs_csv, po_csv)
        else:
            raise

    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    new_ver = int(prev.get("data_version", 0)) + 1

    # Preserve previous scoreboard telemetry when a fallback provider does not report schedule tables
    completed_games = int(sync_res.get("completed_games") or 0)
    if completed_games == 0 and prev.get("live_season") == live_season:
        completed_games = int(prev.get("completed_games") or 0)
    recent_finals = sync_res.get("recent_finals") or (prev.get("recent_finals", []) if prev.get("live_season") == live_season else [])
    upcoming_games = sync_res.get("upcoming_games") or (prev.get("upcoming_games", []) if prev.get("live_season") == live_season else [])

    status = {
        "data_version": new_ver,
        "provider": provider.name,
        "live_season": live_season,
        "live_season_label": season_label,
        "source_mode": (
            f"Direct NBA.com CDN + {sync_res['provider_label']}"
            if cdn_info.get("reachable")
            else sync_res["provider_label"]
        ),
        "source_updated_utc": source_updated,
        "last_sync_utc": now_iso,
        "last_checked_utc": now_iso,
        "latest_game_date": sync_res["latest_game_date"],
        "completed_games": completed_games,
        "in_progress_games": int(sync_res["in_progress_games"] or 0),
        "max_player_gp": int(sync_res["max_player_gp"] or 0),
        "season_progress": sync_res["season_progress"],
        "live_rs_players": int(sync_res["rs_rows"]),
        "live_po_players": int(sync_res["po_rows"]),
        "has_live_playoffs": int(sync_res["po_rows"]) > 0,
        "direct_nba_cdn": cdn_info,
        "recent_finals": recent_finals,
        "upcoming_games": upcoming_games,
        "changed": True,
        "elapsed_sec": round(time.time() - t0, 2),
    }

    # 4. Stage pending status, rebuild PSI v1.4 FIRST, then flip live_status.json atomically LAST!
    if rebuild:
        atomic_write_json(PENDING_STATUS_FILE, status, indent=2)
        try:
            print(
                f"New data synced ({season_label}, provider={provider.name}, {status['completed_games']} games through {status['latest_game_date']}). Rebuilding PSI v1.4 database...",
                flush=True,
            )
            res = subprocess.run(
                [sys.executable, str(BUILD_SCRIPT), "--staging-status", str(PENDING_STATUS_FILE)],
                capture_output=True,
                text=True,
            )
            if res.returncode != 0:
                raise RuntimeError(f"build_psi_database.py failed:\n{res.stderr}\n{res.stdout}")
        finally:
            if PENDING_STATUS_FILE.exists():
                try:
                    PENDING_STATUS_FILE.unlink()
                except OSError:
                    pass

    status["elapsed_sec"] = round(time.time() - t0, 2)
    atomic_write_json(STATUS_FILE, status, indent=2)
    atomic_write_json(APP_STATUS_FILE, status, indent=2)
    print(f"Live sync + PSI rebuild complete in {status['elapsed_sec']}s (v{new_ver}, provider={provider.name})!", flush=True)
    return status


def main():
    ap = argparse.ArgumentParser(description="Live NBA Sync for PSI v1.4 Calculator")
    ap.add_argument("--force", action="store_true", help="Force download and rebuild even if timestamp unchanged")
    ap.add_argument("--no-rebuild", action="store_true", help="Only fetch live CSVs without running build_psi_database.py")
    args = ap.parse_args()
    sync_live_nba(force=args.force, rebuild=not args.no_rebuild)


if __name__ == "__main__":
    main()
