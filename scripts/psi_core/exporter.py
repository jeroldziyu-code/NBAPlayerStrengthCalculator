"""Atomic chunk, manifest, rank-history, audit report, and CSV exporters for PSI v1.4."""

from __future__ import annotations

import csv
import hashlib
import io
import json
from datetime import datetime, timezone
from pathlib import Path

from .io_utils import atomic_write_bytes, atomic_write_json, atomic_write_text


def write_split_chunks_and_manifest(
    chunks_dir: Path,
    manifest_path: Path,
    chunk_specs: dict[str, object],
    *,
    data_version: int,
    alltime_count: int,
    postmerger_count: int,
) -> dict:
    """Write content-hashed immutable chunks, prune stale chunks, and atomically update manifest.json."""
    chunks_dir.mkdir(parents=True, exist_ok=True)
    chunk_manifest_paths: dict[str, str] = {}
    chunk_sizes: dict[str, int] = {}
    written_files: set[str] = set()

    for cname, cdata in chunk_specs.items():
        raw_bytes = json.dumps(cdata, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        h8 = hashlib.sha256(raw_bytes).hexdigest()[:8]
        fname = f"{cname}.{h8}.json"
        fpath = chunks_dir / fname
        atomic_write_bytes(fpath, raw_bytes)
        written_files.add(fname)
        chunk_manifest_paths[cname] = f"chunks/{fname}"
        chunk_sizes[cname] = len(raw_bytes)

    for old_f in chunks_dir.glob("*.json"):
        if old_f.name not in written_files:
            try:
                old_f.unlink()
            except OSError:
                pass

    manifest_payload = {
        "version": "PSI v1.4",
        "data_version": data_version,
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "alltime_count": alltime_count,
        "postmerger_count": postmerger_count,
        "chunks": chunk_manifest_paths,
        "sizes": chunk_sizes,
    }
    atomic_write_json(manifest_path, manifest_payload, indent=2)
    return manifest_payload


def write_audit_report(
    audit_path: Path,
    *,
    alltime_count: int,
    postmerger_count: int,
    live_rs_count: int,
    live_rookies_added: int,
    unresolved_by_source: dict[str, list[dict]],
) -> dict:
    unresolved_summary = {
        src: sorted({(x["name"], x["norm"], x["season"]) for x in items})
        for src, items in sorted(unresolved_by_source.items())
        if items
    }
    audit_payload = {
        "version": "PSI v1.4",
        "alltime_count": alltime_count,
        "postmerger_count": postmerger_count,
        "live_rs_players": live_rs_count,
        "live_rookies_added": live_rookies_added,
        "unresolved_total": sum(len(v) for v in unresolved_summary.values()),
        "unresolved_by_source": {
            src: [{"name": n, "norm": nm, "season": yr} for n, nm, yr in lst]
            for src, lst in unresolved_summary.items()
        },
    }
    atomic_write_json(audit_path, audit_payload, indent=2)
    return audit_payload


def write_rank_history(
    proc_path: Path,
    app_path: Path,
    *,
    ranked_all: list[dict],
    comp_rank_map: dict[str, int],
    comp_psi_map: dict[str, float],
    all_rank_map: dict[str, tuple],
    live_rs_count: int,
    live_meta: dict,
) -> dict:
    hist_obj = {"snapshots": []}
    if proc_path.exists():
        try:
            hist_obj = json.loads(proc_path.read_text(encoding="utf-8"))
        except Exception:
            hist_obj = {"snapshots": []}
    snaps = hist_obj.get("snapshots", [])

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
        if len(snaps) > 46:
            snaps = [snaps[0]] + snaps[-45:]

    hist_obj = {"snapshots": snaps}
    atomic_write_json(proc_path, hist_obj)
    atomic_write_json(app_path, hist_obj)
    return hist_obj


def write_top100_csv(path: Path, rlist: list[dict], rmap: dict) -> None:
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow([
        "Rank", "Player", "From", "To", "Seasons", "PostMerger", "ABA",
        "PSI", "AbilityIdx", "HonorsIdx", "Prime7", "Cumul", "BayesCons",
        "HonorsRaw", "Rings", "FMVP", "MVP",
    ])
    for p in rlist[:100]:
        rk, psi, ab, hn, pk, cm, mn, hraw = rmap[p["id"]][:8]
        h = p["h_tot"]
        rings = int(h.get("champ_count", 0) + h.get("aba_champ_count", 0))
        w.writerow([
            rk, p["name"], p["from"], p["to"], p["seasons_n"], p["pm"], p["aba"],
            round(psi, 2), round(ab, 2), round(hn, 2), round(pk, 1), round(cm, 1),
            round(mn, 1), round(hraw, 1), rings, int(h.get("fmvp", 0)), int(h.get("mvp", 0)),
        ])
    atomic_write_text(path, buf.getvalue())
