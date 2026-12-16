"""Cache Top-60 active 2026-27 NBA stars & rookies as same-origin CORS-free WebP portraits.

Saves crisp 260x190 official NBA CDN headshots into `app/assets/portraits/{pid}/{TEAM}.webp`
so WeChat Moments HTML5 <canvas> Share Cards (Pulse, Dossier, Scout, H2H, Draft PK, Trade, Dynasty)
render 2026-27 stars & rookies in their current jerseys with zero CORS taint, and refreshes the
content-hashed `app/data/chunks/headshots.<hash>.json` + `app/data/manifest.json` atomically.
"""

from __future__ import annotations

import hashlib
import io
import json
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from PIL import Image, ImageStat

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from psi_core.config import LOCAL_PORTRAITS_DIR, TEAM_ALIAS, scan_local_team_portraits  # noqa: E402

DATA_DIR = ROOT / "app" / "data"
CHUNKS_DIR = DATA_DIR / "chunks"
MANIFEST_PATH = DATA_DIR / "manifest.json"
PULSE_PATH = DATA_DIR / "live_pulse.json"

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"


def canon_team(raw: str) -> str:
    s = str(raw or "").strip().upper()
    if "/" in s:
        parts = [p.strip() for p in s.split("/") if p.strip() and p.strip() not in {"TOT", "2TM", "3TM", "4TM"}]
        s = parts[-1] if parts else ""
    return TEAM_ALIAS.get(s, s)


def pick_top60_targets(lb: dict, seasons_modern: dict, pulse: dict) -> list[tuple[str, str, int, str]]:
    by_id = {p["id"]: p for p in lb["players"]}
    pulse_tm: dict[str, str] = {}

    priority_ids: list[str] = []
    seen: set[str] = set()

    def add(pid: str, tm_hint: str = "") -> None:
        if tm_hint and pid not in pulse_tm:
            pulse_tm[pid] = canon_team(tm_hint)
        if pid in seen or pid not in by_id:
            return
        p = by_id[pid]
        if not p.get("nid"):
            return
        seen.add(pid)
        priority_ids.append(pid)

    for row in pulse.get("mvp_ladder", []):
        add(row.get("id", ""), row.get("tm", ""))
    awards = pulse.get("awards", {})
    for key in ("all_nba_1", "all_nba_2", "all_nba_3", "dpoy", "smoy"):
        for row in awards.get(key, []):
            add(row.get("id", ""), row.get("tm", ""))
    for row in pulse.get("milestones", []):
        add(row.get("id", ""), row.get("tm", ""))

    # Top active all-time stars by PSI rank
    active_all = [p for p in lb["players"] if p.get("act") == 1 and p.get("nid")]
    active_all.sort(key=lambda p: p.get("r") or 9999)
    for p in active_all[:35]:
        add(p["id"])

    # Top 2026-27 rookies by PPG
    rookies = [p for p in active_all if (p.get("fr") or 0) >= 2026]
    rookies.sort(key=lambda p: -(p.get("ppg") or 0))
    for p in rookies[:15]:
        add(p["id"])

    out: list[tuple[str, str, int, str]] = []
    for pid in priority_ids:
        if len(out) >= 60:
            break
        p = by_id[pid]
        tm = pulse_tm.get(pid, "")
        if not tm:
            s_rows = (seasons_modern.get(pid) or {}).get("s", [])
            if s_rows:
                s_sorted = sorted(s_rows, key=lambda r: int(r[0]))
                tm = canon_team(s_sorted[-1][2])
        if tm and 2 <= len(tm) <= 4 and tm.isalpha():
            out.append((pid, p["n"], int(p["nid"]), tm))
    return out


def fetch_and_save_webp(pid: str, name: str, nid: int, tm: str) -> tuple[str, str, int, str]:
    dest = LOCAL_PORTRAITS_DIR / pid / f"{tm}.webp"
    url = f"https://cdn.nba.com/headshots/nba/latest/260x190/{nid}.png"
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "image/png,image/*"})
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            raw = resp.read()
        if len(raw) < 2500:
            return (pid, tm, 0, f"too small ({len(raw)} B)")
        img = Image.open(io.BytesIO(raw))
        img.load()
        w, h = img.size
        if w < 120 or h < 90:
            return (pid, tm, 0, f"bad dims ({w}x{h})")
        # Reject blank/flat grey silhouettes by inspecting RGB color variance
        rgb = img.convert("RGB")
        st = ImageStat.Stat(rgb)
        avg_std = sum(st.stddev) / 3.0
        if avg_std < 8.0:
            return (pid, tm, 0, f"low variance ({avg_std:.1f})")
        dest.parent.mkdir(parents=True, exist_ok=True)
        buf = io.BytesIO()
        img.save(buf, format="WEBP", quality=84, method=5)
        webp_bytes = buf.getvalue()
        # Verify saved WebP decodes cleanly
        check = Image.open(io.BytesIO(webp_bytes))
        check.verify()
        dest.write_bytes(webp_bytes)
        return (pid, tm, len(webp_bytes), "OK")
    except Exception as exc:
        return (pid, tm, 0, str(exc))


def refresh_headshots_chunk() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    old_rel = manifest["chunks"]["headshots"]
    old_path = DATA_DIR / old_rel
    hs_payload = json.loads(old_path.read_text(encoding="utf-8"))
    players_map: dict[str, dict] = hs_payload.get("p", {})

    local_map = scan_local_team_portraits()
    updated = 0
    for pid, tms in local_map.items():
        ent = players_map.get(pid)
        if ent is None:
            ent = {}
            players_map[pid] = ent
        if ent.get("h") != tms:
            ent["h"] = tms
            updated += 1

    hs_payload["p"] = players_map
    raw_bytes = json.dumps(hs_payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    h8 = hashlib.sha256(raw_bytes).hexdigest()[:8]
    new_rel = f"chunks/headshots.{h8}.json"
    new_path = DATA_DIR / new_rel
    new_path.write_bytes(raw_bytes)

    if old_path != new_path and old_path.exists():
        old_path.unlink()

    manifest["chunks"]["headshots"] = new_rel
    manifest.setdefault("sizes", {})["headshots"] = len(raw_bytes)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Updated headshots matrix: {updated} entries refreshed -> {new_rel} ({len(raw_bytes):,} B)")


def main() -> int:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    lb = json.loads((DATA_DIR / manifest["chunks"]["leaderboard"]).read_text(encoding="utf-8"))
    seasons_modern = json.loads((DATA_DIR / manifest["chunks"]["seasons_modern"]).read_text(encoding="utf-8"))
    pulse = json.loads(PULSE_PATH.read_text(encoding="utf-8"))

    targets = pick_top60_targets(lb, seasons_modern, pulse)
    print(f"Selected {len(targets)} Top active 2026-27 stars & rookies for local CORS-free WebP caching...")

    ok_cnt = 0
    total_bytes = 0
    failures: list[str] = []

    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(fetch_and_save_webp, pid, name, nid, tm): (pid, name, tm) for pid, name, nid, tm in targets}
        for fut in as_completed(futs):
            pid, name, tm = futs[fut]
            _, _, sz, status = fut.result()
            if status == "OK":
                ok_cnt += 1
                total_bytes += sz
            else:
                failures.append(f"{pid} ({name}, {tm}): {status}")

    print(f"Cached {ok_cnt}/{len(targets)} portraits ({total_bytes / 1024:.1f} KiB total).")
    if failures:
        print("Skipped / failed:", failures[:10])
    refresh_headshots_chunk()
    return 0 if ok_cnt >= 50 else 1


if __name__ == "__main__":
    raise SystemExit(main())
