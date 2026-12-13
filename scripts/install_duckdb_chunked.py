"""Chunked Range-downloader for duckdb wheel (gzipped PyPI simple API)."""
import gzip
import re
import subprocess
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from download_data import fetch_chunk, get_remote_size

OUT = Path(r"D:\Work\GWork\S011_NBAPlayerStrengthCalculator\data\raw\wheels")
OUT.mkdir(parents=True, exist_ok=True)
UA = "Mozilla/5.0"

req = urllib.request.Request(
    "https://pypi.org/simple/duckdb/",
    headers={"User-Agent": UA, "Accept-Encoding": "gzip"},
)
with urllib.request.urlopen(req, timeout=20) as r:
    raw = r.read()
    html = (gzip.decompress(raw) if "gzip" in (r.headers.get("Content-Encoding") or "") else raw).decode("utf-8", "ignore")

# Find latest cp315 or abi3 win_amd64 wheel
matches = re.findall(r'href="(https://[^"]+(?:cp315|abi3)[^"]*win_amd64\.whl)[^"]*"', html)
if not matches:
    print("No matching cp315/abi3 win_amd64 wheel found!")
    sys.exit(1)

url = matches[-1]
fn = url.split("/")[-1]
total = get_remote_size(url)
dst = OUT / fn
print(f"Downloading {fn} ({total:,} B)...", flush=True)

if not (dst.exists() and dst.stat().st_size == total):
    chunk = 250_000
    ranges = [(i, min(i + chunk - 1, total - 1)) for i in range(0, total, chunk)]
    parts = [b""] * len(ranges)
    t0 = time.time()
    done = 0
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = {ex.submit(fetch_chunk, url, s, e): idx for idx, (s, e) in enumerate(ranges)}
        for fut in as_completed(futs):
            parts[futs[fut]] = fut.result()
            done += 1
            if done % 15 == 0 or done == len(ranges):
                print(f"  {done}/{len(ranges)} chunks ({time.time()-t0:.1f}s)", flush=True)
    blob = b"".join(parts)
    assert len(blob) == total, f"{len(blob)} != {total}"
    dst.write_bytes(blob)
    print(f"Saved wheel: {dst}", flush=True)

venv_py = Path(r"D:\Work\GWork\S011_NBAPlayerStrengthCalculator\.venv\Scripts\python.exe")
res = subprocess.run(["uv", "pip", "install", "--no-deps", "--python", str(venv_py), str(dst)], capture_output=True, text=True)
print("INSTALL RC:", res.returncode, res.stdout, res.stderr, flush=True)
