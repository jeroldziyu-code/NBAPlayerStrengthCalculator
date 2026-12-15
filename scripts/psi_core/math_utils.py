"""Core mathematical, statistical standardization, and player-resolution utilities for PSI v1.4."""

from __future__ import annotations

import csv
import math
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

from .config import NAME_ALIASES

_ASCII_TRANSLIT = str.maketrans({
    "ı": "i", "İ": "I", "ğ": "g", "Ğ": "G",
    "ł": "l", "Ł": "L", "đ": "d", "Đ": "D",
    "ø": "o", "Ø": "O", "ß": "ss", "æ": "ae", "Æ": "AE", "œ": "oe", "Œ": "OE",
})


def norm_name(s: str) -> str:
    if not s:
        return ""
    s = s.translate(_ASCII_TRANSLIT)
    s = unicodedata.normalize("NFKD", s)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("*", "").replace("'", "").replace("’", "")
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    while True:
        collapsed = re.sub(r"\b([a-z])\s+([a-z])\b", r"\1\2", s)
        if collapsed == s:
            break
        s = collapsed
    return NAME_ALIASES.get(s, s)


def fval(x, default=None):
    if x is None:
        return default
    s = str(x).strip()
    if s == "" or s.upper() in {"NA", "NAN", "NONE"}:
        return default
    try:
        v = float(s)
        return default if math.isnan(v) or math.isinf(v) else v
    except ValueError:
        return default


def ival(x, default=0):
    v = fval(x, None)
    return int(round(v)) if v is not None else default


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def weighted_mean_std(pairs: list[tuple[float, float]]) -> tuple[float, float]:
    if not pairs:
        return 0.0, 1.0
    total_w = sum(w for _, w in pairs)
    if total_w <= 0:
        return 0.0, 1.0
    mean = sum(v * w for v, w in pairs) / total_w
    var = sum(w * (v - mean) ** 2 for v, w in pairs) / total_w
    std = math.sqrt(var) if var > 1e-9 else 1.0
    return mean, std


def weighted_median(pairs: list[tuple[float, float]]) -> float:
    if not pairs:
        return 0.0
    s = sorted(pairs, key=lambda x: x[0])
    half = sum(w for _, w in s) * 0.5
    acc = 0.0
    for v, w in s:
        acc += w
        if acc >= half:
            return v
    return s[-1][0]


def robust_weighted_mean_std(pairs: list[tuple[float, float]], trim: float = 0.05) -> tuple[float, float]:
    """Robust minutes-weighted mean & scale using exact 5%-trimmed SD (1/0.7894) blended with weighted MAD*1.4826."""
    if len(pairs) < 12:
        return weighted_mean_std(pairs)
    s = sorted(pairs, key=lambda x: x[0])
    k = max(1, int(len(s) * trim))
    core = s[k:-k] if len(s) - 2 * k >= 8 else s
    mean, trim_sd = weighted_mean_std(core)
    sd_trim = trim_sd / 0.7894
    med = weighted_median(pairs)
    mad = weighted_median([(abs(v - med), w) for v, w in pairs]) * 1.4826
    sd = 0.50 * sd_trim + 0.50 * mad if mad > 1e-4 else sd_trim
    return mean, (sd if sd > 1e-6 else 1.0)


def top5_anchor(vals: list[float], mode: str) -> float:
    s = sorted(vals, reverse=True)
    if not s or s[0] <= 1e-9:
        return 1.0
    if mode == "linear":
        return s[0]
    k = min(5, len(s))
    return sum(s[:k]) / k


def robust_scale_value(v: float, anchor: float, mode: str = "robust") -> float:
    """Outlier-resistant 0-100 scale: linear up to Top-5 Anchor -> 90, smooth tanh ceiling 90->100."""
    if anchor <= 1e-9:
        return 0.0
    if mode == "linear":
        return (v / anchor) * 100.0
    if v <= anchor:
        return 90.0 * (v / anchor)
    return 90.0 + 10.0 * math.tanh((v - anchor) / (0.35 * anchor))


def zscore(v: float | None, mean: float, std: float, cap: float = 5.5) -> float:
    if v is None:
        return 0.0
    return clamp((v - mean) / (std if std > 1e-9 else 1.0), -cap, cap)


def is_multi_team(tm: str) -> bool:
    t = (tm or "").upper()
    return t == "TOT" or bool(re.match(r"^\d+TM$", t))


def read_csv_rows(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def pos_group(pos: str) -> str:
    p = (pos or "").upper()
    if p.startswith("C"):
        return "C"
    if p.startswith("PG") or p.startswith("SG") or p == "G":
        return "G"
    return "F"


def era_phase_id(lg: str, season: int) -> int:
    if lg == "ABA":
        return 1 if season <= 1971 else 2
    if season <= 1954:
        return 3
    if season <= 1966:
        return 4
    if season <= 1976:
        return 5
    return 0


def ability_phase_mult(ph: int, w: dict) -> float:
    if ph == 0: return 1.0
    if ph == 1: return w["aba_ability_early"]
    if ph == 2: return w["aba_ability_late"]
    if ph == 3: return w["nba_ability_pioneer"]
    if ph == 4: return w["nba_ability_classic"]
    if ph == 5: return w["nba_ability_expansion"]
    return 1.0


def honors_phase_mult(ph: int, w: dict) -> float:
    if ph == 0: return 1.0
    if ph == 1: return w["aba_honors_early"]
    if ph == 2: return w["aba_honors_late"]
    if ph == 3: return w["nba_honors_pioneer"]
    if ph == 4: return w["nba_honors_classic"]
    if ph == 5: return w["nba_honors_expansion"]
    return 1.0


def build_name_resolver(career_info: dict[str, dict]):
    by_norm: dict[str, list[str]] = defaultdict(list)
    for pid, info in career_info.items():
        n = norm_name(info["player"])
        by_norm[n].append(pid)
        base = re.sub(r"\b(jr|sr|ii|iii|iv)\b$", "", n).strip()
        if base and base != n:
            by_norm[base + "__nosuf"].append(pid)

    def resolve(name: str, season: int | None = None) -> str | None:
        n = norm_name(name)
        cands = by_norm.get(n)
        if not cands:
            base = re.sub(r"\b(jr|sr|ii|iii|iv)\b$", "", n).strip()
            cands = by_norm.get(base) or by_norm.get(base + "__nosuf")
        if not cands:
            return None
        if len(cands) == 1:
            return cands[0]
        if season is not None:
            in_range = [
                pid for pid in cands
                if (career_info[pid]["from"] - 1) <= season <= (career_info[pid]["to"] + 1)
            ]
            if len(in_range) == 1:
                return in_range[0]
            if in_range:
                cands = in_range
        cands.sort(
            key=lambda pid: (
                career_info[pid]["to"] >= 1977,
                career_info[pid]["to"] - career_info[pid]["from"],
            ),
            reverse=True,
        )
        return cands[0]

    return resolve


def compute_pool_po_elevation(pool_objs: list[dict], include_live: bool = True) -> dict[str, tuple[float | None, int, int]]:
    """Mirror JS computePlayoffElevation + within-pool OLS stats bit-for-bit for precomputed leaderboard hydration."""
    po_w = 0.0
    rs_sum = 0.0
    po_sum = 0.0
    for p in pool_objs:
        for s in p["seasons"]:
            if (not include_live) and s.get("live_prog", 0.0) > 0:
                continue
            if s["po_mp"] >= 40 and s["est_po"] != 1:
                rs_sum += s["rs_z"] * s["po_mp"]
                po_sum += s["po_z"] * s["po_mp"]
                po_w += s["po_mp"]
    rs_mu = (rs_sum / po_w) if po_w > 0 else 0.7
    po_mu = (po_sum / po_w) if po_w > 0 else 0.2
    rs_var = 0.0
    po_var = 0.0
    cov = 0.0
    for p in pool_objs:
        for s in p["seasons"]:
            if (not include_live) and s.get("live_prog", 0.0) > 0:
                continue
            if s["po_mp"] >= 40 and s["est_po"] != 1:
                dr = s["rs_z"] - rs_mu
                dp = s["po_z"] - po_mu
                rs_var += s["po_mp"] * dr * dr
                po_var += s["po_mp"] * dp * dp
                cov += s["po_mp"] * dr * dp
    rs_sd = max(0.5, math.sqrt(rs_var / po_w)) if po_w > 0 else 1.15
    po_sd = max(0.5, math.sqrt(po_var / po_w)) if po_w > 0 else 0.95
    corr = clamp((cov / po_w) / (rs_sd * po_sd), 0.4, 0.95) if po_w > 0 else 0.72

    out: dict[str, tuple[float | None, int, int]] = {}
    for p in pool_objs:
        num = 0.0
        pmp = 0.0
        for s in p["seasons"]:
            if (not include_live) and s.get("live_prog", 0.0) > 0:
                continue
            if s["po_mp"] >= 40 and s["est_po"] != 1:
                z_rs = (s["rs_z"] - rs_mu) / rs_sd
                z_po = (s["po_z"] - po_mu) / po_sd
                num += (z_po - corr * z_rs) * s["po_mp"]
                pmp += s["po_mp"]
        if pmp < 40:
            out[p["id"]] = (None, 0, 0)
        else:
            shrunk = (num / pmp) * (pmp / (pmp + 700.0))
            out[p["id"]] = (round(shrunk, 4), int(round(pmp)), 1 if pmp >= 500 else 0)
    return out
