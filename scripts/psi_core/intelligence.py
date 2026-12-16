"""Intelligence Lab Precomputation Engine for NBA PSI v2.0+:
1. Empirical NBA/ABA Career Aging Curves (`aging_curves.json`, ~3 KB) derived from all 27,504 seasons.
2. Live 2026-27 Season Pulse (`live_pulse.json`, ~18 KB):
   - Live MVP, DPOY, 6MOY & All-NBA 1st/2nd/3rd Team Ladders
   - Deterministic 500-Season Monte Carlo Title Equity for all 30 franchises
   - All-Time PSI Milestone & Passing Watch for active stars
"""

from __future__ import annotations

import math
import random
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from .io_utils import atomic_write_json


def _quantile(sorted_vals: list[float], q: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    pos = (len(sorted_vals) - 1) * q
    lo = int(math.floor(pos))
    hi = min(len(sorted_vals) - 1, lo + 1)
    frac = pos - lo
    return sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac


def _tier_of(a_val: float) -> str:
    if a_val >= 2.2:
        return "superstar"
    if a_val >= 1.1:
        return "allstar"
    if a_val >= 0.0:
        return "starter"
    return "role"


def compute_aging_curves(ranked_all: list[dict], completed_season: int = 2026) -> dict:
    """Derive empirical year-to-year Season-A delta distributions & retention curves from NBA/ABA history."""
    tier_year_deltas: dict[str, dict[int, list[float]]] = defaultdict(lambda: defaultdict(list))
    year_deltas: dict[int, list[float]] = defaultdict(list)
    year_cont_counts: dict[int, list[int]] = defaultdict(lambda: [0, 0])  # [continued, total]
    tier_year_cont: dict[str, dict[int, list[int]]] = defaultdict(lambda: defaultdict(lambda: [0, 0]))

    for p in ranked_all:
        # Exclude in-progress provisional season from empirical completed transitions
        ss = [s for s in p.get("seasons", []) if s.get("live_prog", 0.0) <= 0.0 and s["y"] <= completed_season]
        if not ss:
            continue
        # Deduplicate by season year (keep primary high-minute row per season)
        by_yr: dict[int, dict] = {}
        for s in ss:
            yr = s["y"]
            if yr not in by_yr or s.get("mp", 0) > by_yr[yr].get("mp", 0):
                by_yr[yr] = s
        ordered = [by_yr[y] for y in sorted(by_yr)]

        for idx, cur in enumerate(ordered):
            cy = min(20, idx + 1)
            mp = cur.get("mp", 0)
            if mp < 500:
                continue
            # Bucket by player's career-peak tier (avoids single-season regression-to-the-mean distortion!)
            peak_a = max(float(x.get("a", 0.0)) for x in ordered)
            tier = _tier_of(peak_a)
            has_next = idx + 1 < len(ordered) and (ordered[idx + 1]["y"] - cur["y"]) <= 2
            # Only count continuation if player had opportunity to return in a completed season
            if cur["y"] < completed_season:
                year_cont_counts[cy][1] += 1
                tier_year_cont[tier][cy][1] += 1
                if has_next:
                    year_cont_counts[cy][0] += 1
                    tier_year_cont[tier][cy][0] += 1
            if has_next:
                nxt = ordered[idx + 1]
                if nxt.get("mp", 0) >= 350:
                    da = float(nxt.get("a", 0.0)) - float(cur.get("a", 0.0))
                    da = max(-3.5, min(3.5, da))
                    year_deltas[cy].append(da)
                    tier_year_deltas[tier][cy].append(da)

    def summarize(vals: list[float], cont: list[int]) -> dict:
        sv = sorted(vals)
        ret = cont[0] / cont[1] if cont[1] >= 10 else 0.82
        return {
            "n": len(sv),
            "p10": round(_quantile(sv, 0.10), 3),
            "p25": round(_quantile(sv, 0.25), 3),
            "p50": round(_quantile(sv, 0.50), 3),
            "p75": round(_quantile(sv, 0.75), 3),
            "p90": round(_quantile(sv, 0.90), 3),
            "ret": round(ret, 3),
        }

    overall_by_year: dict[str, dict] = {}
    for cy in range(1, 21):
        vals = year_deltas.get(cy, [])
        if len(vals) < 12:
            # Smoothly blend with adjacent years if late-career sample is small
            vals = year_deltas.get(max(1, cy - 1), []) + vals + year_deltas.get(min(20, cy + 1), [])
        overall_by_year[str(cy)] = summarize(vals, year_cont_counts[cy])

    tiers_out: dict[str, dict[str, dict]] = {}
    for tier in ("superstar", "allstar", "starter", "role"):
        t_map: dict[str, dict] = {}
        for cy in range(1, 21):
            vals = tier_year_deltas[tier].get(cy, [])
            cont = tier_year_cont[tier][cy]
            if len(vals) < 10:
                # Pool neighboring years within the same tier before falling back to overall
                pooled = (
                    tier_year_deltas[tier].get(max(1, cy - 1), [])
                    + vals
                    + tier_year_deltas[tier].get(min(20, cy + 1), [])
                )
                vals = pooled if len(pooled) >= 10 else year_deltas.get(cy, vals)
            t_map[str(cy)] = summarize(vals, cont if cont[1] >= 10 else year_cont_counts[cy])
        tiers_out[tier] = t_map

    return {
        "version": "PSI v2.0",
        "method": "Empirical career-year Season-A delta quantiles (1947-2026 completed seasons, MP>=500)",
        "tier_cutoffs": {"superstar": 2.2, "allstar": 1.1, "starter": 0.0},
        "overall": overall_by_year,
        "tiers": tiers_out,
    }


def _canonical_tm_map(franchises: list[dict]) -> tuple[dict[str, str], dict[str, str]]:
    alias_to_id: dict[str, str] = {}
    id_to_conf: dict[str, str] = {}
    for f in franchises:
        fid = f["id"]
        id_to_conf[fid] = f.get("conference", "E")
        for code in f.get("codes", []):
            alias_to_id[code] = fid
        alias_to_id[fid] = fid
    return alias_to_id, id_to_conf


def _sim_bo7_prob(p_home: float, p_away: float, rng: random.Random) -> bool:
    """Fast Best-of-7 simulation (2-2-1-1-1 format), returning True if higher seed (A) wins."""
    w_a = 0
    w_b = 0
    sched = (True, True, False, False, True, False, True)
    g = 0
    while w_a < 4 and w_b < 4:
        p = p_home if sched[g] else p_away
        if rng.random() < p:
            w_a += 1
        else:
            w_b += 1
        g += 1
    return w_a == 4


def compute_live_pulse(
    ranked_all: list[dict],
    all_rank_map: dict[str, tuple],
    franchises: list[dict],
    live_meta: dict,
    n_sims: int = 500,
) -> dict:
    """Compute Live 2026-27 Award Ladders, 500-Season Title Equity, and All-Time Milestone Passing Watch."""
    live_season = int(live_meta.get("season") or 2027)
    alias_to_id, id_to_conf = _canonical_tm_map(franchises)

    # Collect live-season rows per player & per canonical franchise
    live_entries: list[dict] = []
    team_buckets: dict[str, list[dict]] = defaultdict(list)

    for p in ranked_all:
        live_rows = [s for s in p.get("seasons", []) if s["y"] == live_season]
        if not live_rows:
            continue
        # Pick highest-minute live row for player
        s = max(live_rows, key=lambda x: x.get("mp", 0))
        tm_raw = str(s.get("tm") or "").upper().strip()
        if "/" in tm_raw:
            # Mid-season traded player (e.g. "MIA/DET") belongs to their closing/current franchise
            tm_parts = [part.strip() for part in tm_raw.split("/") if part.strip() and part.strip() not in ("TOT", "2TM", "3TM", "4TM")]
            tm_raw = tm_parts[-1] if tm_parts else ""
        if tm_raw in ("TOT", "2TM", "3TM", "4TM", ""):
            # Fallback to last non-TOT team in career if needed
            non_tot = []
            for r in p.get("seasons", []):
                rtm = str(r.get("tm") or "").upper().strip()
                if "/" in rtm:
                    rtm = [pt.strip() for pt in rtm.split("/") if pt.strip()][-1]
                if rtm not in ("TOT", "2TM", "3TM", "4TM", ""):
                    non_tot.append(rtm)
            tm_raw = non_tot[-1] if non_tot else tm_raw
        canon_tm = alias_to_id.get(tm_raw, tm_raw)
        rk_tuple = all_rank_map.get(p["id"])
        raw_gs = s.get("gs")
        entry = {
            "id": p["id"],
            "n": p["name"],
            "pos": s.get("pos") or p.get("pos", "G/F"),
            "tm": canon_tm,
            "g": int(s.get("g") or 0),
            "gs": int(raw_gs) if raw_gs is not None else None,
            "mp": round(float(s.get("mp") or 0), 1),
            "ppg": round(float(s.get("ppg") or 0), 1),
            "rpg": round(float(s.get("rpg") or 0), 1),
            "apg": round(float(s.get("apg") or 0), 1),
            "rts": round(float(s.get("rts") or 0), 1),
            "rs_z": round(float(s.get("rs_z") or 0), 2),
            "a": round(float(s.get("a") or 0), 2),
            "dims": [round(float(x or 0), 2) for x in s.get("dims", [0, 0, 0, 0, 0])],
            "rank": rk_tuple[0] if rk_tuple else 9999,
            "psi": round(float(rk_tuple[1]), 2) if rk_tuple else 0.0,
        }
        if p.get("nid"):
            entry["nid"] = int(p["nid"])
        live_entries.append(entry)
        if canon_tm in id_to_conf:
            team_buckets[canon_tm].append(entry)

    # Evaluate live 30-team 8-man strengths (Offense, Defense, Net Rating)
    team_ratings: dict[str, dict] = {}
    rot_weights = (0.148, 0.148, 0.148, 0.148, 0.148, 0.110, 0.085, 0.065)

    team_starter_ids: set[str] = set()
    for f in franchises:
        fid = f["id"]
        roster = sorted(
            team_buckets.get(fid, []),
            key=lambda x: ((x["gs"] or 0) * 12 + x["mp"] + x["rs_z"] * 220),
            reverse=True,
        )[:8]
        for pl in roster[:5]:
            team_starter_ids.add(pl["id"])
        off_acc = 0.0
        def_acc = 0.0
        for idx, pl in enumerate(roster):
            w = rot_weights[idx]
            d = pl["dims"]
            off_val = 0.44 * d[0] + 0.36 * d[3] + 0.20 * d[2]
            def_val = 0.80 * d[1] + 0.20 * d[4]
            off_acc += w * off_val
            def_acc += w * def_val
        # Fill missing spots with replacement level (-0.75)
        for idx in range(len(roster), 8):
            w = rot_weights[idx]
            off_acc += w * (-0.75)
            def_acc += w * (-0.65)
        off_rtg = round(113.5 + off_acc * 3.05, 1)
        def_rtg = round(113.5 - def_acc * 2.95, 1)
        net_rtg = round(off_rtg - def_rtg, 1)
        top_stars = [
            {
                "id": pl["id"],
                "n": pl["n"],
                "ppg": pl["ppg"],
                "rs_z": pl["rs_z"],
                **({"nid": pl["nid"]} if pl.get("nid") else {}),
            }
            for pl in sorted(roster, key=lambda x: x["rs_z"] * 1.0 + x["mp"] / 1500.0, reverse=True)[:2]
        ]
        team_ratings[fid] = {
            "tm": fid,
            "name": f.get("name", fid),
            "conf": f.get("conference", "E"),
            "off_rtg": off_rtg,
            "def_rtg": def_rtg,
            "net_rtg": net_rtg,
            "stars": top_stars,
        }

    # Deterministic 500-Season Monte Carlo Title Equity across all 30 live teams
    rng = random.Random(20270415 + int(live_meta.get("completed_games", 0)))
    win_sum: dict[str, float] = defaultdict(float)
    po_cnt: dict[str, int] = defaultdict(int)
    cf_cnt: dict[str, int] = defaultdict(int)
    fin_cnt: dict[str, int] = defaultdict(int)
    title_cnt: dict[str, int] = defaultdict(int)

    all_tids = list(team_ratings.keys())
    east_ids = [tid for tid in all_tids if team_ratings[tid]["conf"] == "E"]
    west_ids = [tid for tid in all_tids if team_ratings[tid]["conf"] == "W"]

    def win_prob(net_a: float, net_b: float, home_a: bool) -> float:
        diff = (net_a - net_b) + (2.3 if home_a else -2.3)
        return 1.0 / (1.0 + math.exp(-diff / 6.8))

    for _ in range(n_sims):
        # Fast calibrated 82-game win draw per team (Pythagorean expected wins + season variance SD ~4.8W)
        sim_w: dict[str, float] = {}
        for tid in all_tids:
            nr = team_ratings[tid]["net_rtg"]
            exp_w = 41.0 + nr * 2.55
            w_draw = max(12.0, min(72.0, exp_w + rng.gauss(0.0, 4.6)))
            sim_w[tid] = w_draw
            win_sum[tid] += w_draw

        e_seeds = sorted(east_ids, key=lambda t: sim_w[t], reverse=True)[:8]
        w_seeds = sorted(west_ids, key=lambda t: sim_w[t], reverse=True)[:8]
        for tid in e_seeds + w_seeds:
            po_cnt[tid] += 1

        def run_conf_bracket(seeds: list[str]) -> str:
            if len(seeds) < 8:
                return seeds[0]
            r1_pairs = [(seeds[0], seeds[7]), (seeds[3], seeds[4]), (seeds[2], seeds[5]), (seeds[1], seeds[6])]
            r2 = []
            for a, b in r1_pairs:
                na, nb = team_ratings[a]["net_rtg"], team_ratings[b]["net_rtg"]
                r2.append(a if _sim_bo7_prob(win_prob(na, nb, True), win_prob(na, nb, False), rng) else b)
            cf = []
            for a, b in [(r2[0], r2[1]), (r2[2], r2[3])]:
                na, nb = team_ratings[a]["net_rtg"], team_ratings[b]["net_rtg"]
                cf.append(a if _sim_bo7_prob(win_prob(na, nb, True), win_prob(na, nb, False), rng) else b)
            for tid in cf:
                cf_cnt[tid] += 1
            na, nb = team_ratings[cf[0]]["net_rtg"], team_ratings[cf[1]]["net_rtg"]
            champ = cf[0] if _sim_bo7_prob(win_prob(na, nb, True), win_prob(na, nb, False), rng) else cf[1]
            return champ

        e_champ = run_conf_bracket(e_seeds)
        w_champ = run_conf_bracket(w_seeds)
        fin_cnt[e_champ] += 1
        fin_cnt[w_champ] += 1
        # Higher regular-season wins gets Finals home court
        if sim_w[e_champ] >= sim_w[w_champ]:
            hi, lo = e_champ, w_champ
        else:
            hi, lo = w_champ, e_champ
        nh, nl = team_ratings[hi]["net_rtg"], team_ratings[lo]["net_rtg"]
        nba_champ = hi if _sim_bo7_prob(win_prob(nh, nl, True), win_prob(nh, nl, False), rng) else lo
        title_cnt[nba_champ] += 1

    title_equity = []
    for tid in all_tids:
        tr = team_ratings[tid]
        title_equity.append({
            "tm": tid,
            "name": tr["name"],
            "conf": tr["conf"],
            "avg_wins": round(win_sum[tid] / n_sims, 1),
            "playoff_pct": round(100.0 * po_cnt[tid] / n_sims, 1),
            "conf_finals_pct": round(100.0 * cf_cnt[tid] / n_sims, 1),
            "finals_pct": round(100.0 * fin_cnt[tid] / n_sims, 1),
            "title_pct": round(100.0 * title_cnt[tid] / n_sims, 1),
            "off_rtg": tr["off_rtg"],
            "def_rtg": tr["def_rtg"],
            "net_rtg": tr["net_rtg"],
            "stars": tr["stars"],
        })
    title_equity.sort(key=lambda x: (-x["title_pct"], -x["avg_wins"], x["tm"]))

    # Live Award Ladders (MVP, DPOY, 6MOY, All-NBA 1st/2nd/3rd)
    max_gp = max((e["g"] for e in live_entries), default=1)
    min_mp = max(120.0, max_gp * 14.0)

    def avail_factor(e: dict) -> float:
        return max(0.55, min(1.0, e["g"] / max(1.0, max_gp * 0.72)))

    mvp_cands = []
    dpoy_cands = []
    smoy_cands = []
    allnba_cands = []

    for e in live_entries:
        if e["mp"] < min_mp or e["g"] < max(4, int(max_gp * 0.40)):
            continue
        tm_net = team_ratings.get(e["tm"], {}).get("net_rtg", 0.0)
        av = avail_factor(e)
        d = e["dims"]

        mvp_score = (e["rs_z"] * 1.0 + 0.14 * d[0] + 0.08 * d[2] + 0.075 * max(-6.0, min(12.0, tm_net))) * av
        mvp_cands.append({**e, "score": round(mvp_score, 3), "tm_net": tm_net})

        tm_def_boost = max(-4.0, min(8.0, 113.5 - team_ratings.get(e["tm"], {}).get("def_rtg", 113.5)))
        dpoy_score = (d[1] * 0.72 + d[4] * 0.16 + 0.12 * tm_def_boost + 0.12 * max(0.0, e["rs_z"])) * av
        dpoy_cands.append({**e, "score": round(dpoy_score, 3), "def_sd": d[1], "reb_sd": d[4]})

        is_bench = (
            (e["gs"] / max(1, e["g"]) < 0.50)
            if e["gs"] is not None
            else (e["id"] not in team_starter_ids and (e["mp"] / max(1, e["g"])) <= 29.5)
        )
        if is_bench:
            smoy_score = (e["rs_z"] * 0.72 + (e["ppg"] / 18.0) * 0.85 + 0.05 * max(-4.0, min(8.0, tm_net))) * av
            smoy_cands.append({**e, "score": round(smoy_score, 3)})

        allnba_score = (e["rs_z"] * 0.88 + 0.05 * max(-6.0, min(10.0, tm_net))) * av
        allnba_cands.append({**e, "score": round(allnba_score, 3)})

    mvp_cands.sort(key=lambda x: -x["score"])
    dpoy_cands.sort(key=lambda x: -x["score"])
    smoy_cands.sort(key=lambda x: -x["score"])
    allnba_cands.sort(key=lambda x: -x["score"])

    def trim_row(r: dict) -> dict:
        out = {
            "id": r["id"], "n": r["n"], "tm": r["tm"], "pos": r["pos"],
            "g": r["g"], "gs": r["gs"] if r["gs"] is not None else 0, "ppg": r["ppg"], "rpg": r["rpg"], "apg": r["apg"],
            "rts": r["rts"], "rs_z": r["rs_z"], "def_sd": r["dims"][1],
            "score": r["score"], "rank": r["rank"], "psi": r["psi"],
        }
        if r.get("nid"):
            out["nid"] = int(r["nid"])
        return out

    all_nba = []
    for idx, r in enumerate(allnba_cands[:15]):
        row = trim_row(r)
        row["team"] = (idx // 5) + 1
        all_nba.append(row)

    # All-Time Milestone & Passing Watch (Active stars in Top 120 All-Time)
    live_by_id = {e["id"]: e for e in live_entries}
    milestones = []
    for idx, p in enumerate(ranked_all[:120]):
        if idx == 0 or p.get("active", 0) != 1:
            continue
        cur_rk, cur_psi = all_rank_map[p["id"]][0], round(all_rank_map[p["id"]][1], 2)
        nxt = ranked_all[idx - 1]
        nxt_rk, nxt_psi = all_rank_map[nxt["id"]][0], round(all_rank_map[nxt["id"]][1], 2)
        gap = round(max(0.0, nxt_psi - cur_psi), 2)
        le = live_by_id.get(p["id"])
        ms_item = {
            "id": p["id"],
            "n": p["name"],
            "tm": le["tm"] if le else (p["seasons"][-1]["tm"] if p.get("seasons") else ""),
            "rank": cur_rk,
            "psi": cur_psi,
            "next_id": nxt["id"],
            "next_n": nxt["name"],
            "next_rank": nxt_rk,
            "next_psi": nxt_psi,
            "gap_psi": gap,
            "live_ppg": le["ppg"] if le else p.get("ppg", 0.0),
            "live_rs_z": le["rs_z"] if le else 0.0,
        }
        if p.get("nid"):
            ms_item["nid"] = int(p["nid"])
        if nxt.get("nid"):
            ms_item["next_nid"] = int(nxt["nid"])
        milestones.append(ms_item)
    milestones.sort(key=lambda x: (x["gap_psi"], x["rank"]))

    return {
        "version": "PSI v2.0",
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "season": live_season,
        "season_label": live_meta.get("live_season_label") or live_meta.get("season_label") or f"{live_season - 1}-{str(live_season)[-2:]}",
        "latest_game_date": live_meta.get("latest_game_date", ""),
        "completed_games": int(live_meta.get("completed_games", 0)),
        "n_sims": n_sims,
        "mvp_ladder": [trim_row(r) for r in mvp_cands[:15]],
        "dpoy_ladder": [trim_row(r) for r in dpoy_cands[:12]],
        "smoy_ladder": [trim_row(r) for r in smoy_cands[:12]],
        "all_nba": all_nba,
        "title_equity": title_equity,
        "milestones": milestones[:12],
    }


def write_intelligence_artifacts(
    out_dir: Path,
    *,
    ranked_all: list[dict],
    all_rank_map: dict[str, tuple],
    franchises: list[dict],
    live_meta: dict,
    completed_season: int = 2026,
) -> tuple[dict, dict]:
    aging = compute_aging_curves(ranked_all, completed_season=completed_season)
    pulse = compute_live_pulse(ranked_all, all_rank_map, franchises, live_meta, n_sims=500)
    atomic_write_json(out_dir / "aging_curves.json", aging)
    atomic_write_json(out_dir / "live_pulse.json", pulse)
    return aging, pulse
