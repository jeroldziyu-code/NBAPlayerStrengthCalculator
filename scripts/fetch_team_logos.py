"""Fetch & self-host official modern NBA SVGs + era-authentic historical NBA/ABA team logos.

Outputs crisp same-origin assets into `app/assets/logos/`:
  - 30 modern NBA franchise SVGs (`{CODE}.svg`) from official NBA CDN
  - All historical / relocated / defunct NBA & ABA team logos (`{CODE}.png`) from Basketball-Reference CDN
  - Iconic classic era throwback logos (`{CODE}_{ERA}.png`) for year-aware Team×Year & Season views
  - `manifest.json` indexing every verified local logo asset so the frontend never fires a 404.
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import aiohttp

ROOT = Path(__file__).resolve().parents[1]
LOGO_DIR = ROOT / "app" / "assets" / "logos"
LOGO_DIR.mkdir(parents=True, exist_ok=True)

NBA_TEAM_IDS: dict[str, int] = {
    "ATL": 1610612737, "BOS": 1610612738, "CLE": 1610612739, "NOP": 1610612740,
    "CHI": 1610612741, "DAL": 1610612742, "DEN": 1610612743, "GSW": 1610612744,
    "HOU": 1610612745, "LAC": 1610612746, "LAL": 1610612747, "MIA": 1610612748,
    "MIL": 1610612749, "MIN": 1610612750, "BKN": 1610612751, "NYK": 1610612752,
    "ORL": 1610612753, "IND": 1610612754, "PHI": 1610612755, "PHX": 1610612756,
    "POR": 1610612757, "SAC": 1610612758, "SAS": 1610612759, "OKC": 1610612760,
    "TOR": 1610612761, "UTA": 1610612762, "MEM": 1610612763, "WAS": 1610612764,
    "DET": 1610612765, "CHA": 1610612766,
}

# Iconic classic / throwback era logos for active franchises (key -> (bbref_code, representative_year))
ERA_THROWBACKS: dict[str, tuple[str, int]] = {
    "CHA_BOBCATS": ("CHA", 2010),  # 2005-2014 Charlotte Bobcats
    "TOR_CLASSIC": ("TOR", 2000),  # 1996-2008 Purple Dino Raptors
    "DEN_RAINBOW": ("DEN", 1988),  # 1982-1993 Rainbow Skyline Nuggets
    "UTA_MOUNTAIN": ("UTA", 1998), # 1997-2004 Purple Mountain Jazz
    "PHX_SUNBURST": ("PHO", 1993), # 1993-2000 Sunburst Suns
    "HOU_CLASSIC": ("HOU", 1995),  # 1973-1995 Championship Rockets
    "HOU_PINSTRIPE": ("HOU", 2000),# 1996-2003 Pinstripe Rockets
    "ORL_CLASSIC": ("ORL", 1995),  # 1990-2000 Shaq/Penny Magic
    "PHI_IVERSON": ("PHI", 2001),  # 1998-2009 Iverson 76ers
    "DET_TEAL": ("DET", 1998),     # 1997-2001 Grant Hill Teal Pistons
    "DET_BADBOYS": ("DET", 1990),  # 1980-1996 Bad Boys Pistons
    "GSW_RUN_TMC": ("GSW", 1991),  # 1989-1997 Run TMC Warriors
    "GSW_WE_BELIEVE": ("GSW", 2007), # 1998-2010 We Believe Lightning Warriors
    "MIL_PURPLE": ("MIL", 2001),   # 1994-2006 Purple Buck
    "ATL_PACMAN": ("ATL", 1988),   # 1973-1995 Dominique Pac-Man Hawks
    "CLE_90S": ("CLE", 1996),      # 1995-2003 Black/Blue Cavs
    "CLE_LEBRON1": ("CLE", 2009),  # 2004-2010 Wine & Gold Cavs
    "DAL_CLASSIC": ("DAL", 1990),  # 1981-2001 Cowboy Hat Mavs
    "MIN_KG": ("MIN", 2004),       # 1997-2008 KG Trees Timberwolves
    "SAC_CLASSIC": ("SAC", 2002),  # 1995-2016 Webber/Bibby Kings
    "SAS_FIESTA": ("SAS", 1995),   # 1990-2002 Fiesta Spurs
    "IND_FLOJO": ("IND", 1998),    # 1991-2005 Reggie Miller Pacers
    "MIA_CLASSIC": ("MIA", 1997),  # 1989-1999 Classic Heat
    "SEA_79": ("SEA", 1979),       # 1976-1995 Championship Sonics
    "SEA_96": ("SEA", 1996),       # 1996-2001 Payton/Kemp Sonics
    "NJN_CLASSIC": ("NJN", 2003),  # 1998-2012 Kidd/Carter NJ Nets
    "LAL_SHOWTIME": ("LAL", 1987), # 1977-2001 Showtime Lakers
    "NYK_90S": ("NYK", 1994),      # 1993-2011 Ewing/90s Knicks
}


def discover_historical_codes() -> dict[str, int]:
    """Scan season chunks to find every historical/defunct team code and its peak/latest season year."""
    mf = json.loads((ROOT / "app" / "data" / "manifest.json").read_text(encoding="utf-8"))
    code_years: dict[str, list[int]] = {}
    for key in ("seasons_modern", "seasons_classic"):
        chunk = json.loads((ROOT / "app" / "data" / mf["chunks"][key]).read_text(encoding="utf-8"))
        for obj in chunk.values():
            for row in obj.get("s", []):
                yr = int(row[0])
                for tm in str(row[2] or "").split("/"):
                    tm = tm.strip().upper()
                    if not tm or tm in ("TOT", "2TM", "3TM", "4TM"):
                        continue
                    code_years.setdefault(tm, []).append(yr)

    # Pick a clean representative year (near end of stint, avoiding 2027 provisional) for each non-modern code
    hist: dict[str, int] = {}
    for code, yrs in sorted(code_years.items()):
        if code in NBA_TEAM_IDS:
            continue
        uniq = sorted(set(yrs))
        # Prefer iconic late/mid-era year for SEA (1996), VAN (1999), NJN (2003), CHH (1995), WSB (1988), etc.
        overrides = {
            "SEA": 1996, "VAN": 1999, "NJN": 2003, "CHH": 1995, "NOH": 2008, "NOK": 2007,
            "NOJ": 1978, "WSB": 1988, "MNL": 1954, "SYR": 1955, "BUF": 1975, "SDC": 1982,
            "KCK": 1980, "CIN": 1965, "ROC": 1951, "STL": 1960, "PHW": 1956, "SFW": 1968,
            "FTW": 1955, "SDR": 1970, "NYA": 1975, "INA": 1974, "DNA": 1976, "SAA": 1975,
            "DLC": 1970, "KEN": 1975, "SSL": 1976, "VIR": 1973, "UTS": 1974, "BRK": 2020,
            "CHO": 2020, "PHO": 2020,
        }
        rep_yr = overrides.get(code, uniq[-1])
        hist[code] = min(rep_yr, 2025)
    return hist


async def fetch_all() -> None:
    hist_codes = discover_historical_codes()
    manifest: dict[str, str] = {}
    sem = asyncio.Semaphore(12)

    async with aiohttp.ClientSession(headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}) as session:
        async def dl_svg(code: str, tid: int) -> None:
            url = f"https://cdn.nba.com/logos/nba/{tid}/primary/L/logo.svg"
            out = LOGO_DIR / f"{code}.svg"
            async with sem:
                try:
                    async with session.get(url, timeout=aiohttp.ClientTimeout(total=10)) as r:
                        data = await r.read()
                        if r.status == 200 and b"<svg" in data[:400]:
                            out.write_bytes(data)
                            manifest[code] = f"{code}.svg"
                            print(f"  [SVG] {code:14s} ({len(data):6d} B)", flush=True)
                            return
                except Exception as exc:
                    print(f"  [ERR] SVG {code}: {exc}", flush=True)

        async def dl_bbref(save_key: str, bb_code: str, yr: int) -> None:
            out = LOGO_DIR / f"{save_key}.png"
            candidates = [
                f"https://cdn.ssref.net/req/202604011/tlogo/bbr/{bb_code}-{yr}.png",
                f"https://cdn.ssref.net/req/202604011/tlogo/bbr/{bb_code}.png",
            ]
            async with sem:
                for url in candidates:
                    try:
                        async with session.get(url, timeout=aiohttp.ClientTimeout(total=8)) as r:
                            data = await r.read()
                            if r.status == 200 and data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) > 400:
                                out.write_bytes(data)
                                manifest[save_key] = f"{save_key}.png"
                                print(f"  [PNG] {save_key:14s} <- {bb_code}-{yr} ({len(data):5d} B)", flush=True)
                                return
                    except Exception:
                        pass
                print(f"  [MISS] {save_key:14s} ({bb_code}-{yr})", flush=True)

        tasks = [dl_svg(code, tid) for code, tid in sorted(NBA_TEAM_IDS.items())]
        for code, yr in sorted(hist_codes.items()):
            # Skip modern alias duplicates that map cleanly to the crisp modern SVG
            if code in ("BRK", "CHO", "PHO"):
                continue
            tasks.append(dl_bbref(code, code, yr))
        for era_key, (bb_code, yr) in sorted(ERA_THROWBACKS.items()):
            tasks.append(dl_bbref(era_key, bb_code, yr))

        await asyncio.gather(*tasks)

    # Alias modern BBR codes to crisp modern SVGs
    manifest["BRK"] = manifest.get("BKN", "BKN.svg")
    manifest["CHO"] = manifest.get("CHA", "CHA.svg")
    manifest["PHO"] = manifest.get("PHX", "PHX.svg")

    out_mf = LOGO_DIR / "manifest.json"
    out_mf.write_text(json.dumps(dict(sorted(manifest.items())), indent=2) + "\n", encoding="utf-8")
    print(f"\nSaved {len(manifest)} verified team logo entries -> {out_mf}", flush=True)


if __name__ == "__main__":
    asyncio.run(fetch_all())
