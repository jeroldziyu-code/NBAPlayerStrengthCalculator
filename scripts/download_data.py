"""Manifest-driven resilient chunked HTTP-Range downloader for NBA/ABA historical CSVs.

Usage:
  python scripts/download_data.py                  # Verify / download all required raw CSVs
  python scripts/download_data.py --write-manifest # Recompute SHA-256 manifest from local raw files
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from io_utils import atomic_write_bytes, atomic_write_json, sha256_file

ROOT = Path(__file__).resolve().parent.parent
BASE_DIR = ROOT / "data" / "raw"
MANIFEST_PATH = ROOT / "data" / "config" / "sources_manifest.json"
SUMITRO_BASE = "https://raw.githubusercontent.com/sumitrodatta/bball-reference-datasets/master/Data"
BILLMILL_BASE = "https://basketball-data.billmill.org/nba"

DEFAULT_SOURCES = [
    ("sumitro/Advanced.csv", f"{SUMITRO_BASE}/Advanced.csv"),
    ("sumitro/Per 100 Poss.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Per 100 Poss.csv')}"),
    ("sumitro/Player Totals.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Player Totals.csv')}"),
    ("sumitro/Player Per Game.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Player Per Game.csv')}"),
    ("sumitro/Player Career Info.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Player Career Info.csv')}"),
    ("sumitro/Player Award Shares.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Player Award Shares.csv')}"),
    ("sumitro/End of Season Teams.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('End of Season Teams.csv')}"),
    ("sumitro/All-Star Selections.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('All-Star Selections.csv')}"),
    ("sumitro/Draft Pick History.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Draft Pick History.csv')}"),
    ("sumitro/Team Summaries.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Team Summaries.csv')}"),
    (
        "raptor/historical_RAPTOR_by_team.csv",
        "https://raw.githubusercontent.com/fivethirtyeight/data/master/nba-raptor/historical_RAPTOR_by_team.csv",
    ),
    (
        "honors/NBA_player_of_the_week_1984_2019.csv",
        "https://raw.githubusercontent.com/jacobbaruch/NBA_data_scraping_and_analysis/master/Player%20of%20the%20week/NBA_player_of_the_week.csv",
    ),
    (
        "brescou/player_stats_advanced_po.csv",
        "https://raw.githubusercontent.com/Brescou/NBA-dataset-stats-player-team/main/player/player_stats_advanced_po.csv",
    ),
    (
        "brescou/player_stats_traditional_po.csv",
        "https://raw.githubusercontent.com/Brescou/NBA-dataset-stats-player-team/main/player/player_stats_traditional_po.csv",
    ),
    (
        "billmill/playoffs_2024_2026.csv",
        "https://raw.githubusercontent.com/jeroldziyu-code/NBAPlayerStrengthCalculator/main/data/raw/billmill/playoffs_2024_2026.csv",
    ),
]

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
CHUNK_SIZE = 200_000


def write_manifest_from_local() -> None:
    entries = []
    for rel, url in DEFAULT_SOURCES:
        p = BASE_DIR / rel
        entries.append({
            "path": rel,
            "url": url,
            "bytes": p.stat().st_size if p.exists() else 0,
            "sha256": sha256_file(p) if p.exists() else "",
        })
    atomic_write_json(MANIFEST_PATH, {"schema_version": 1, "sources": entries}, indent=2)
    print(f"Wrote {MANIFEST_PATH} ({len(entries)} sources)", flush=True)


def load_sources() -> list[dict]:
    if MANIFEST_PATH.exists():
        return json.loads(MANIFEST_PATH.read_text(encoding="utf-8")).get("sources", [])
    return [{"path": rel, "url": url, "bytes": 0, "sha256": ""} for rel, url in DEFAULT_SOURCES]


def get_remote_size(url: str) -> int:
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=15) as r:
                cl = r.headers.get("Content-Length")
                if cl:
                    return int(cl)
        except Exception:
            time.sleep(1.0 * (attempt + 1))
    return -1


def fetch_chunk(url: str, start: int, end: int) -> bytes:
    for attempt in range(5):
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": UA, "Range": f"bytes={start}-{end}"},
            )
            with urllib.request.urlopen(req, timeout=15) as r:
                data = r.read()
                if len(data) == (end - start + 1):
                    return data
        except Exception:
            time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"Chunk {start}-{end} failed for {url}")


def verify_downloaded_sha(data: bytes, expected_sha: str, label: str) -> None:
    if not expected_sha:
        return
    got_sha = hashlib.sha256(data).hexdigest()
    if got_sha != expected_sha.lower():
        raise ValueError(
            f"SHA-256 mismatch for {label}: expected {expected_sha[:12]}, got {got_sha[:12]}"
        )


def download_file(entry: dict, *, verify_sha: bool = True) -> str:
    rel_path = entry["path"]
    url = entry["url"]
    expected_sha = (entry.get("sha256") or "").strip().lower()
    dst = BASE_DIR / rel_path
    dst.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.time()

    if dst.exists():
        if expected_sha and verify_sha and sha256_file(dst) == expected_sha:
            return f"OK (sha256 cache): {rel_path} ({dst.stat().st_size:,} B)"
        if not expected_sha and entry.get("bytes") and dst.stat().st_size == int(entry["bytes"]):
            return f"OK (size cache): {rel_path} ({dst.stat().st_size:,} B)"

    total = get_remote_size(url)
    if total <= 0:
        return f"FAIL (HEAD): {rel_path}"

    if dst.exists() and dst.stat().st_size == total and not expected_sha:
        return f"OK (exact size): {rel_path} ({total:,} B)"

    if total <= 400_000:
        for attempt in range(4):
            try:
                req = urllib.request.Request(
                    url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"}
                )
                with urllib.request.urlopen(req, timeout=20) as r:
                    raw = r.read()
                    enc = (r.headers.get("Content-Encoding") or "").lower()
                    data = gzip.decompress(raw) if "gzip" in enc else raw
                if len(data) == total:
                    if verify_sha and expected_sha:
                        verify_downloaded_sha(data, expected_sha, rel_path)
                    atomic_write_bytes(dst, data)
                    return f"OK (small): {rel_path} ({total:,} B, {time.time()-t0:.1f}s)"
            except ValueError:
                raise
            except Exception:
                time.sleep(1.0 * (attempt + 1))

    ranges = [(i, min(i + CHUNK_SIZE - 1, total - 1)) for i in range(0, total, CHUNK_SIZE)]
    parts = [b""] * len(ranges)
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(fetch_chunk, url, s, e): idx for idx, (s, e) in enumerate(ranges)}
        for fut in as_completed(futs):
            parts[futs[fut]] = fut.result()

    blob = b"".join(parts)
    if len(blob) != total:
        return f"FAIL (size {len(blob)} != {total}): {rel_path}"
    if verify_sha and expected_sha:
        verify_downloaded_sha(blob, expected_sha, rel_path)
    atomic_write_bytes(dst, blob)
    return f"OK (chunked {len(ranges)}x): {rel_path} ({total:,} B, {time.time()-t0:.1f}s)"


def main() -> None:
    ap = argparse.ArgumentParser(description="Manifest-driven raw NBA/ABA dataset downloader")
    ap.add_argument("--write-manifest", action="store_true", help="Write SHA-256 manifest from local files")
    ap.add_argument("--no-verify", action="store_true", help="Skip SHA-256 strict cache verification")
    args = ap.parse_args()
    if args.write_manifest:
        write_manifest_from_local()
        return
    for entry in load_sources():
        try:
            print(download_file(entry, verify_sha=not args.no_verify), flush=True)
        except Exception as e:
            print(f"FAIL: {entry['path']} -> {e}", flush=True)


if __name__ == "__main__":
    main()
