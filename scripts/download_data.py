"""Resilient chunked HTTP-Range downloader for large GitHub raw NBA/ABA CSVs."""
import gzip
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent / "data" / "raw"
SUMITRO_BASE = "https://raw.githubusercontent.com/sumitrodatta/bball-reference-datasets/master/Data"

FILES = [
    ("sumitro/Advanced.csv", f"{SUMITRO_BASE}/Advanced.csv"),
    ("sumitro/Per 100 Poss.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Per 100 Poss.csv')}"),
    ("sumitro/Player Totals.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Player Totals.csv')}"),
    ("sumitro/Player Per Game.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Player Per Game.csv')}"),
    ("sumitro/Player Career Info.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Player Career Info.csv')}"),
    ("sumitro/Player Award Shares.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Player Award Shares.csv')}"),
    ("sumitro/End of Season Teams.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('End of Season Teams.csv')}"),
    ("sumitro/All-Star Selections.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('All-Star Selections.csv')}"),
    ("sumitro/Team Summaries.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Team Summaries.csv')}"),
    ("sumitro/Team Abbrev.csv", f"{SUMITRO_BASE}/{urllib.parse.quote('Team Abbrev.csv')}"),
    (
        "raptor/historical_RAPTOR_by_player.csv",
        "https://raw.githubusercontent.com/fivethirtyeight/data/master/nba-raptor/historical_RAPTOR_by_player.csv",
    ),
    (
        "raptor/modern_RAPTOR_by_player.csv",
        "https://raw.githubusercontent.com/fivethirtyeight/data/master/nba-raptor/modern_RAPTOR_by_player.csv",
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
]

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
CHUNK_SIZE = 200_000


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


def download_file(rel_path: str, url: str) -> str:
    dst = BASE_DIR / rel_path
    dst.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    total = get_remote_size(url)
    if total <= 0:
        return f"FAIL (HEAD): {rel_path}"

    if dst.exists() and dst.stat().st_size == total:
        return f"OK (exact cache): {rel_path} ({total:,} B)"

    # Small file: single gzip request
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
                    dst.write_bytes(data)
                    return f"OK (small): {rel_path} ({total:,} B, {time.time()-t0:.1f}s)"
            except Exception:
                time.sleep(1.0 * (attempt + 1))

    # Chunked parallel Range download for larger files
    ranges = [
        (i, min(i + CHUNK_SIZE - 1, total - 1))
        for i in range(0, total, CHUNK_SIZE)
    ]
    parts = [b""] * len(ranges)
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = {
            ex.submit(fetch_chunk, url, s, e): idx
            for idx, (s, e) in enumerate(ranges)
        }
        for fut in as_completed(futs):
            idx = futs[fut]
            parts[idx] = fut.result()

    blob = b"".join(parts)
    if len(blob) != total:
        return f"FAIL (size {len(blob)} != {total}): {rel_path}"
    tmp = dst.with_suffix(dst.suffix + ".tmp")
    tmp.write_bytes(blob)
    tmp.replace(dst)
    return f"OK (chunked {len(ranges)}x): {rel_path} ({total:,} B, {time.time()-t0:.1f}s)"


def main():
    for rel, url in FILES:
        try:
            print(download_file(rel, url), flush=True)
        except Exception as e:
            print(f"FAIL: {rel} -> {e}", flush=True)


if __name__ == "__main__":
    main()
