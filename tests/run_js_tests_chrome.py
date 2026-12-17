"""Local Chromium V8 runner for the ES-module JS parity & invariant suite (when Node is not on PATH)."""

from __future__ import annotations

import asyncio
import functools
import http.server
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

import aiohttp

ROOT = Path(__file__).resolve().parent.parent
CHROME_PATHS = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
]


def find_browser() -> str:
    for p in CHROME_PATHS:
        if os.path.exists(p):
            return p
    raise RuntimeError("Neither Chrome nor Edge found for local JS V8 test execution.")


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


TEST_HARNESS_HTML = """<!doctype html>
<html><head><meta charset="utf-8"><title>PSI JS Parity Runner</title></head>
<body>
<script type="module">
import {
  cloneWeights, computeDecadeTeams, computeFranchiseRankings, computeOfficialSeasonA, computePlayoffElevation,
  computeSeasonAbilityRaw, decodeWeightsFromHash, encodeWeightsToHash, evaluateCustomPlayer,
  hydratePrecomputedPool, recalculatePool, recalculatePoolDetached, resolveComparePairInScope, sanitizeWeights
} from '/app/engine.js';
import {
  DYNASTY_SPECS_16, SIM_PRESETS, buildCrossEraLeague, buildHistoricalYearLeague,
  buildPairedDuoMatchup, classifySimulatedRing, computeMatchupOdds, createPlayoffBracket,
  evaluateSlotPositionFit, evaluateTeam8Man, pickPrimarySlotIndex, resolvePlayerInstance,
  simFullPlayoffs, simulateRegularSeason
} from '/app/sim5v5.js';
import { formatCourtShortName, renderCareerTrajectorySVG, renderDualTrajectorySVG, renderRadarSVG } from '/app/charts.js';
import { PLAYER_NAME_ZH, playerDisplayName, setLang } from '/app/i18n.js';
import { computeMoversDiffs } from '/app/views_extra.js';
import { renderRulesView } from '/app/views_rules.js';
import { renderDossierView } from '/app/views_dossier.js';
import {
  _resetHeadshotCachesForTest, getHeadshotCandidates, getHeadshotMatrixStats,
  loadCanvasHeadshot, registerHeadshotMatrix, renderAvatarHtml, resolveNbaTeamId
} from '/app/headshots.js';
import { renderBlindResumeView } from '/app/views_compare_ext.js';
import { decodeRouteHash, encodeRouteHash } from '/app/router.js';
import {
  buildPositionalDimPools, classifyPlayerArchetype, computePositionalPercentiles,
  findStatisticalTwins, forecastActiveCareer
} from '/app/dataStore.js';
import { advanceDynastyLeagueOneYear, evaluateTradeScenario, formatDynastyChampLabel, formatDynastyOutcome } from '/app/views_gm.js';
import { SCATTER_PRESETS, renderArchiveView } from '/app/views_archive.js';
import { renderEssaysView } from '/app/views_essays.js';
import { portraitCacheKey } from '/app/sharePrimitives.js';
import {
  generateBlindPosterDataUrl, generateDraftPkPosterDataUrl, generateDynastyPosterDataUrl,
  generatePulsePosterDataUrl, generateScatterPosterDataUrl,
  generateScoutPosterDataUrl, generateTradePosterDataUrl
} from '/app/shareLab.js';
import {
  buildFranchiseCandidatePool, buildFranchiseTierBuckets, buildTeamYearCandidatePool,
  buildTeamYearTierBuckets, createSharedSnakeSchedule, createTierSchedule,
  evaluateBenchDepth, evaluateDraftMatchup, evaluateLineupFit5v5, findRealTeammatePairs,
  pickSmartAiDraftMove, pickTieredSpin, pickValidTeamYearSpin, shouldAiReroll, simulateDraftPkSeries
} from '/app/fitEngine.js';
import {
  LIVE_PLAY_CARDS, adaptAiCoachBetweenGames, applyCoachPlanUpdate, callCoachTimeout, createCoachSeriesState,
  createLiveGameState, makeManualSubstitution, previewNextShooter, queueLivePlayCall, recordCompletedSeriesGame, simQuarter, simRestOfGame,
  stepNextPossession
} from '/app/pbpEngine.js';
import { createInitialDraftState, decodeChallengePayload, encodeChallengePayload, renderDraftArena, stopDraftTimers } from '/app/views_draft.js';
import {
  TEAM_LOGO_FILES, getFranchiseLineageLogos, renderFranchiseLineageLogosHtml,
  renderTeamLogoHtml, resolveEraIdentity, resolveTeamLogoUrl
} from '/app/teamLogos.js';
import { isSfxMuted, playBroadcastEventSfx, playSfx, setSfxMuted, toggleSfxMuted } from '/app/gameAudio.js';
import { dismissDraftWalkout, dismissPackRip, getPlayerCardTier, triggerDraftWalkout, triggerPackRipOverlay } from '/app/gameFx.js';
import { renderSimCastCourtHtml, updateSimCastCourt } from '/app/simcastCourt.js';
import { renderArena3DShellHtml } from '/app/arena3d.js';
import { cancelActiveShotMeter, launchShotMeterOverlay, renderPlayCallDeckHtml } from '/app/arenaGameplay.js';
import { GLTFLoader } from '/app/vendor/three/GLTFLoader.js';
import {
  generateBracketChampShareCardDataUrl,
  generateFormulaTop10ShareCardDataUrl,
  generateH2HShareCardDataUrl,
  generatePlayerShareCardDataUrl,
  generateSimMatchupShareCardDataUrl,
  generateWhatIfShareCardDataUrl
} from '/app/shareCard.js';

const results = [];
function assert(cond, msg) { if (!cond) throw new Error(msg); }
async function runTest(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
  } catch (err) {
    results.push({ name, ok: false, error: String(err && err.stack || err) });
  }
}

(async () => {
  const manifest = await (await fetch('/app/data/manifest.json')).json();
  const lbChunk = await (await fetch('/app/data/' + manifest.chunks.leaderboard)).json();
  const smChunk = await (await fetch('/app/data/' + manifest.chunks.seasons_modern)).json();
  const scChunk = await (await fetch('/app/data/' + manifest.chunks.seasons_classic)).json();
  const hsChunk = manifest.chunks.headshots
    ? await (await fetch('/app/data/' + manifest.chunks.headshots)).json()
    : null;
  if (hsChunk) registerHeadshotMatrix(hsChunk);
  const db = {
    meta: lbChunk.meta,
    defaults: lbChunk.defaults,
    benchmarks: lbChunk.benchmarks,
    players: lbChunk.players.map((p) => ({ ...p, ...(smChunk[p.id] || scChunk[p.id] || {}) })),
  };
  const byId = new Map(db.players.map((p) => [p.id, p]));
  const optsBase = {
    honorKeys: db.meta.honor_keys,
    honorAvail: db.meta.honor_avail,
    completedSeason: db.meta.completed_season || 2026,
  };
  const w = cloneWeights(db.defaults);
  const hasLivePo = Boolean(db.meta?.live?.has_live_playoffs);

  await runTest('Python <-> JS 0-mismatch rank parity (All-Time, Post-Merger, Completed-Only)', () => {
    const resAll = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
    let mAll = 0;
    for (const p of resAll.ranked) if (p._rank !== p.r) mAll++;
    assert(mAll === 0, `All-Time mismatches: ${mAll}`);

    const resPm = recalculatePool(db.players, w, 'postmerger', true, hasLivePo, optsBase);
    let mPm = 0;
    for (const p of resPm.ranked) if (p._rank !== p.rpm) mPm++;
    assert(mPm === 0, `Post-Merger mismatches: ${mPm}`);

    const resComp = recalculatePool(db.players, w, 'alltime', false, hasLivePo, optsBase);
    let mComp = 0;
    for (const p of resComp.ranked) if (p._rank !== p.rc) mComp++;
    assert(mComp === 0, `Completed-Only mismatches: ${mComp}`);
  });

  await runTest('What-If zero-edit 0.00 PSI & Honors parity', () => {
    const { ranked, benchmarks } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
    for (const pid of ['ervinju01', 'russebi01', 'chambwi01', 'jordami01', 'jokicni01']) {
      const p = byId.get(pid);
      assert(p, `Missing ${pid}`);
      const out = evaluateCustomPlayer(
        p.s.map((r) => r.slice()), { ...p.h }, w, benchmarks, ranked, p.act === 1, true, hasLivePo,
        { basePlayer: p, baseHonors: { ...p.h }, ...optsBase }
      );
      assert(Math.abs(out.psi - p._psi) < 1e-6, `${p.n} PSI drift: ${out.psi} vs ${p._psi}`);
      assert(Math.abs(out.hnIdx - p._hn) < 1e-6, `${p.n} Honors drift: ${out.hnIdx} vs ${p._hn}`);
    }
  });

  await runTest('Pre-1977 estimated PO excluded from Playoff Elevation', () => {
    for (const pid of ['russebi01', 'chambwi01', 'westje01', 'roberos01', 'mikange01']) {
      const p = byId.get(pid);
      const pe = computePlayoffElevation(p.s);
      assert(pe.elev === null && pe.qualified === false, `${p.n} leaked Est PO elev=${pe.elev}`);
    }
  });

  await runTest('All-Decade positional accuracy (1990s Stockton/MJ, 2000s true PG/Kobe)', () => {
    const { ranked } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
    const decs = computeDecadeTeams(ranked);
    const s90 = Object.fromEntries(decs.find((d) => d.id === '1990s').starting5.map((x) => [x.slot, x.player?.id]));
    const s00 = Object.fromEntries(decs.find((d) => d.id === '2000s').starting5.map((x) => [x.slot, x.player?.id]));
    assert(s90.PG === 'stockjo01', `1990s PG=${s90.PG}`);
    assert(s90.SG === 'jordami01', `1990s SG=${s90.SG}`);
    assert(s00.PG !== 'bryanko01', `2000s PG was Kobe`);
    assert(s00.SG === 'bryanko01', `2000s SG=${s00.SG}`);
  });

  await runTest('Exact 82-game (41H/41A) schedule for even & odd N in {8,9,16,17,29,30}', () => {
    recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
    const full30 = buildHistoricalYearLeague(2017, db.players, byId, db.meta.franchises);
    assert(full30.length === 30, `2017 league had ${full30.length} teams`);
    for (const n of [8, 9, 16, 17, 29, 30]) {
      const res = simulateRegularSeason(full30.slice(0, n), byId, { ruleset: 'neutral', durability: true });
      for (const st of res.overall) {
        assert(st.w + st.l === 82, `N=${n} ${st.team.tm} gp=${st.w + st.l}`);
        assert(st.homeW + st.homeL === 41, `N=${n} ${st.team.tm} home=${st.homeW + st.homeL}`);
        assert(st.awayW + st.awayL === 41, `N=${n} ${st.team.tm} away=${st.awayW + st.awayL}`);
      }
    }
  });

  await runTest('2017 GSW KD starter, 2027 BKN East, Franchise lineage & SIM_PRESETS integrity', () => {
    const { ranked, benchmarks } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
    const lg17 = buildHistoricalYearLeague(2017, db.players, byId, db.meta.franchises);
    const gsw17 = lg17.find((t) => t.tm === 'GSW');
    const st17 = gsw17.roster.slice(0, 5).map((x) => x?.id);
    for (const star of ['curryst01', 'thompkl01', 'duranke01', 'greendr01']) {
      assert(st17.includes(star), `2017 GSW starters missing ${star}: ${st17.join(',')}`);
    }
    const lg27 = buildHistoricalYearLeague(2027, db.players, byId, db.meta.franchises);
    const bkn27 = lg27.find((t) => t.tm === 'BKN' || t.tm === 'BRK');
    assert(bkn27 && bkn27.conf === 'E', `2027 BKN conf=${bkn27?.conf}`);

    const fr16 = buildCrossEraLeague('franchises16', db.players, ranked, byId, db.meta);
    assert(fr16.find((t) => t.tm === 'OKC').roster.some((x) => x?.id === 'paytoga01'), 'OKC missing Payton');
    assert(fr16.find((t) => t.tm === 'GSW').roster.some((x) => x?.id === 'chambwi01'), 'GSW missing Wilt');
    const lalFr = computeFranchiseRankings(db.players, w, benchmarks, 'LAL', db.meta, true, hasLivePo);
    const bknFr = computeFranchiseRankings(db.players, w, benchmarks, 'BKN', db.meta, true, hasLivePo);
    assert(lalFr.entries.slice(0, 15).some((e) => e.id === 'mikange01'), 'LAL franchise missing Mikan');
    assert(bknFr.entries.slice(0, 10).some((e) => e.id === 'ervinju01'), 'BKN franchise missing Dr J');

    for (const pr of SIM_PRESETS) {
      for (const sl of [...pr.teamA, ...pr.teamB]) assert(byId.has(sl.id), `Bad preset ID ${sl.id}`);
    }
    const ring = classifySimulatedRing(gsw17, 'duranke01', byId);
    assert(ring.rolePts >= 0.08 && ring.rolePts <= 1.35, `Ring pts=${ring.rolePts}`);
    const dyn16 = buildCrossEraLeague('dynasties16', db.players, ranked, byId, db.meta);
    assert(dyn16.length === DYNASTY_SPECS_16.length, `dyn16 len=${dyn16.length}`);
  });

  await runTest('Weight sanitization, URL hash codec & SVG XSS escaping', () => {
    const mal = JSON.parse('{"__proto__":{"polluted":true},"ability_share":999,"po_share":"NaN","norm_mode":"evil","honors":{"mvp":9999}}');
    const clean = sanitizeWeights(mal, db.defaults);
    assert(({}).polluted === undefined, 'Prototype polluted');
    assert(Math.abs(clean.ability_share + clean.honors_share - 1.0) < 1e-6, 'Shares not normalized');
    assert(clean.honors.mvp === 50, `Expected clamped 50, got ${clean.honors.mvp}`);

    const cw = cloneWeights(db.defaults);
    cw.ability_share = 0.72; cw.honors_share = 0.28;
    const dec = decodeWeightsFromHash(encodeWeightsToHash(cw, db.defaults), db.defaults);
    assert(Math.abs(dec.ability_share - 0.72) < 1e-4, 'Hash roundtrip failed');

    const xss = '</title><svg onload="alert(1)">';
    assert(!renderRadarSVG([{ label: xss, dims: [1,1,1,1,1], stroke: '#000', fill: '#fff' }]).includes('<svg onload='));
    assert(!renderDualTrajectorySVG(xss, [1,2], 'Safe', [1,2]).includes('<svg onload='));
    assert(!renderCareerTrajectorySVG([[2024,0,xss,70,2000,500,20,5,5,60,5,10,2,1,2,1,3,0,null,0]], [2]).includes('<svg onload='));
  });

  await runTest('Cold-boot split hydration (zero NaN Franchises/What-If), Web Worker parity & PO 5-skill delta', async () => {
    const coldPlayers = lbChunk.players.map((p) => ({ ...p, ...(smChunk[p.id] || scChunk[p.id] || {}) }));
    const fastAll = hydratePrecomputedPool(coldPlayers, 'alltime', lbChunk.benchmarks);
    assert(fastAll.ranked.length === db.players.length, 'Fast hydration count mismatch');
    for (let i = 0; i < fastAll.ranked.length; i++) {
      assert(fastAll.ranked[i].id === db.players[i].id, `Fast hydration mismatch at #${i+1}`);
    }

    // Cold-boot P0-R1 regression guard: Franchises & What-If right after hydratePrecomputedPool!
    const lalCold = computeFranchiseRankings(coldPlayers, cloneWeights(db.defaults), fastAll.benchmarks, 'LAL', db.meta, true, hasLivePo);
    assert(Number.isFinite(lalCold.entries[0].fPsi) && lalCold.entries[0].id === 'johnsma02', `Cold LAL #1 invalid: ${lalCold.entries[0].id} ${lalCold.entries[0].fPsi}`);
    const drJ = coldPlayers.find((p) => p.id === 'ervinju01');
    const wiCold = evaluateCustomPlayer(
      drJ.s.map((r) => r.slice()), { ...drJ.h }, cloneWeights(db.defaults), fastAll.benchmarks, fastAll.ranked, false, true, hasLivePo,
      { basePlayer: drJ, baseHonors: { ...drJ.h }, ...optsBase }
    );
    assert(Number.isFinite(wiCold.psi) && Math.abs(wiCold.psi - drJ._psi) < 0.02, `Cold What-If Dr.J NaN/drift: ${wiCold.psi} vs ${drJ._psi}`);
    assert(wiCold.estRank === drJ._rank, `Cold What-If Dr.J rank: ${wiCold.estRank} vs ${drJ._rank}`);

    const kawhi = byId.get('leonaka01');
    const baseAb = computeSeasonAbilityRaw(kawhi.s, cloneWeights(db.defaults), true, true, false);
    const defHeavy = cloneWeights(db.defaults);
    defHeavy.dim_defense = 0.55; defHeavy.dim_scoring = 0.15; defHeavy.dim_off_impact = 0.12; defHeavy.dim_playmaking = 0.09; defHeavy.dim_rebounding = 0.09;
    const defAb = computeSeasonAbilityRaw(kawhi.s, defHeavy, true, true, false);
    const idx19 = kawhi.s.findIndex((s) => s[0] === 2019);
    assert(idx19 >= 0 && Math.abs(defAb.aVals[idx19] - baseAb.aVals[idx19]) > 0.01, '5-skill slider failed to shift playoff season');

    assert(formatCourtShortName({ n: 'Shai Gilgeous-Alexander' }, (p) => p.n, 14) === 'S. Gilgeous-A.', 'Short name mismatch');

    // Verify ES Module Web Worker initializes & computes 0-mismatch All-Time rankings!
    const wk = new Worker('/app/workers/compute.worker.js', { type: 'module' });
    const wkRes = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Worker timeout')), 8000);
      wk.onerror = (e) => { clearTimeout(timer); reject(new Error(e.message || 'Worker error')); };
      wk.onmessage = (ev) => {
        if (ev.data.type === 'init_ok') {
          wk.postMessage({ type: 'recompute', reqId: 2, weights: db.defaults, scope: 'alltime', includeLive: true, hasLivePlayoffs: hasLivePo, maxYear: null });
        } else if (ev.data.type === 'recompute_ok') {
          clearTimeout(timer);
          resolve(ev.data);
        } else if (ev.data.type === 'error') {
          clearTimeout(timer);
          reject(new Error(ev.data.message));
        }
      };
      wk.postMessage({ type: 'init', reqId: 1, players: db.players, meta: db.meta, lang: 'en' });
    });
    wk.terminate();
    assert(wkRes.rows.length === db.players.length, `Worker returned ${wkRes.rows.length} rows`);
    for (let i = 0; i < wkRes.rows.length; i++) {
      assert(wkRes.rows[i][0] === db.players[i].id, `Worker rank mismatch at #${i+1}`);
    }
  });

  await runTest('v1.5 P0 fixes (Compare Time-Travel, Active Movers, Duo C-Slot & Zero-Overlap, Deep-Link Router)', () => {
    const res98 = recalculatePool(db.players, w, 'alltime', true, false, { ...optsBase, maxYear: 1998 });
    const [a98, b98] = resolveComparePairInScope('jamesle01', 'jordami01', 'jamesle01', 'jordami01', res98.ranked);
    assert(a98 !== b98 && b98 === 'jordami01', `1998 Compare collision: ${a98} vs ${b98}`);

    const res27 = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
    const [a27, b27] = resolveComparePairInScope('jamesle01', 'jordami01', a98, b98, res27.ranked);
    assert(a27 === 'jamesle01' && b27 === 'jordami01', `2027 Compare restore failed: ${a27} vs ${b27}`);

    const fakeHist = {
      snapshots: [
        { label: 'D1', players: { chambwi01: [5, 76.2], jokicni01: [12, 69.5] } },
        { label: 'D2', players: { chambwi01: [5, 76.0], jokicni01: [11, 70.1] } },
      ],
    };
    const mAct = computeMoversDiffs(fakeHist, byId, 'latest', false);
    assert(![...mAct.risers, ...mAct.fallers].some((x) => x.id === 'chambwi01'), 'Wilt leaked into active movers');
    const mAll = computeMoversDiffs(fakeHist, byId, 'latest', true);
    assert([...mAll.risers, ...mAll.fallers].some((x) => x.id === 'chambwi01'), 'Historical toggle missed Wilt');

    assert(pickPrimarySlotIndex(byId.get('jokicni01')) === 4, 'Jokic primary slot must be C (4)');
    const built = buildPairedDuoMatchup('jokicni01', 'prime', 'jordami01', res27.ranked, byId, 'neutral');
    assert(built.slotA === 4 && built.slotB === 1, `Bad Duo slots: ${built.slotA}, ${built.slotB}`);
    const setA = new Set(built.teamA.map((x) => x?.id).filter(Boolean));
    for (const x of built.teamB) assert(!setA.has(x?.id), `Duplicate rival player ${x?.id}`);

    const cw = cloneWeights(db.defaults);
    cw.ability_share = 0.74; cw.honors_share = 0.26;
    const h = encodeRouteHash({ activeView: 'compare', cmpA: 'curryst01', cmpB: 'duranke01', scope: 'postmerger', timeYear: 2022, includeLive: true, db, weights: cw }, db.defaults);
    const d = decodeRouteHash(h);
    assert(d.view === 'compare' && d.cmpA === 'curryst01' && d.cmpB === 'duranke01' && d.timeYear === 2022, 'Route decode mismatch');
    const wd = decodeWeightsFromHash(h, db.defaults);
    assert(wd && Math.abs(wd.ability_share - 0.74) < 1e-4, 'Multi-param weight decode failed');
  });

  await runTest('v1.5 Full 6-Mode Canvas Share Card Studio PNGs & 320+ Bilingual coverage', async () => {
    assert(Object.keys(PLAYER_NAME_ZH).length >= 320, `PLAYER_NAME_ZH too small: ${Object.keys(PLAYER_NAME_ZH).length}`);
    for (const p of db.players.slice(0, 100)) {
      assert(Boolean(PLAYER_NAME_ZH[p.n]), `Top-100 player missing ZH name: ${p.n}`);
    }
    const { ranked, benchmarks } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
    const fakeState = { db, byId, ranked, defaults: db.defaults, scope: 'alltime', weights: w, benchmarks, includeLive: true, timeYear: 2027 };

    // 1. Player Card (MJ 6-ring compact badge test)
    const mj = byId.get('jordami01');
    const urlPlayer = await generatePlayerShareCardDataUrl(mj, fakeState);
    assert(urlPlayer.startsWith('data:image/png;base64,') && urlPlayer.length > 20000, `Bad player PNG len=${urlPlayer.length}`);

    // 2. H2H Card (ZH mode)
    setLang('zh');
    const urlH2H = await generateH2HShareCardDataUrl(byId.get('jamesle01'), mj, fakeState);
    assert(urlH2H.startsWith('data:image/png;base64,') && urlH2H.length > 20000, `Bad H2H PNG len=${urlH2H.length}`);
    setLang('en');

    // 3. 8v8 Matchup Card
    const pr = SIM_PRESETS[0];
    const evA = evaluateTeam8Man(pr.teamA, byId, { ruleset: 'neutral', mode: 'playoffs' });
    const evB = evaluateTeam8Man(pr.teamB, byId, { ruleset: 'neutral', mode: 'playoffs' });
    const odds = computeMatchupOdds(evA, evB, 'neutral');
    const urlSim = await generateSimMatchupShareCardDataUrl({
      nameA: pr.teamAName, nameB: pr.teamBName, teamA: pr.teamA, teamB: pr.teamB,
      evalA: evA, evalB: evB, odds: { seriesA: odds.seriesWinProbA, margin: odds.netDiff },
      lastSeries: null, lastMC: null, ruleset: 'neutral',
    }, fakeState);
    assert(urlSim.startsWith('data:image/png;base64,') && urlSim.length > 20000, `Bad Sim PNG len=${urlSim.length}`);

    // 4. Playoff Bracket Champion Card
    const lg = buildCrossEraLeague('decades8', db.players, ranked, byId, db.meta);
    const br = createPlayoffBracket(lg, byId, { ruleset: 'neutral' });
    simFullPlayoffs(br, byId);
    const urlBr = await generateBracketChampShareCardDataUrl(br, fakeState);
    assert(urlBr.startsWith('data:image/png;base64,') && urlBr.length > 20000, `Bad Bracket PNG len=${urlBr.length}`);

    // 5. What-If Projection Card
    const wiRes = evaluateCustomPlayer(
      mj.s.filter((s) => s[0] <= 1998), { ...mj.h }, w, benchmarks, ranked, false, true, hasLivePo,
      { basePlayer: mj, baseHonors: { ...mj.h }, ...optsBase }
    );
    const urlWi = await generateWhatIfShareCardDataUrl({ name: 'Michael Jordan (No Wizards)', seasons: mj.s }, wiRes, mj, fakeState);
    assert(urlWi.startsWith('data:image/png;base64,') && urlWi.length > 20000, `Bad What-If PNG len=${urlWi.length}`);

    // 6. Custom Formula Top-10 Card
    const cw = cloneWeights(w);
    cw.ability_share = 0.80; cw.honors_share = 0.20;
    const customState = { ...fakeState, weights: cw };
    const urlTop10 = await generateFormulaTop10ShareCardDataUrl(customState);
    assert(urlTop10.startsWith('data:image/png;base64,') && urlTop10.length > 20000, `Bad Top10 PNG len=${urlTop10.length}`);
    assert(playerDisplayName({ n: 'Nikola Jokić' }) === 'Nikola Jokić', 'Restored EN lang failed');

    // Verify Why PSI view renders cleanly in EN & ZH with EN-only SVG poster (guards ReferenceError: isZh)
    const rulesHost = document.createElement('div');
    document.body.appendChild(rulesHost);
    renderRulesView(rulesHost, { onNavigate: () => {} });
    const vidEl = rulesHost.querySelector('#rules-explainer-video');
    assert(vidEl && vidEl.getAttribute('poster') === 'assets/psi_v14_explainer_poster_en.svg', `Expected EN SVG poster, got ${vidEl?.getAttribute('poster')}`);
    assert(rulesHost.querySelectorAll('.rules-ch-btn').length === 8, 'Expected 8 chapter buttons in Why PSI');
    setLang('zh');
    renderRulesView(rulesHost, { onNavigate: () => {} });
    assert(vidEl.getAttribute('poster') === 'assets/psi_v14_explainer_poster.jpg', `Expected ZH JPG poster, got ${vidEl?.getAttribute('poster')}`);
    setLang('en');
    rulesHost.remove();
  });

  await runTest('v2.0 Intelligence Lab Analytics, Trade/Dynasty Engine, Router & All 6 Lab PNG Posters', async () => {
    const pulse = await (await fetch('/app/data/live_pulse.json')).json();
    const aging = await (await fetch('/app/data/aging_curves.json')).json();
    const { ranked } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);

    // 1. Archetype, Percentiles, Twins, Aging Forecaster
    const jokic = byId.get('jokicni01');
    const arch = classifyPlayerArchetype(jokic);
    assert(arch && arch.en && arch.zh, 'Archetype classification failed');
    const twins = findStatisticalTwins(jokic, ranked, 5);
    assert(twins.length === 5 && twins[0].simPct >= 60, `Expected 5 twins, got ${twins.length}`);
    const fc = forecastActiveCareer(jokic, aging, ranked, 7);
    assert(fc && fc.points.length >= 2 && fc.psiP90 >= fc.psiP50 && fc.psiP50 >= fc.psiP10, 'Aging forecaster monotonicity failed');

    // 2. Trade Impact Machine & 5-Yr Dynasty aging step
    const lg27 = buildHistoricalYearLeague(2027, db.players, byId, db.meta.franchises);
    const lal = lg27.find((t) => t.tm === 'LAL');
    const mia = lg27.find((t) => t.tm === 'MIA');
    assert(lal && mia, 'Missing LAL/MIA in 2027 league');
    const tr = evaluateTradeScenario(lg27, 'LAL', 'MIA', [lal.roster[0].id], [mia.roster[0].id], byId, 'neutral');
    assert(tr && Number.isFinite(tr.winDeltaA) && Number.isFinite(tr.postTitleA), 'Trade evaluation invalid');
    const aged = advanceDynastyLeagueOneYear(tr.postLeague, 2028, byId, aging);
    assert(aged.length === lg27.length && aged[0].year === 2028, 'Dynasty +1yr advance failed');

    // 3. Unified Router roundtrip for Universal Player Drawer (Twins & Forecast tab)
    const lh = encodeRouteHash({ pillar: 'rankings', pillarTab: { rankings: 'alltime' }, dossierId: 'wembavi01', dossierTab: 'twins', scope: 'alltime', timeYear: 2027, db, weights: db.defaults }, db.defaults);
    assert(lh === '#player=wembavi01&ptab=twins', `Bad unified player drawer hash: ${lh}`);
    const ld = decodeRouteHash(lh);
    assert(ld.player === 'wembavi01' && ld.ptab === 'twins', 'Unified player drawer decode failed');

    // 4. All 6 Lab 1080x1350 PNG Share Posters
    const pngs = [
      await generatePulsePosterDataUrl(pulse),
      await generateScatterPosterDataUrl({ spec: SCATTER_PRESETS.mountain_river, spKey: 'mountain_river', pts: ranked.slice(0, 60).map((p) => ({ p, x: p._cm, y: p._pk, col: '#1D428A' })) }),
      await generateScoutPosterDataUrl({ player: jokic, arch, pcts: [98, 72, 99, 99, 94], twins, fc }),
      await generateBlindPosterDataUrl({ pA: byId.get('duncati01'), pB: byId.get('bryanko01'), choice: 'A', history: [{ agreed: true, pickedHigherPeak: true, pickedMoreRings: false }] }),
      await generateTradePosterDataUrl(tr, 2027, byId),
      await generateDynastyPosterDataUrl({ focusTm: 'LAL', log: [{ year: 2027, champTm: 'LAL', champName: '2027 LAL', fmvpName: 'LeBron James', mvpName: 'Victor Wembanyama', focusW: 58, focusL: 24, focusOutcome: 'NBA Champion' }] }, 2027),
    ];
    pngs.forEach((u, idx) => {
      assert(u.startsWith('data:image/png;base64,') && u.length > 15000, `Lab poster #${idx + 1} failed len=${u.length}`);
    });

    // 5. All 3 Interactive Visual Essays render cleanly (including Solo Carry bubble chart!)
    const eHost = document.createElement('div');
    document.body.appendChild(eHost);
    const eData = {
      players: db.players,
      ranked,
      defaults: db.defaults,
      recalculateCustom: (cw) => recalculatePool(db.players, cw, 'alltime', true, hasLivePo, optsBase),
    };
    const noopCb = { rerender: () => {}, showTooltip: () => {}, moveTooltip: () => {}, hideTooltip: () => {}, openScout: () => {} };
    for (const eid of ['mountain', 'solo', 'prime']) {
      renderEssaysView(eHost, { data: eData, essayId: eid, essayPeakPct: 40, essayArchFilter: 'all', essayPriorK: 6.0 }, noopCb);
      if (eid === 'solo') {
        assert(eHost.querySelectorAll('circle.scatter-dot').length >= 25, 'Solo Carry essay bubble chart missing dots');
      }
    }
    eHost.remove();
  });

  await runTest('v2.1 Spin-Draft 5v5 PK, 7-Axis Fit Engine, Tactical Counters, AI Bot & PK Poster', async () => {
    const { ranked } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);

    // 1. Cohesive surgical lineup vs. clunky ball-dominant / clogged-paint lineup
    const cohesive5 = [
      { id: 'curryst01', ver: 2016, tm: 'GSW' },
      { id: 'thompkl01', ver: 2016, tm: 'GSW' },
      { id: 'leonaka01', ver: 2019, tm: 'TOR' },
      { id: 'garneke01', ver: 2004, tm: 'MIN' },
      { id: 'jokicni01', ver: 2023, tm: 'DEN' },
    ];
    const clunky5 = [
      { id: 'iversal01', ver: 2001, tm: 'PHI' },
      { id: 'westbru01', ver: 2017, tm: 'OKC' },
      { id: 'wilkido01', ver: 1988, tm: 'ATL' },
      { id: 'wallabe01', ver: 2004, tm: 'DET' },
      { id: 'onealsh01', ver: 2000, tm: 'LAL' },
    ];
    const evGood = evaluateLineupFit5v5(cohesive5, byId, 'neutral');
    const evClunk = evaluateLineupFit5v5(clunky5, byId, 'neutral');
    assert(evGood.complete && evClunk.complete, 'Lineups must resolve 5/5');
    assert(evGood.fitIndex - evClunk.fitIndex >= 15, `Expected >=15 fit gap, got ${evGood.fitIndex} vs ${evClunk.fitIndex}`);
    assert(evGood.teammatePairs.length >= 1, 'Expected Curry+Klay real teammate synergy');

    // 2. Real teammate detection for 1996 Bulls
    const bullsPair = findRealTeammatePairs([
      { player: byId.get('jordami01') },
      { player: byId.get('pippesc01') },
    ]);
    assert(bullsPair.length === 1 && bullsPair[0].tm === 'CHI', `Missing MJ+Pippen CHI chemistry: ${JSON.stringify(bullsPair)}`);

    // 3. Axis 7 Matchup & Fit Weight Sensitivity
    const mLow = evaluateDraftMatchup(evGood, evClunk, { fitWeight: 0.10, ruleset: 'neutral' });
    const mDef = evaluateDraftMatchup(evGood, evClunk, { fitWeight: 0.28, ruleset: 'neutral' });
    const mHigh = evaluateDraftMatchup(evGood, evClunk, { fitWeight: 0.45, ruleset: 'neutral' });
    assert(mHigh.seriesProbA > mDef.seriesProbA && mDef.seriesProbA > mLow.seriesProbA,
      `Fit slider monotonicity failed: ${mLow.seriesProbA} -> ${mDef.seriesProbA} -> ${mHigh.seriesProbA}`);
    assert(mDef.counters.length >= 1, 'Expected at least 1 Axis 7 tactical counter');

    // 4. Deterministic Seeded Best-of-7 PK Simulation
    const sim1 = simulateDraftPkSeries(evGood, evClunk, mDef, 7772027);
    const sim2 = simulateDraftPkSeries(evGood, evClunk, mDef, 7772027);
    assert(sim1.wA === sim2.wA && sim1.wB === sim2.wB && sim1.games.length === sim2.games.length, 'Seeded PK series non-deterministic');
    assert(sim1.mvp && sim1.mvp.player && sim1.games.length >= 4 && sim1.games.length <= 7, 'Invalid PK series result');

    // 5. Franchise & Team×Year candidate pools + Fit-Aware Smart AI Bot
    const lalPool = buildFranchiseCandidatePool('LAL', db.meta.franchises, ranked);
    assert(lalPool.length >= 40 && lalPool.some((c) => c.player.id === 'bryanko01'), `Bad LAL pool: ${lalPool.length}`);
    const tySpin = pickValidTeamYearSpin(db.meta.franchises, ranked);
    const tyPool = buildTeamYearCandidatePool(tySpin.tm, tySpin.year, db.meta.franchises, ranked);
    assert(tyPool.length >= 5, `Team×Year spin returned <5 players: ${tySpin.tm} ${tySpin.year}`);
    const aiMove = pickSmartAiDraftMove([null, null, null, null, null], lalPool, byId, { fitWeight: 0.28, ruleset: 'neutral' });
    assert(aiMove && aiMove.slotIdx >= 0 && aiMove.slotIdx < 5 && byId.has(aiMove.id), 'Smart AI GM move invalid');

    // 6. Unified Router #v=arena&room=K7M2 + Legacy #v=draft&room=K7M2 + Async Challenge Codec + Draft PK 1080x1350 PNG Poster
    const dh = encodeRouteHash({ pillar: 'arena', pillarTab: { arena: 'draft' }, draft: { opponentMode: 'online', roomCode: 'K7M2' }, scope: 'alltime', timeYear: 2027, db, weights: db.defaults }, db.defaults);
    assert(dh === '#v=arena&room=K7M2', `Bad unified draft room hash: ${dh}`);
    const dd = decodeRouteHash(dh);
    assert(dd.pillar === 'arena' && dd.tab === 'draft' && dd.draftRoom === 'K7M2', 'Unified draft room decode failed');
    const ddLegacy = decodeRouteHash('#v=draft&room=K7M2');
    assert(ddLegacy.pillar === 'arena' && ddLegacy.tab === 'draft' && ddLegacy.draftRoom === 'K7M2', 'Legacy draft room decode failed');

    const chalStr = encodeChallengePayload({ nameA: 'Ziyu', spinRule: 'franchise', fitWeight: 0.30, ruleset: 'neutral', seed: 999, rosterA: cohesive5 });
    const chalDec = decodeChallengePayload(chalStr);
    assert(chalDec && chalDec.fromName === 'Ziyu' && chalDec.rosterA.length === 5 && chalDec.rosterA[0].id === 'curryst01', 'Challenge codec roundtrip failed');

    const pkPng = await generateDraftPkPosterDataUrl({
      labelA: 'Your Squad', labelB: 'Smart AI GM', evalA: evGood, evalB: evClunk,
      rosterA: cohesive5, rosterB: clunky5,
      matchup: mDef, seriesResult: sim1, spinRule: 'franchise', fitWeight: 0.28,
    });
    assert(pkPng.startsWith('data:image/png;base64,') && pkPng.length > 20000, `Draft PK PNG invalid len=${pkPng.length}`);

    // 7. Verify collapsible "Why Is It Calculated This Way?" panel toggles cleanly in EN & ZH
    const dHost = document.createElement('div');
    document.body.appendChild(dHost);
    const dState = { data: { db, players: db.players, ranked, byId }, view: 'gm', gmTab: 'draft', draft: createInitialDraftState() };
    const dCb = { rerender: () => renderDraftArena(dHost, dState, dCb), showToast: () => {} };
    renderDraftArena(dHost, dState, dCb);
    assert(dHost.querySelector('#btn-draft-how') && !dHost.querySelector('#draft-how-panel'), 'How panel should start collapsed');
    dHost.querySelector('#btn-draft-how').click();
    assert(Boolean(dHost.querySelector('#draft-how-panel')) && dHost.textContent.includes('97 Kobe'), 'How panel failed to open in EN');
    setLang('zh');
    renderDraftArena(dHost, dState, dCb);
    assert(dHost.textContent.includes('为什么是这么算的') && dHost.textContent.includes('七维阵容适配度'), 'How panel ZH translation missing');
    setLang('en');
    stopDraftTimers();
    dHost.remove();
  });

  await runTest('v2.2 P0/P1/P2 Security XSS, Shrinkage, Non-Destructive Sliders, Season A Parity & Aliases', async () => {
    const { ranked } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);

    // 1. P0-1 Tiny-Sample 100.0 PK Cameo Exploit fixed via Bayesian minutes shrinkage
    const arm95 = resolvePlayerInstance({ id: 'armstda01', ver: 1995 }, byId);
    const gp21 = resolvePlayerInstance({ id: 'paytoga02', ver: 2021 }, byId);
    const kobe08 = resolvePlayerInstance({ id: 'bryanko01', ver: 2008 }, byId);
    const lbj13 = resolvePlayerInstance({ id: 'jamesle01', ver: 2013 }, byId);
    assert(arm95 && arm95.pkScore < 55, `Expected 1995 Darrell Armstrong cameo shrunk <55, got ${arm95?.pkScore}`);
    assert(gp21 && gp21.pkScore < 55, `Expected 2021 GPII cameo shrunk <55, got ${gp21?.pkScore}`);
    assert(kobe08 && kobe08.pkScore > 68, `Expected 2008 MVP Kobe >68, got ${kobe08?.pkScore}`);
    assert(lbj13 && lbj13.pkScore > 85, `Expected 2013 LeBron >85, got ${lbj13?.pkScore}`);
    const orlPool = buildFranchiseCandidatePool('ORL', db.meta.franchises, ranked);
    assert(orlPool.slice(0, 5).every((c) => c.player.id !== 'armstda01'), '1995 Darrell Armstrong still hijacking ORL top-5');

    // 2. P0-V1 DOM XSS Neutralization + P1-V4 Non-Destructive Slider & Bo7 Monotonic Seed
    const xssHost = document.createElement('div');
    document.body.appendChild(xssHost);
    const xssDraft = createInitialDraftState();
    xssDraft.nameA = '<svg/onload=alert(1)>';
    xssDraft.nameB = '<img src=x onerror=alert(1)>';
    xssDraft.challengeInfo = { fromName: '<svg/onload=alert(1)>', lockedSide: 'A', seed: 1234 };
    xssDraft.rosterA = [
      { id: 'curryst01', ver: 2016, tm: 'GSW' }, { id: 'thompkl01', ver: 2016, tm: 'GSW' },
      { id: 'leonaka01', ver: 2019, tm: 'TOR' }, { id: 'garneke01', ver: 2004, tm: 'MIN' },
      { id: 'jokicni01', ver: 2023, tm: 'DEN' },
    ];
    xssDraft.rosterB = [
      { id: 'paulch01', ver: 2008, tm: 'NOP' }, { id: 'jordami01', ver: 1996, tm: 'CHI' },
      { id: 'pippesc01', ver: 1996, tm: 'CHI' }, { id: 'duncati01', ver: 2003, tm: 'SAS' },
      { id: 'olajuha01', ver: 1994, tm: 'HOU' },
    ];
    const xState = { data: { db, players: db.players, ranked, byId }, view: 'gm', gmTab: 'draft', draft: xssDraft };
    const xCb = { rerender: () => renderDraftArena(xssHost, xState, xCb), showToast: () => {} };
    renderDraftArena(xssHost, xState, xCb);
    assert(xssHost.querySelectorAll('svg, img:not(.psi-avatar-img):not(.team-logo)').length === 0, 'XSS HTML element injected into Draft Arena!');
    assert(xssHost.querySelectorAll('[onerror],[onload]').length === 0, 'Inline event attribute found in Draft Arena!');

    // Non-destructive slider: DOM element identity must remain identical after `input`
    const slBefore = xssHost.querySelector('#draft-fit-slider');
    slBefore.value = '40';
    slBefore.dispatchEvent(new Event('input', { bubbles: true }));
    assert(xssHost.querySelector('#draft-fit-slider') === slBefore, '#draft-fit-slider destroyed mid-drag!');
    assert(xssHost.querySelector('#draft-fit-weight-readout').textContent.includes('40%'), 'Readout failed live update');

    // Bo7 Re-Simulate monotonic seriesRunIdx
    xssHost.querySelector('#btn-sim-pk-series').click();
    assert(xssDraft.seriesRunIdx === 1, 'Expected seriesRunIdx=1');
    xssHost.querySelector('#btn-sim-pk-series').click();
    xssHost.querySelector('#btn-sim-pk-series').click();
    assert(xssDraft.seriesRunIdx === 3, 'Expected seriesRunIdx=3 on 3rd click');
    stopDraftTimers();
    xssHost.remove();

    // 3. P1-V4 Essay Peak Slider non-destructive drag
    const eHost = document.createElement('div');
    document.body.appendChild(eHost);
    const eState = {
      data: { players: db.players, ranked, defaults: db.defaults, recalculateCustom: (cw) => recalculatePool(db.players, cw, 'alltime', true, hasLivePo, optsBase) },
      essayId: 'mountain', essayPeakPct: 40, essayArchFilter: 'all', essayPriorK: 6.0,
    };
    renderEssaysView(eHost, eState, { rerender: () => {}, showTooltip: () => {}, moveTooltip: () => {}, hideTooltip: () => {}, openScout: () => {} });
    const eSl = eHost.querySelector('#essay-peak-slider');
    eSl.value = '55';
    eSl.dispatchEvent(new Event('input', { bubbles: true }));
    assert(eHost.querySelector('#essay-peak-slider') === eSl, '#essay-peak-slider destroyed mid-drag!');
    eHost.remove();

    // 4. P1-V5 Official Season A parity (pre-1977 est_po + modern)
    const wilt = byId.get('chambwi01');
    const wiltAb = computeSeasonAbilityRaw(wilt.s, w, false, true, hasLivePo);
    for (let i = 0; i < wilt.s.length; i++) {
      const aOff = computeOfficialSeasonA(wilt.s[i], w, hasLivePo);
      assert(Math.abs(aOff - wiltAb.aVals[i]) < 1e-9, `Season A drift on Wilt season ${i}: ${aOff} vs ${wiltAb.aVals[i]}`);
    }

    // 5. P2-3 2D Skill Map Top-5 label collision guarantee (Jordan AND LeBron explicitly labeled!)
    const aHost = document.createElement('div');
    document.body.appendChild(aHost);
    const aState = {
      data: { players: db.players, ranked, byId, allSeasons: [{ y: 2027 }] },
      archiveTab: 'scatter', scatterPreset: 'mountain_river', scatterTopN: 200, scatterEra: 'all', scatterPos: 'all', scatterHighlightId: null,
    };
    renderArchiveView(aHost, aState, { rerender: () => {}, showTooltip: () => {}, moveTooltip: () => {}, hideTooltip: () => {}, openScout: () => {}, shareScatterPoster: () => {} });
    const svgTexts = Array.from(aHost.querySelectorAll('svg.scatter-svg text')).map((el) => el.textContent.trim());
    assert(svgTexts.some((t) => t.includes('Jordan')), '2D Map missing Jordan label');
    assert(svgTexts.some((t) => t.includes('James')), `2D Map missing #2 LeBron label: ${svgTexts.join(', ')}`);
    aHost.remove();

    // 6. P2-5 Legacy bare hash aliases in main router
    assert(decodeRouteHash('#compare')?.view === 'compare', 'Alias #compare failed');
    assert(decodeRouteHash('#sim5v5')?.view === 'sim5v5', 'Alias #sim5v5 failed');
    assert(decodeRouteHash('#rules')?.view === 'rules', 'Alias #rules failed');
  });

  // Test 14: v2.3.1 Real Player Headshots (Team/Era/Decade/Time-Travel Jersey Matching + Silhouette Bypass + Anti-Spoiler)
  await runTest('v2.3.1 Headshots: 5-team KD jersey matching, All-Decade, Time-Travel, pre-2016 bridge, BBRef & Blind anti-spoiler', async () => {
    _resetHeadshotCachesForTest();
    const { ranked } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
    // Re-register real headshots matrix after cache reset
    if (hsChunk) registerHeadshotMatrix(hsChunk);
    const lbj = byId.get('jamesle01');
    const kd = byId.get('duranke01');
    const harden = byId.get('hardeja01');
    const luka = byId.get('doncilu01');
    const kg = byId.get('garneke01');
    const mj = byId.get('jordami01');
    const ewing = byId.get('ewingpa01');

    // 1. 2016 CLE LeBron -> cdn.nba.com 2015 CLE first, then latest, then BBRef
    const lbj16 = getHeadshotCandidates(lbj, { ver: 2016, tm: 'CLE' });
    assert(lbj16[0] === 'https://cdn.nba.com/headshots/nba/1610612739/2015/260x190/2544.png', `Wrong 2016 CLE URL: ${lbj16[0]}`);
    assert(lbj16.includes('https://cdn.nba.com/headshots/nba/latest/260x190/2544.png'), `Missing Tier 2 URL`);
    assert(lbj16[lbj16.length - 1] === 'https://www.basketball-reference.com/req/202106291/images/headshots/jamesle01.jpg', `Wrong Tier 3 URL`);

    // 2. 2020 LeBron auto-resolves LAL (1610612747) from hydrated player.s when tm omitted
    const lbj20 = getHeadshotCandidates(lbj, { ver: 2020 });
    assert(lbj20[0] === 'https://cdn.nba.com/headshots/nba/1610612747/2019/260x190/2544.png', `Auto-resolved 2020 LAL URL failed: ${lbj20[0]}`);

    // 3. Kevin Durant across ALL 5 franchises (OKC even for 2014 MVP & 'prime', GSW, BKN, PHX, HOU!)
    const kdOkc14 = getHeadshotCandidates(kd, { ver: 2014, tm: 'OKC' });
    const kdOkcPrime = getHeadshotCandidates(kd, { ver: 'prime', tm: 'OKC' });
    const kdGsw = getHeadshotCandidates(kd, { ver: 'prime', tm: 'GSW' });
    const kdBkn = getHeadshotCandidates(kd, { ver: 'prime', tm: 'BKN' });
    const kdPhx = getHeadshotCandidates(kd, { ver: 'prime', tm: 'PHX' });
    const kdHou = getHeadshotCandidates(kd, { ver: 'prime', tm: 'HOU' });
    assert(kdOkc14[0] === 'https://cdn.nba.com/headshots/nba/1610612760/2015/260x190/201142.png', `Expected 2014 OKC KD bridged to OKC 2015 jersey, got ${kdOkc14[0]}`);
    assert(kdOkcPrime[0] === 'https://cdn.nba.com/headshots/nba/1610612760/2015/260x190/201142.png', `Expected OKC Prime KD in OKC jersey, got ${kdOkcPrime[0]}`);
    assert(kdGsw[0].includes('/1610612744/'), `Expected GSW KD in GSW jersey, got ${kdGsw[0]}`);
    assert(kdBkn[0].includes('/1610612751/'), `Expected BKN KD in BKN jersey, got ${kdBkn[0]}`);
    assert(kdPhx[0].includes('/1610612756/'), `Expected PHX KD in PHX jersey, got ${kdPhx[0]}`);
    assert(kdHou[0].includes('/1610612745/'), `Expected HOU KD in HOU jersey, got ${kdHou[0]}`);

    // 4. All-Decade Context (2010s KD -> OKC/GSW never HOU; 2010s LeBron -> MIA peak jersey!; 2010s Harden -> HOU; 2020s Luka -> DAL)
    const kd10s = getHeadshotCandidates(kd, { decade: [2010, 2019] });
    const lbj10s = getHeadshotCandidates(lbj, { decade: [2010, 2019] });
    const har10s = getHeadshotCandidates(harden, { decade: [2010, 2019] });
    const luka20s = getHeadshotCandidates(luka, { decade: [2020, 2029] });
    assert(kd10s[0].includes('/1610612760/') || kd10s[0].includes('/1610612744/'), `2010s KD should wear OKC or GSW, got ${kd10s[0]}`);
    assert(lbj10s[0].includes('/assets/portraits/jamesle01/MIA.webp') || lbj10s[0].includes('/1610612739/'), `2010s LeBron should wear MIA or CLE, got ${lbj10s[0]}`);
    assert(har10s[0].includes('/1610612745/'), `2010s Harden should wear HOU, got ${har10s[0]}`);
    assert(luka20s[0].includes('/1610612742/'), `2020s Luka should wear DAL, got ${luka20s[0]}`);

    // 5. Time-Travel cutoff morphs KD across eras (2016 OKC -> 2018 GSW -> 2022 BKN -> 2024 PHX)
    assert(getHeadshotCandidates(kd, { maxYear: 2016 })[0].includes('/1610612760/2015/'), 'Time-Travel 2016 KD should wear OKC');
    assert(getHeadshotCandidates(kd, { maxYear: 2018 })[0].includes('/1610612744/2017/'), 'Time-Travel 2018 KD should wear GSW');
    assert(getHeadshotCandidates(kd, { maxYear: 2022 })[0].includes('/1610612751/2021/'), 'Time-Travel 2022 KD should wear BKN');
    assert(getHeadshotCandidates(kd, { maxYear: 2024 })[0].includes('/1610612756/2023/'), 'Time-Travel 2024 KD should wear PHX');

    // 6. Sim Lab exact pre-2016 season auto-bridges to same team's closest archive jersey (2014 KD -> OKC, 2010 LeBron -> CLE, 2004 KG -> MIN)
    assert(getHeadshotCandidates(kd, { ver: 2014 })[0].includes('/1610612760/2015/'), 'Sim Lab 2014 KD should auto-bridge to OKC jersey');
    assert(getHeadshotCandidates(lbj, { ver: 2010 })[0].includes('/1610612739/2015/'), 'Sim Lab 2010 LeBron should auto-bridge to CLE jersey');
    assert(getHeadshotCandidates(kg, { ver: 2004 })[0].includes('/1610612750/2015/'), 'Sim Lab 2004 KG should auto-bridge to MIN jersey');

    // 7. Pre-2016 MJ skips seasonal archive, starts with verified cdn.nba.com/latest
    const mj96 = getHeadshotCandidates(mj, { ver: 1996, tm: 'CHI' });
    assert(mj96[0] === 'https://cdn.nba.com/headshots/nba/latest/260x190/893.png', `Expected MJ cdn.nba.com primary, got ${mj96[0]}`);
    assert(mj96.length === 2 && mj96[1].includes('jordami01.jpg'), 'Expected MJ BBRef secondary fallback');

    // 8. Patrick Ewing (excluded NBA silhouette) routes directly to BBRef passport JPG with is-bref class
    const ewUrls = getHeadshotCandidates(ewing);
    assert(ewUrls.length === 1 && ewUrls[0].endsWith('/ewingpa01.jpg'), `Expected Ewing direct BBRef, got ${ewUrls}`);
    const ewHtml = renderAvatarHtml(ewing, { size: 'md' });
    assert(ewHtml.includes('is-bref'), 'Expected is-bref class on BBRef primary portrait');
    assert(!ewHtml.includes('onerror='), 'CSP violation: inline onerror attribute detected!');
    assert(ewHtml.includes('referrerpolicy="no-referrer"'), 'Missing referrerpolicy="no-referrer"');

    // 9. Synthetic live_* rookie ID uses nid only + slash-trade resolution
    const synUrls = getHeadshotCandidates({ id: 'live_zackaustin', nid: 1643113 });
    assert(synUrls.length === 1 && synUrls[0].endsWith('/1643113.png'), `Unexpected synthetic rookie URLs: ${synUrls}`);
    assert(resolveNbaTeamId('MIA/DET') === 1610612765, 'Slash-traded team failed closing-team NBA ID resolution');

    // 10. Blind Resume Anti-Spoiler Guard: ZERO portraits or player IDs in DOM before voting; BOTH portraits after vote!
    const bHost = document.createElement('div');
    document.body.appendChild(bHost);
    const bState = {
      data: { db, players: db.players, ranked, byId, sortedDimPools: { G: [], F: [], C: [] }, aging: null, allSeasons: [] },
      blind: { pairA: 'duncati01', pairB: 'bryanko01', choice: null, history: [] },
    };
    renderBlindResumeView(bHost, bState, { rerender: () => {}, shareBlindPoster: () => {}, openH2H: () => {}, openPlayer: () => {} });
    assert(bHost.querySelectorAll('.psi-avatar-img').length === 0, 'SPOILER BUG: Blind Resume rendered headshot before vote!');
    assert(!bHost.innerHTML.includes('duncati01') && !bHost.innerHTML.includes('bryanko01'), 'SPOILER BUG: Player ID leaked in Blind Resume DOM before vote!');

    bState.blind.choice = 'A';
    renderBlindResumeView(bHost, bState, { rerender: () => {}, shareBlindPoster: () => {}, openH2H: () => {}, openPlayer: () => {} });
    assert(bHost.querySelectorAll('.psi-avatar-img').length === 2, `Expected 2 revealed Blind Resume portraits after vote, got ${bHost.querySelectorAll('.psi-avatar-img').length}`);
    bHost.remove();
  });

  await runTest('v2.4 Exhaustive Pre-2016 Multi-Team Legends (Shaq/KG/LeBron), Role Players (Barnes/Fisher/Cui) & CORS Canvas', async () => {
    const stats = getHeadshotMatrixStats();
    assert(stats.loaded && stats.players >= 1600 && stats.seasonalTuples >= 6500, `Unexpected headshot matrix stats: ${JSON.stringify(stats)}`);

    // 1. Shaquille O'Neal across ALL 5 archived/live franchises (MIA, PHX, CLE, BOS WebP + LAL live NBA CDN)
    const shaq = byId.get('onealsh01');
    assert(getHeadshotCandidates(shaq, { ver: 2005, tm: 'MIA' })[0].endsWith('/assets/portraits/onealsh01/MIA.webp'), '2005 MIA Shaq failed');
    assert(getHeadshotCandidates(shaq, { ver: 2009, tm: 'PHX' })[0].endsWith('/assets/portraits/onealsh01/PHX.webp'), '2009 PHX Shaq failed');
    assert(getHeadshotCandidates(shaq, { ver: 2010, tm: 'CLE' })[0].endsWith('/assets/portraits/onealsh01/CLE.webp'), '2010 CLE Shaq failed');
    assert(getHeadshotCandidates(shaq, { ver: 2011, tm: 'BOS' })[0].endsWith('/assets/portraits/onealsh01/BOS.webp'), '2011 BOS Shaq failed');
    assert(getHeadshotCandidates(shaq, { ver: 2000, tm: 'LAL' })[0] === 'https://cdn.nba.com/headshots/nba/latest/260x190/406.png', '2000 LAL Shaq should stay crisp 260x190 LAL');
    // Shaq Time-Travel morphing across 4 different teams!
    assert(getHeadshotCandidates(shaq, { maxYear: 2005 })[0].endsWith('/onealsh01/MIA.webp'), 'Time-Travel 2005 Shaq should wear MIA');
    assert(getHeadshotCandidates(shaq, { maxYear: 2009 })[0].endsWith('/onealsh01/PHX.webp'), 'Time-Travel 2009 Shaq should wear PHX');
    assert(getHeadshotCandidates(shaq, { maxYear: 2010 })[0].endsWith('/onealsh01/CLE.webp'), 'Time-Travel 2010 Shaq should wear CLE');
    assert(getHeadshotCandidates(shaq, { maxYear: 2011 })[0].endsWith('/onealsh01/BOS.webp'), 'Time-Travel 2011 Shaq should wear BOS');

    // 2. Kevin Garnett (MIN / BOS / BKN) & LeBron (MIA / CLE / LAL / PHI)
    const kg = byId.get('garneke01');
    assert(getHeadshotCandidates(kg, { ver: 2008, tm: 'BOS' })[0].endsWith('/garneke01/BOS.webp'), '2008 BOS KG failed');
    assert(getHeadshotCandidates(kg, { ver: 2014, tm: 'BKN' })[0].endsWith('/garneke01/BKN.webp'), '2014 BKN KG failed');
    assert(getHeadshotCandidates(kg, { ver: 2004, tm: 'MIN' })[0].includes('/1610612750/2015/708.png') || getHeadshotCandidates(kg, { ver: 2004, tm: 'MIN' })[0].includes('/1610612750/2015/260x190/708.png'), '2004 MIN KG failed');
    const lbj = byId.get('jamesle01');
    assert(getHeadshotCandidates(lbj, { ver: 2013, tm: 'MIA' })[0].endsWith('/jamesle01/MIA.webp'), '2013 MIA LeBron failed');
    assert(getHeadshotCandidates(lbj, { maxYear: 2014 })[0].endsWith('/jamesle01/MIA.webp'), 'Time-Travel 2014 LeBron should wear MIA');

    // 3. Journeyman & Obscure Role Players (Matt Barnes 7 teams, Derek Fisher 4 teams, Robert Horry, Smush Parker, DeShawn Stevenson, Cui Yongxi)
    const barnes = byId.get('barnema02');
    assert(getHeadshotCandidates(barnes, { ver: 2009, tm: 'PHX' })[0].endsWith('/barnema02/PHX.webp'), '2009 PHX Matt Barnes failed');
    assert(getHeadshotCandidates(barnes, { ver: 2010, tm: 'ORL' })[0].endsWith('/barnema02/ORL.webp'), '2010 ORL Matt Barnes failed');
    assert(getHeadshotCandidates(barnes, { ver: 2011, tm: 'LAL' })[0].endsWith('/barnema02/LAL.webp'), '2011 LAL Matt Barnes failed');
    assert(getHeadshotCandidates(barnes, { ver: 2014, tm: 'LAC' })[0].endsWith('/barnema02/LAC.webp'), '2014 LAC Matt Barnes failed');
    assert(getHeadshotCandidates(barnes, { ver: 2016, tm: 'MEM' })[0].includes('/1610612763/2015/260x190/2440.png'), '2016 MEM Matt Barnes failed');
    assert(getHeadshotCandidates(barnes, { ver: 2017, tm: 'SAC' })[0].includes('/1610612758/2016/260x190/2440.png'), '2017 SAC Matt Barnes failed');
    assert(getHeadshotCandidates(barnes, { ver: 2017, tm: 'GSW' })[0].includes('/1610612744/2016/260x190/2440.png'), '2017 GSW Matt Barnes failed');
    const fisher = byId.get('fishede01');
    assert(getHeadshotCandidates(fisher, { ver: 2005, tm: 'GSW' })[0].endsWith('/fishede01/GSW.webp'), '2005 GSW Derek Fisher failed');
    assert(getHeadshotCandidates(fisher, { ver: 2011, tm: 'LAL' })[0].endsWith('/fishede01/LAL.webp'), '2011 LAL Derek Fisher failed');
    assert(getHeadshotCandidates(fisher, { ver: 2013, tm: 'DAL' })[0].endsWith('/fishede01/DAL.webp'), '2013 DAL Derek Fisher failed');
    assert(getHeadshotCandidates(fisher, { ver: 2014, tm: 'OKC' })[0].endsWith('/fishede01/OKC.webp'), '2014 OKC Derek Fisher failed');
    const horry = byId.get('horryro01');
    assert(getHeadshotCandidates(horry, { ver: 2003, tm: 'LAL' })[0].endsWith('/horryro01/LAL.webp'), '2003 LAL Robert Horry failed');
    assert(getHeadshotCandidates(horry, { ver: 2005, tm: 'SAS' })[0].endsWith('/horryro01/SAS.webp'), '2005 SAS Robert Horry failed');
    const stevenson = byId.get('stevede01');
    assert(getHeadshotCandidates(stevenson, { ver: 2007, tm: 'WAS' })[0].endsWith('/stevede01/WAS.webp'), '2007 WAS DeShawn Stevenson failed');
    const cui = byId.get('cuiyo01');
    assert(getHeadshotCandidates(cui, { ver: 2025, tm: 'BKN' })[0].includes('/1610612751/2024/260x190/1642385.png'), '2025 BKN Cui Yongxi failed');
    assert(stats.localPortraits >= 1850, `Expected >= 1850 local portraits in matrix, got ${stats.localPortraits}`);

    // 4. Same-origin self-hosted WebP draws onto HTML5 Canvas with ZERO CORS tainting!
    const shaqBosImg = await loadCanvasHeadshot(shaq, { ver: 2011, tm: 'BOS' });
    assert(shaqBosImg && shaqBosImg.naturalWidth > 100, 'Same-origin Shaq BOS WebP failed to load for Canvas');
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    c.getContext('2d').drawImage(shaqBosImg, 0, 0, 64, 64);
    const dataUrl = c.toDataURL('image/png');
    assert(dataUrl.startsWith('data:image/png;base64,') && dataUrl.length > 500, 'Canvas tainted on self-hosted WebP!');
  });

  await runTest('v3.0 P0 Engine/Headshot/Dynasty Fixes: Post-Trade CDN, Clamped psiCost, Detached Essays & Official Baseline', async () => {
    const { ranked } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);

    // 1. Hypothetical post-trade team (Giannis -> LAL 2027) & future Dynasty years (2028-2030) NEVER fire invalid cdn.nba.com seasonal URLs
    const giannis = byId.get('antetgi01');
    const giannisLal27 = getHeadshotCandidates(giannis, { ver: 2027, tm: 'LAL' });
    assert(!giannisLal27.some((u) => u.includes('/1610612747/2026/')), `Invalid hypothetical LAL 2027 CDN URL emitted: ${giannisLal27}`);
    const jokic = byId.get('jokicni01');
    const jokic2029 = getHeadshotCandidates(jokic, { ver: 2029, tm: 'DEN' });
    assert(!jokic2029.some((u) => u.includes('/2028/')), `Invalid future 2029 Dynasty CDN URL emitted: ${jokic2029}`);

    // 2. Clamped positive psiCost [8, 100] on negative-PSI players + immutable officialBaseline (p.pa) isolation
    const lowP = ranked[ranked.length - 1];
    const lowInst = resolvePlayerInstance({ id: lowP.id, ver: 'prime' }, byId);
    assert(lowInst && lowInst.psiCost >= 8 && lowInst.psiCost <= 100, `psiCost out of bounds [8,100]: ${lowInst?.psiCost}`);
    const mj = byId.get('jordami01');
    const savedPsi = mj._psi;
    mj._psi = 12.34;
    try {
      const offInst = resolvePlayerInstance({ id: 'jordami01', ver: 'prime' }, byId, { officialBaseline: true });
      assert(offInst && offInst.psiCost > 75, `officialBaseline failed to read immutable p.pa: got ${offInst?.psiCost}`);
    } finally {
      mj._psi = savedPsi;
    }

    // 3. Detached Essay recalculation NEVER mutates global byId._psi / _rank
    const mjPsiBefore = mj._psi;
    const mjRankBefore = mj._rank;
    const extremeW = cloneWeights(w);
    extremeW.peak_share = 0.68; extremeW.cum_share = 0.10; extremeW.mean_share = 0.22;
    const det = recalculatePoolDetached(db.players, extremeW, 'alltime', true, hasLivePo, optsBase);
    assert(det.ranked.length === db.players.length, 'Detached pool count mismatch');
    assert(mj._psi === mjPsiBefore && mj._rank === mjRankBefore, `Global byId mutated by recalculatePoolDetached! ${mj._psi} vs ${mjPsiBefore}`);

    // 4. Dynasty year prefix & dynamic bilingual outcome labels
    const dynRow = { year: 2029, champTm: 'OKC', champName: '2027 OKC', outcomeKind: 'champ', focusSeed: 1 };
    assert(formatDynastyChampLabel(dynRow).startsWith('2029 '), `Stale Dynasty year prefix: ${formatDynastyChampLabel(dynRow)}`);
    setLang('zh');
    assert(formatDynastyOutcome(dynRow).includes('总冠军'), `ZH Dynasty outcome failed: ${formatDynastyOutcome(dynRow)}`);
    setLang('en');
    assert(formatDynastyOutcome(dynRow).includes('Champion'), `EN Dynasty outcome failed: ${formatDynastyOutcome(dynRow)}`);

    // 5. Cached active 2026-27 stars & rookies (Wemby, Cooper Flagg) load CORS-free local WebP onto Canvas!
    for (const pid of ['wembavi01', 'flaggco01']) {
      const pObj = byId.get(pid);
      const img = await loadCanvasHeadshot(pObj);
      assert(img && img.naturalWidth > 100, `Cached 2026-27 portrait failed to load for ${pid}`);
      const cv = document.createElement('canvas');
      cv.width = 48; cv.height = 48;
      cv.getContext('2d').drawImage(img, 0, 0, 48, 48);
      assert(cv.toDataURL('image/png').startsWith('data:image/png;base64,'), `Canvas tainted for ${pid}`);
    }
  });

  await runTest('v3.0 Unified Router (#v=pillar&tab=&ids=&player=), 4-Tab Universal Player Drawer & Custom Watermark Posters', async () => {
    const aging = await (await fetch('/app/data/aging_curves.json')).json();
    const { ranked, benchmarks } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);

    // 1. Canonical v3.0 router roundtrips + multiSlots #ids= + zero #p= collision
    const hMulti = encodeRouteHash({
      pillar: 'compare', pillarTab: { compare: 'multi' },
      multiSlots: [{ id: 'jordami01', ver: '1996' }, { id: 'jamesle01', ver: '2013' }, { id: 'jokicni01', ver: 'career' }],
      scope: 'alltime', timeYear: 2027, db, weights: db.defaults,
    }, db.defaults);
    const dMulti = decodeRouteHash(hMulti);
    assert(dMulti.pillar === 'compare' && dMulti.tab === 'multi' && dMulti.multiSlots.length === 3 && dMulti.multiSlots[0].ver === '1996', `Multi hash failed: ${hMulti}`);

    const dLegacySim = decodeRouteHash('#v=sim&p=bulls96_vs_gsw17&rs=physical90s');
    assert(dLegacySim.pillar === 'arena' && dLegacySim.tab === 'matchup' && dLegacySim.simPreset === 'bulls96_vs_gsw17', 'Legacy #v=sim&p= collision!');

    const dLegacyScout = decodeRouteHash('#v=scout&id=wembavi01');
    assert(dLegacyScout.player === 'wembavi01' && dLegacyScout.ptab === 'twins', 'Legacy #v=scout&id= decode failed');

    // 2. Collision-free portrait key across versions & teams
    assert(portraitCacheKey('jordami01', 1996, 'CHI') !== portraitCacheKey('jordami01', 1991, 'CHI'), 'Portrait key collided across years');
    assert(portraitCacheKey('duranke01', 'prime', 'OKC') !== portraitCacheKey('duranke01', 'prime', 'GSW'), 'Portrait key collided across teams');

    // 3. Universal 4-Tab Player Profile Drawer renders Overview (with Archetype + Percentiles), Honors, Twins & Forecast, and Seasons
    const dHost = document.createElement('div');
    document.body.appendChild(dHost);
    const sortedDimPools = buildPositionalDimPools(ranked);
    const fakeDrawerState = {
      db, byId, ranked, benchmarks, weights: w, defaults: db.defaults, aging, sortedDimPools,
      includeLive: true, dossierTab: 'overview', dossierExpanded: false,
    };
    const noopDrawerCb = {
      activeMaxYear: () => null, hasLivePlayoffs: () => hasLivePo,
      pinBtnMeta: () => ({ cls: '', label: '+ VS' }),
      closeDossier: () => {}, toggleExpand: () => {}, stepDossierRank: () => {},
      pinPlayerToDock: () => {}, openShareCard: () => {}, copyDeepLink: () => {},
      openPlayer: () => {}, openCompare: () => {}, sendToSim: () => {}, cloneToWhatIf: () => {}, onTabChange: () => {},
    };
    for (const tab of ['overview', 'honors', 'twins', 'seasons']) {
      fakeDrawerState.dossierTab = tab;
      renderDossierView(dHost, 'jokicni01', fakeDrawerState, noopDrawerCb);
      assert(dHost.querySelectorAll('.dossier-tab').length === 4, `Expected 4 drawer tabs on ${tab}`);
      if (tab === 'overview') {
        assert(dHost.textContent.includes('Positional Percentiles'), 'Overview tab missing Positional Percentiles');
        const jokicPcts = computePositionalPercentiles(byId.get('jokicni01'), sortedDimPools);
        assert(jokicPcts[0] >= 95 && jokicPcts[2] >= 98 && jokicPcts[3] >= 98, `Jokic percentiles stale/50th: ${jokicPcts}`);
        assert(dHost.textContent.includes('99th'), 'Overview tab failed to render 99th percentile for Jokic');
      }
      if (tab === 'twins') assert(dHost.textContent.includes('P10') && dHost.textContent.includes('P90'), 'Twins tab missing Aging Cone');
    }
    dHost.remove();

    // 4. Custom-formula watermark poster renders cleanly
    const pulse = await (await fetch('/app/data/live_pulse.json')).json();
    const customPulsePng = await generatePulsePosterDataUrl(pulse, { players: db.players.length, seasons: 27506, isCustom: true });
    assert(customPulsePng.startsWith('data:image/png;base64,') && customPulsePng.length > 20000, 'Custom-watermark Pulse poster failed');
  });

  await runTest('v3.1 Spin-Draft Fairness Overhaul: 3-Tier Positions, Usage/Prime/Provisional, Basketball Truth, Parity & Slot Swap', async () => {
    const { ranked } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
    const frs = db.meta.franchises || [];

    // 1. Unified 3-Tier Position Fit (zero false OOPs for KD/Ben Wallace/Draymond/LeBron/Duncan/AD/KG/Harden; strict Hard OOP)
    const checkTier = (pid, ver, slot, expected) => {
      const inst = resolvePlayerInstance({ id: pid, ver }, byId, { officialBaseline: true });
      assert(inst, `Missing instance ${pid} ${ver}`);
      const got = evaluateSlotPositionFit(inst, slot).tier;
      assert(got === expected, `Expected ${pid}(${ver}) @ ${slot} = ${expected}, got ${got}`);
    };
    checkTier('duranke01', 2014, 'SF', 'natural');
    checkTier('duranke01', 2019, 'PF', 'natural');
    checkTier('wallabe01', 2004, 'C', 'natural');
    checkTier('greendr01', 2016, 'C', 'natural');
    checkTier('jamesle01', 2013, 'SF', 'natural');
    checkTier('jamesle01', 2020, 'PG', 'natural');
    checkTier('duncati01', 2003, 'PF', 'natural');
    checkTier('duncati01', 2003, 'C', 'natural');
    checkTier('davisan02', 2020, 'C', 'natural');
    checkTier('garneke01', 2004, 'PF', 'natural');
    checkTier('hardeja01', 2018, 'PG', 'natural');
    checkTier('curryst01', 2016, 'SG', 'flex');
    checkTier('leonaka01', 2019, 'SG', 'flex');
    checkTier('curryst01', 2016, 'C', 'hard_oop');
    checkTier('westbru01', 2017, 'PF', 'hard_oop');
    checkTier('onealsh01', 2000, 'PG', 'hard_oop');
    checkTier('wembavi01', 2025, 'SG', 'hard_oop');

    // 2. Hard-OOP Enforcement: 0.82x in-slot talent + Fit Cap (<=68 for 1 OOP, <=55 for 2+) + 0-OOP beats 4-OOP at default 28% Fit!
    const clean5 = [
      { id: 'curryst01', ver: 2016 }, { id: 'jordami01', ver: 1996 }, { id: 'duranke01', ver: 2014 },
      { id: 'duncati01', ver: 2003 }, { id: 'wallabe01', ver: 2004 },
    ];
    const oneOop5 = [
      { id: 'wallabe01', ver: 2004 }, { id: 'jordami01', ver: 1996 }, { id: 'duranke01', ver: 2014 },
      { id: 'duncati01', ver: 2003 }, { id: 'curryst01', ver: 2016 }, // 2 Hard OOPs: Wallace@PG, Curry@C
    ];
    const singleOop5 = [
      { id: 'johnsma02', ver: 1987 }, { id: 'jordami01', ver: 1996 }, { id: 'duranke01', ver: 2014 },
      { id: 'duncati01', ver: 2003 }, { id: 'curryst01', ver: 2016 }, // 1 Hard OOP: Curry@C
    ];
    const evClean = evaluateLineupFit5v5(clean5, byId, 'neutral');
    const evSingleOop = evaluateLineupFit5v5(singleOop5, byId, 'neutral');
    const evTwoOop = evaluateLineupFit5v5(oneOop5, byId, 'neutral');
    assert(evClean.hardOopCount === 0, `Expected 0 Hard OOP on clean5, got ${evClean.hardOopCount}`);
    assert(evSingleOop.hardOopCount === 1 && evSingleOop.fitIndex <= 68.0, `1-OOP Fit cap broken: count=${evSingleOop.hardOopCount}, fit=${evSingleOop.fitIndex}`);
    assert(evTwoOop.hardOopCount >= 2 && evTwoOop.fitIndex <= 55.0, `2+-OOP Fit cap broken: count=${evTwoOop.hardOopCount}, fit=${evTwoOop.fitIndex}`);
    assert(evClean.rawTalent > evTwoOop.rawTalent + 3.0, `0.82x Hard-OOP talent penalty missing: clean=${evClean.rawTalent}, oop=${evTwoOop.rawTalent}`);

    // Forensic Audit Case: Cohesive 0-OOP Blue Squad MUST beat Higher-Individual-Talent 4-OOP Red Chaos Squad at default 28% Fit!
    const cohesiveBlue = [
      { id: 'paulch01', ver: 2009 }, { id: 'thompkl01', ver: 2016 }, { id: 'pippesc01', ver: 1996 },
      { id: 'nowitdi01', ver: 2011 }, { id: 'goberru01', ver: 2021 },
    ];
    const chaos4OopRed = [
      { id: 'onealsh01', ver: 2000 }, // PG (Hard OOP)
      { id: 'jokicni01', ver: 2023 }, // SG (Hard OOP)
      { id: 'curryst01', ver: 2016 }, // SF (Hard OOP)
      { id: 'jamesle01', ver: 2013 }, // PF (natural)
      { id: 'jordami01', ver: 1996 }, // C (Hard OOP)
    ];
    const evBlue = evaluateLineupFit5v5(cohesiveBlue, byId, 'neutral');
    const evRed = evaluateLineupFit5v5(chaos4OopRed, byId, 'neutral');
    const mChaos = evaluateDraftMatchup(evBlue, evRed, { fitWeight: 0.28, ruleset: 'neutral' });
    assert(evRed.hardOopCount === 4, `Expected 4 Hard OOPs on chaosRed, got ${evRed.hardOopCount}`);
    assert(mChaos.seriesProbA > 0.55, `Cohesive 0-OOP Blue failed to beat 4-OOP Red at 28% Fit! probA=${mChaos.seriesProbA.toFixed(3)}, powA=${mChaos.powerA}, powB=${mChaos.powerB}`);

    // 3. Axis 1 Usage Calibration: 0 false 1-player warning + superstar spread >= 40 vs ball-hog stack
    const evOne = evaluateLineupFit5v5([{ id: 'jamesle01', ver: 2013 }, null, null, null, null], byId, 'neutral');
    assert(evOne.axes.usage === 80, `1-player lineup should be neutral usage=80, got ${evOne.axes.usage}`);
    assert(!evOne.notes.some((n) => /ball-dominance|球权/i.test(n.label)), `False 1-player usage warning: ${JSON.stringify(evOne.notes)}`);
    const evSuper = evaluateLineupFit5v5([
      { id: 'curryst01', ver: 2016 }, { id: 'jordami01', ver: 1996 }, { id: 'jamesle01', ver: 2013 },
      { id: 'duranke01', ver: 2014 }, { id: 'jokicni01', ver: 2023 },
    ], byId, 'neutral');
    const evIso = evaluateLineupFit5v5([
      { id: 'iversal01', ver: 2001 }, { id: 'westbru01', ver: 2017 }, { id: 'hardeja01', ver: 2019 },
      { id: 'anthoca01', ver: 2013 }, { id: 'onealsh01', ver: 2000 },
    ], byId, 'neutral');
    assert(evSuper.axes.usage >= 40, `Compatible superstar usage collapsed to ${evSuper.axes.usage}`);
    assert(evSuper.axes.usage - evIso.axes.usage >= 15, `Usage axis failed to separate super (${evSuper.axes.usage}) vs ISO stack (${evIso.axes.usage})`);

    // 4. Career Prime Harmonization & Provisional 2026-27 Wemby De-Inflation
    const mjPrime = resolvePlayerInstance({ id: 'jordami01', ver: 'prime' }, byId, { officialBaseline: true });
    const mj96 = resolvePlayerInstance({ id: 'jordami01', ver: 1996 }, byId, { officialBaseline: true });
    assert(mjPrime.pkScore >= 78 && Math.abs(mjPrime.pkScore - mj96.pkScore) <= 10, `MJ Prime PK trap remains: prime=${mjPrime.pkScore} vs 96=${mj96.pkScore}`);
    const wemby27 = resolvePlayerInstance({ id: 'wembavi01', ver: 2027 }, byId, { officialBaseline: true });
    assert(wemby27 && wemby27.pkScore < 94, `Provisional '27 Wemby still inflated to ${wemby27?.pkScore}`);

    // 5. Basketball Truth: Rim-Dunkers NOT Stretch Bigs, Pre-1977 NOT non-shooters, Phantom Mid-Season Trades = 0
    const evBigCheck = evaluateLineupFit5v5([
      { id: 'havlijo01', ver: 1971 }, { id: 'jonessa01', ver: 1965 }, { id: 'willizi01', ver: 2021 },
      { id: 'antetgi01', ver: 2020 }, { id: 'duncati01', ver: 2003 },
    ], byId, 'neutral');
    assert(evBigCheck.profiled[0].grav >= 0.39, `Pre-1977 Havlicek penalized as non-shooter: grav=${evBigCheck.profiled[0].grav}`);
    assert(evBigCheck.profiled[1].grav >= 0.39, `Pre-1977 Sam Jones penalized as non-shooter: grav=${evBigCheck.profiled[1].grav}`);
    assert(evBigCheck.profiled[2].grav <= 0.44, `Zion hallucinated as stretch big: grav=${evBigCheck.profiled[2].grav}`);
    assert(evBigCheck.profiled[3].grav <= 0.44, `Giannis hallucinated as stretch big: grav=${evBigCheck.profiled[3].grav}`);
    assert(evBigCheck.profiled[4].grav <= 0.44, `Duncan hallucinated as stretch big: grav=${evBigCheck.profiled[4].grav}`);
    const evStretch = evaluateLineupFit5v5([
      { id: 'curryst01', ver: 2016 }, { id: 'thompkl01', ver: 2016 }, { id: 'duranke01', ver: 2017 },
      { id: 'nowitdi01', ver: 2011 }, { id: 'jokicni01', ver: 2023 },
    ], byId, 'neutral');
    assert(evStretch.profiled[3].grav >= 0.72 && evStretch.profiled[4].grav >= 0.72, `True stretch bigs Dirk/Jokic lost gravity: ${evStretch.profiled[3].grav}, ${evStretch.profiled[4].grav}`);

    assert(findRealTeammatePairs([resolvePlayerInstance({ id: 'duranke01', ver: 2023 }, byId), resolvePlayerInstance({ id: 'bridgmi01', ver: 2023 }, byId)]).length === 0, 'Phantom KD<->Mikal Bridges trade detected as teammates!');
    assert(findRealTeammatePairs([resolvePlayerInstance({ id: 'doncilu01', ver: 2025 }, byId), resolvePlayerInstance({ id: 'davisan02', ver: 2025 }, byId)]).length === 0, 'Phantom Luka<->AD trade detected as teammates!');
    assert(findRealTeammatePairs([resolvePlayerInstance({ id: 'halibty01', ver: 2022 }, byId), resolvePlayerInstance({ id: 'sabondo01', ver: 2022 }, byId)]).length === 0, 'Phantom Haliburton<->Sabonis trade detected as teammates!');
    assert(findRealTeammatePairs([resolvePlayerInstance({ id: 'leonaka01', ver: 2019 }, byId), resolvePlayerInstance({ id: 'gasolma01', ver: 2019 }, byId)]).length >= 1, 'Real 2019 TOR deadline teammates Kawhi+Marc Gasol lost!');

    // Verdict exact arithmetic reconciliation & PO Elevation cap [-1.5, +1.5]
    assert(Math.abs(mChaos.poElevContribA) <= 1.501 && Math.abs(mChaos.poElevContribB) <= 1.501, `PO Elev contrib uncapped: ${mChaos.poElevContribA}, ${mChaos.poElevContribB}`);
    const checkPowA = (1 - mChaos.fitWeight) * evBlue.rawTalent + mChaos.fitWeight * evBlue.fitIndex + mChaos.poElevContribA + mChaos.counterEdgeA;
    assert(Math.abs(checkPowA - mChaos.totalPowerA) < 0.25, `Verdict math drift: computed ${checkPowA.toFixed(2)} vs totalPowerA ${mChaos.totalPowerA}`);

    // 6. Fair-Spin Parity Engine (Tiered Buckets + Shared Snake Schedule) + Smart AI GM MIA SF Search + Tactical Reroll
    const frBuckets = buildFranchiseTierBuckets(frs, db.players);
    assert(frBuckets.length === 5 && frBuckets.every((b) => b.length >= 4), 'Franchise tier buckets invalid');
    const tyBuckets = buildTeamYearTierBuckets(frs, db.players);
    assert(tyBuckets.length === 5 && tyBuckets.every((b) => b.length >= 50), 'TeamYear tier buckets invalid');
    const sched = createTierSchedule(12345);
    assert(sched.slice().sort().join(',') === '0,1,2,3,4', `Tier schedule not a 0..4 permutation: ${sched}`);
    const snake = createSharedSnakeSchedule('franchise', frs, db.players, 54321);
    assert(snake.length === 5 && new Set(snake.map((x) => x.tm)).size === 5, `Snake schedule invalid: ${JSON.stringify(snake)}`);

    const needSfRoster = [
      { id: 'curryst01', ver: 2016 }, { id: 'jordami01', ver: 1996 }, null,
      { id: 'duncati01', ver: 2003 }, { id: 'onealsh01', ver: 2000 },
    ];
    const miaPool = buildFranchiseCandidatePool('MIA', frs, db.players, new Set(needSfRoster.filter(Boolean).map((x) => x.id)));
    const aiMiaMove = pickSmartAiDraftMove(needSfRoster, miaPool, byId, { fitWeight: 0.28, ruleset: 'neutral' });
    assert(aiMiaMove && aiMiaMove.slotIdx === 2 && aiMiaMove.previewEval.hardOopCount === 0, `AI MIA SF pick caused OOP: ${aiMiaMove?.id}, hardOop=${aiMiaMove?.previewEval?.hardOopCount}`);
    assert(shouldAiReroll(needSfRoster, { previewEval: { hardOopCount: 1 } }, byId, 'neutral') === true, 'shouldAiReroll failed to trigger on Pick #5 Hard OOP');
    assert(shouldAiReroll(needSfRoster, { previewEval: { hardOopCount: 0 } }, byId, 'neutral') === false, 'shouldAiReroll falsely triggered on clean Pick #5');

    // 7. DOM Verification: Full 20-Season Dropdown (No 12-Yr Truncation), Pre-Lock Slot Swap, Auditable Verdict & Clean Rule Switch
    const vHost = document.createElement('div');
    document.body.appendChild(vHost);
    const vDraft = createInitialDraftState();
    vDraft.currentSpin = { tm: 'LAL', year: null, side: 'A', tier: 1 };
    vDraft.rosterA = [{ id: 'onealsh01', ver: 2000, tm: 'LAL' }, null, null, null, { id: 'curryst01', ver: 2016, tm: 'GSW' }];
    const vState = { data: { db, players: db.players, ranked, byId }, view: 'gm', gmTab: 'draft', draft: vDraft };
    const vCb = { rerender: () => renderDraftArena(vHost, vState, vCb), showToast: () => {} };
    renderDraftArena(vHost, vState, vCb);

    // Kobe dropdown must show ALL 20 LAL seasons + Career Prime (>=21 options!)
    const kobeSel = vHost.querySelector('.draft-ver-sel[data-pid="bryanko01"]');
    assert(kobeSel && kobeSel.options.length >= 21, `Kobe dropdown truncated! options=${kobeSel?.options?.length}`);

    // Pre-Lock Slot Swap: swap PG (Shaq, Hard OOP) <-> C (Curry, Hard OOP) -> both become Natural with 0 HARD OOP badges on Team Board!
    assert(vHost.querySelector('.draft-boards-grid').textContent.includes('HARD OOP'), 'Expected HARD OOP badges on Team Board before swap');
    vHost.querySelector('[data-swap-side="A"][data-swap-idx="0"]').click();
    assert(vDraft.swapSource?.idx === 0, 'Slot swap source not selected');
    vHost.querySelector('[data-swap-side="A"][data-swap-idx="4"]').click();
    assert(vDraft.rosterA[0].id === 'curryst01' && vDraft.rosterA[4].id === 'onealsh01', 'Slot swap did not exchange PG <-> C!');
    assert(!vHost.querySelector('.draft-boards-grid').textContent.includes('HARD OOP'), 'HARD OOP badge remained on Team Board after swapping Curry->PG and Shaq->C!');

    // Complete rosters -> Verdict decomposition includes Playoff Elevation, Real Teammate Bonus, Total Match Power
    vDraft.rosterA = clean5;
    vDraft.rosterB = cohesiveBlue;
    vDraft.currentSpin = null;
    renderDraftArena(vHost, vState, vCb);
    assert(vHost.textContent.includes('Playoff Elevation') && vHost.textContent.includes('Total Match Power'), 'Auditable Verdict table missing Playoff Elevation / Total Match Power rows');

    // Switching spin rule -> clean reset + 2 rerolls for team_year
    vHost.querySelector('[data-spinrule="team_year"]').click();
    assert(vDraft.spinRule === 'team_year' && vDraft.rerollsA === 2 && vDraft.rosterA.every((x) => !x), 'Spin rule switch failed clean reset or 2 rerolls');
    vHost.querySelector('[data-fairmode="snake"]').click();
    assert(vDraft.fairMode === 'snake', 'Fair-Spin mode switch to Snake failed');
    stopDraftTimers();
    vHost.remove();
  });

  await runTest('v4.0 Possession-by-Possession Broadcast Engine, 8-Man Spin-Draft, Head Coach Tactics & Live DOM Studio', async () => {
    const { ranked } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
    const frs = db.meta.franchises || [];
    const bulls96 = SIM_PRESETS.find((p) => p.id === 'bulls96_vs_warriors17').teamA;
    const gsw17 = SIM_PRESETS.find((p) => p.id === 'bulls96_vs_warriors17').teamB;

    // 1. Exact Box-Score Accounting, Shot-Zone Realism & 8-Man Substitutions ('96 Bulls vs '17 Warriors)
    const g1 = createLiveGameState({
      rosterA: bulls96, rosterB: gsw17, labelA: '1996 Bulls', labelB: '2017 Warriors',
      byId, ruleset: 'neutral', fitWeight: 0.28, seed: 424242, gameNumber: 1,
    });
    simRestOfGame(g1);
    assert(g1.finished && (g1.winner === 'A' || g1.winner === 'B') && g1.scoreA !== g1.scoreB, 'Game did not finish with a valid winner');
    assert(g1.scoreA >= 70 && g1.scoreA <= 165 && g1.scoreB >= 70 && g1.scoreB <= 165, `Unrealistic score: ${g1.scoreA}-${g1.scoreB}`);
    assert(g1.possCount >= 145 && g1.possCount <= 265, `Unrealistic possession count: ${g1.possCount}`);

    // Exact point accounting: sum(player.pts) === teamScore, sum(quarterScores) === teamScore, 2*FGM + 3PM + FTM === PTS!
    const sumPtsA = g1.playersA.reduce((s, p) => s + p.stats.pts, 0);
    const sumPtsB = g1.playersB.reduce((s, p) => s + p.stats.pts, 0);
    const sumQA = g1.quarterScoresA.reduce((s, x) => s + x, 0);
    const sumQB = g1.quarterScoresB.reduce((s, x) => s + x, 0);
    assert(sumPtsA === g1.scoreA && sumQA === g1.scoreA, `Blue accounting mismatch: pts=${sumPtsA}, q=${sumQA}, score=${g1.scoreA}`);
    assert(sumPtsB === g1.scoreB && sumQB === g1.scoreB, `Red accounting mismatch: pts=${sumPtsB}, q=${sumQB}, score=${g1.scoreB}`);
    for (const p of [...g1.playersA, ...g1.playersB]) {
      const checkPts = (p.stats.fgm - p.stats.tpm) * 2 + p.stats.tpm * 3 + p.stats.ftm;
      assert(checkPts === p.stats.pts, `Player ${p.id} math error: ${checkPts} !== ${p.stats.pts}`);
    }
    // Bench players (6TH/7TH/8TH) actually got subbed in & played minutes!
    const benchSecA = g1.playersA.filter((p) => !p.isStarter).reduce((s, p) => s + p.secPlayed, 0);
    assert(benchSecA > 600, `Bench rotation did not play meaningful minutes: ${benchSecA}s`);

    // Shot-zone realism: Shaq takes ZERO 3PTs while Curry takes real 3PT volume!
    const shaqVsCurry = createLiveGameState({
      rosterA: SIM_PRESETS[0].teamA, rosterB: SIM_PRESETS[0].teamB,
      labelA: 'Curry+Shaq', labelB: 'MJ+Jokic', byId, ruleset: 'neutral', seed: 9911, gameNumber: 1,
    });
    simRestOfGame(shaqVsCurry);
    const shaqP = shaqVsCurry.playersA.find((p) => p.id === 'onealsh01');
    const curryP = shaqVsCurry.playersA.find((p) => p.id === 'curryst01');
    assert(shaqP && shaqP.stats.tpa <= 1, `Shaq shot too many 3s: ${shaqP?.stats?.tpa}`);
    assert(curryP && curryP.stats.tpa >= 3, `Curry shot too few 3s: ${curryP?.stats?.tpa}`);

    // 2. Real Coaching Levers: Pace changes possession volume, Timeout restores stamina, Manual Sub works, AI Coach adapts!
    const gSlow = createLiveGameState({ rosterA: bulls96, rosterB: gsw17, byId, coachA: { pace: 'slow' }, coachB: { pace: 'slow' }, seed: 7711 });
    const gFast = createLiveGameState({ rosterA: bulls96, rosterB: gsw17, byId, coachA: { pace: 'fast' }, coachB: { pace: 'fast' }, seed: 7711 });
    simRestOfGame(gSlow); simRestOfGame(gFast);
    assert(gFast.possCount > gSlow.possCount + 10, `Pace setting had no effect: fast=${gFast.possCount} vs slow=${gSlow.possCount}`);

    const gLive = createLiveGameState({ rosterA: bulls96, rosterB: gsw17, byId, seed: 5522 });
    simQuarter(gLive);
    const staBefore = gLive.playersA[0].stamina;
    const toOk = callCoachTimeout(gLive, 'A');
    assert(toOk && gLive.timeoutsA === 6 && gLive.playersA[0].stamina >= staBefore, 'Timeout failed to decrement or boost stamina');
    applyCoachPlanUpdate(gLive, 'A', { defense: 'blitz', focusTargetId: 'curryst01' });
    assert(gLive.coachA.defense === 'blitz' && gLive.coachA.focusTargetId === 'curryst01', 'Live coach tactic update failed');
    const benchG = gLive.playersA.find((p) => p.onCourtSlot < 0);
    const subOk = makeManualSubstitution(gLive, 'A', 0, benchG.id);
    assert(subOk && benchG.onCourtSlot === 0, 'Manual live substitution failed');

    // Adaptive AI Coach switches to Blitz if user's star explodes for 36+ pts
    g1.playersA[1].stats.pts = 38;
    const adapt = adaptAiCoachBetweenGames(g1, g1.coachB);
    assert(adapt.nextPlan.defense === 'blitz' && adapt.nextPlan.focusTargetId === g1.playersA[1].id && adapt.notesEn.length >= 1,
      `AI Coach failed to adapt to 38-pt explosion: ${JSON.stringify(adapt)}`);

    // 3. 8-Man Spin-Draft Engine & 8-Man Challenge Codec
    const init8 = createInitialDraftState();
    assert(init8.rosterSize === 8 && init8.rosterA.length === 8 && init8.rerollsA === 2, 'Default Spin-Draft should be 8-Man with 2 rerolls');
    assert(createTierSchedule(123, 8).length === 8, '8-Man tier schedule length mismatch');
    const benchEv = evaluateBenchDepth(bulls96.slice(5, 8), byId);
    assert(benchEv.count === 3 && benchEv.benchScore > 35, `Bench depth eval invalid: ${JSON.stringify(benchEv)}`);
    const ai8Roster = [...bulls96.slice(0, 5), null, null, null];
    const miaPool8 = buildFranchiseCandidatePool('MIA', frs, db.players, new Set(ai8Roster.filter(Boolean).map((x) => x.id)));
    const aiBenchMove = pickSmartAiDraftMove(ai8Roster, miaPool8, byId, { fitWeight: 0.28, ruleset: 'neutral' });
    assert(aiBenchMove && aiBenchMove.slotIdx === 5, `AI failed to draft 6TH bench slot: ${aiBenchMove?.slotIdx}`);
    const chal8 = encodeChallengePayload({ nameA: 'CoachZ', spinRule: 'franchise', fitWeight: 0.28, ruleset: 'neutral', seed: 888, rosterA: bulls96 });
    const dec8 = decodeChallengePayload(chal8);
    assert(dec8 && dec8.rosterSize === 8 && dec8.rosterA.length === 8, '8-Man challenge codec roundtrip failed');

    // 4. Live Broadcast & Head Coach DOM Lifecycle inside Spin-Draft Arena
    const bHost = document.createElement('div');
    document.body.appendChild(bHost);
    const bDraft = createInitialDraftState(8);
    bDraft.rosterA = bulls96.map((x) => ({ ...x, tm: 'CHI' }));
    bDraft.rosterB = gsw17.map((x) => ({ ...x, tm: 'GSW' }));
    const bState = { data: { db, players: db.players, ranked, byId }, view: 'gm', gmTab: 'draft', draft: bDraft };
    const bCb = { rerender: () => renderDraftArena(bHost, bState, bCb), showToast: () => {} };
    renderDraftArena(bHost, bState, bCb);
    assert(Boolean(bHost.querySelector('#pbp-locker-room')) && Boolean(bHost.querySelector('#btn-pbp-tipoff')), 'Head Coach Locker Room did not mount for complete 8-man draft');

    // Tip-off Game 1 -> live broadcast mounts -> call timeout -> finish game -> advance to Game 2 Locker Room!
    bHost.querySelector('#btn-pbp-tipoff').click();
    assert(Boolean(bHost.querySelector('#pbp-live-arena')) && Boolean(bHost.querySelector('#pbp-feed-scroll')), 'Live Broadcast Arena did not launch on Tip-Off');
    bHost.querySelector('#btn-pbp-timeout').click();
    assert(Boolean(bHost.querySelector('#pbp-huddle-drawer')) && bDraft.coachSeries.activeGame.timeoutsA === 6, 'Live Timeout Huddle failed');
    bHost.querySelector('#btn-pbp-finish').click();
    assert(bDraft.coachSeries.games.length === 1 && Boolean(bHost.querySelector('#pbp-boxscore-panel')), 'Finish Game 1 did not record game or render Box Score');
    bHost.querySelector('#btn-pbp-next-locker').click();
    assert(Boolean(bHost.querySelector('#pbp-locker-room')) && bHost.textContent.includes('Game 2'), 'Next Locker Room failed to advance to Game 2');
    stopDraftTimers();
    bHost.remove();
  });

  await runTest('v4.1 Re-Audit Fixes: Franchise Prime, 3PT Balance, Manual Sub Lock, Hot-Seat AI Isolation, 2nd Chance & 126 Modern/Historical Team Logos', async () => {
    recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);

    // 1. Franchise-Scoped Prime ('team_prime:WAS') closes the Career Prime mercenary exploit!
    const mjWasPrime = resolvePlayerInstance({ id: 'jordami01', ver: 'team_prime:WAS', tm: 'WAS' }, byId, { officialBaseline: true });
    const mjChiPrime = resolvePlayerInstance({ id: 'jordami01', ver: 'team_prime:CHI', tm: 'CHI' }, byId, { officialBaseline: true });
    assert(mjWasPrime && mjWasPrime.pkScore < 62, `WAS Franchise Prime MJ leaked Bulls peak! Got PK ${mjWasPrime?.pkScore}`);
    assert(mjChiPrime && mjChiPrime.pkScore > 92, `CHI Franchise Prime MJ should stay elite (>92), got ${mjChiPrime?.pkScore}`);

    // 2. Franchise Candidate Pool sorts by actual franchise peak -> Kawhi/Vince/Lowry beat '02 TOR Hakeem + TWILIGHT tag!
    const torPool = buildFranchiseCandidatePool('TOR', db.meta.franchises, db.players);
    const kawhiIdx = torPool.findIndex((c) => c.player.id === 'leonaka01');
    const carterIdx = torPool.findIndex((c) => c.player.id === 'cartevi01');
    const hakeemTor = torPool.find((c) => c.player.id === 'olajuha01');
    const hakeemIdx = torPool.findIndex((c) => c.player.id === 'olajuha01');
    assert(kawhiIdx >= 0 && kawhiIdx < 6, `Kawhi should rank top 6 in TOR pool, got idx ${kawhiIdx}`);
    assert(carterIdx >= 0 && carterIdx < 6, `Vince Carter should rank top 6 in TOR pool, got idx ${carterIdx}`);
    if (hakeemTor) {
      assert(hakeemIdx > kawhiIdx && hakeemIdx > carterIdx, `'02 TOR Hakeem (${hakeemIdx}) should rank below Kawhi (${kawhiIdx}) & Carter (${carterIdx})`);
      assert(hakeemTor.isTwilightStint === true, `'02 TOR Hakeem should carry isTwilightStint flag (PK ${hakeemTor.bestFranchisePk})`);
    }

    // 3. 8-Man Bench Depth meaningfully enters Verdict Power & Win Odds!
    const bullsPreset = SIM_PRESETS.find((p) => p.id === 'bulls96_vs_warriors17');
    const evA5 = evaluateLineupFit5v5(bullsPreset.teamA.slice(0, 5), byId, 'neutral');
    const evB5 = evaluateLineupFit5v5(bullsPreset.teamB.slice(0, 5), byId, 'neutral');
    const strongBench = evaluateBenchDepth([{ id: 'ginobma01', ver: 2008 }, { id: 'iguodan01', ver: 2015 }, { id: 'waltobi01', ver: 1986 }], byId);
    const weakBench = evaluateBenchDepth([{ id: 'wennibi01', ver: 1996 }, { id: 'pachuza01', ver: 2017 }, { id: 'kerrst01', ver: 1996 }], byId);
    const mWithBench = evaluateDraftMatchup(evA5, evB5, { fitWeight: 0.28, ruleset: 'neutral', benchEvA: strongBench, benchEvB: weakBench });
    const mNoBench = evaluateDraftMatchup(evA5, evB5, { fitWeight: 0.28, ruleset: 'neutral' });
    assert(mWithBench.hasBench === true && mWithBench.benchContribA > mWithBench.benchContribB, 'Strong bench should produce higher benchContrib');
    assert(mWithBench.totalPowerA - mWithBench.totalPowerB > mNoBench.totalPowerA - mNoBench.totalPowerB + 2.5, 'Bench depth should shift totalPower delta meaningfully');

    // 4. 20-game Realism Audit ('96 Bulls vs '17 Warriors): Zaza 0 3PA, Warriors 3P% >= 30%, 2nd Chance > 0, rare foul-outs!
    let gsw3m = 0, gsw3a = 0, zaza3a = 0, tot2nd = 0, totFoulOuts = 0, totPf = 0;
    for (let s = 0; s < 12; s++) {
      const gm = createLiveGameState({
        rosterA: bullsPreset.teamA,
        rosterB: bullsPreset.teamB,
        labelA: '96 Bulls',
        labelB: '17 Warriors',
        byId,
        ruleset: 'neutral',
        seed: 41000 + s * 97,
        gameNumber: s + 1,
      });
      simRestOfGame(gm);
      for (const p of gm.playersB) {
        gsw3m += p.stats.tpm;
        gsw3a += p.stats.tpa;
        if (p.id === 'pachuza01') zaza3a += p.stats.tpa;
        if (p.fouledOut) totFoulOuts += 1;
        totPf += p.stats.pf;
      }
      for (const p of gm.playersA) {
        if (p.fouledOut) totFoulOuts += 1;
        totPf += p.stats.pf;
      }
      tot2nd += gm.teamStatsA.secondChancePts + gm.teamStatsB.secondChancePts;
    }
    const gsw3Pct = gsw3a > 0 ? gsw3m / gsw3a : 0;
    assert(zaza3a === 0, `Zaza Pachulia should take 0 3PA across 12 games, got ${zaza3a}`);
    assert(gsw3Pct >= 0.30 && gsw3Pct <= 0.48, `'17 Warriors 3P% should be realistic [30%-48%], got ${(gsw3Pct * 100).toFixed(1)}% (${gsw3m}/${gsw3a})`);
    assert(tot2nd >= 60, `2nd Chance Points should accumulate meaningfully across 12 games, got ${tot2nd}`);
    assert(totFoulOuts <= 8, `Foul-outs across 12 games should be rare (<=8), got ${totFoulOuts} (avg team PF ${(totPf / 24).toFixed(1)})`);

    // 5. Manual Sub Persistence (locked >= 12 possessions!) + Auto-Subs OFF toggle!
    const subG = createLiveGameState({
      rosterA: bullsPreset.teamA,
      rosterB: bullsPreset.teamB,
      byId,
      ruleset: 'neutral',
      seed: 99123,
    });
    const kukoc = subG.playersA.find((p) => p.id === 'kukocto01');
    assert(kukoc && kukoc.onCourtSlot === -1, 'Kukoc should start on bench');
    assert(makeManualSubstitution(subG, 'A', 2, 'kukocto01') === true, 'Manual sub failed');
    for (let k = 0; k < 10; k++) stepNextPossession(subG);
    assert(kukoc.onCourtSlot === 2 || kukoc.fouledOut || kukoc.stamina < 32, 'Manual sub Kukoc was prematurely yanked by Auto-Sub!');

    // 6. Hot-Seat (aiSide: null) NEVER overwrites Human Player B's tactics between games!
    const hsSeries = createCoachSeriesState({
      coachA: { offense: 'pace_space', defense: 'man' },
      coachB: { offense: 'paint_post', defense: 'press', focusTargetId: 'jordami01' },
      aiSide: null,
    });
    const hsG1 = createLiveGameState({
      rosterA: bullsPreset.teamA,
      rosterB: bullsPreset.teamB,
      byId,
      coachA: hsSeries.coachA,
      coachB: hsSeries.coachB,
      aiSide: null,
      seed: 77711,
      gameNumber: 1,
    });
    simRestOfGame(hsG1);
    recordCompletedSeriesGame(hsSeries, hsG1);
    assert(hsSeries.coachB.defense === 'press' && hsSeries.coachB.offense === 'paint_post', 'Hot-Seat mode overwrote Human Player B tactics!');
    assert(hsSeries.aiAdaptNotesEn.length === 0, 'Hot-Seat should not emit AI Coach adaptation notes');

    // 7. Modern & Historical NBA/ABA Team Logo Registry & Era Resolution (OKC/SEA, MEM/VAN, BKN/NJN/NYA, WAS/WSB, CHA/CHH)
    assert(Object.keys(TEAM_LOGO_FILES).length >= 120, 'Expected >= 120 logo entries in TEAM_LOGO_FILES');
    const sea96 = resolveEraIdentity('OKC', 1996);
    assert(sea96.code === 'SEA' && sea96.logoKey === 'SEA' && sea96.en.includes('SuperSonics'), `1996 OKC should resolve to SEA SuperSonics, got ${JSON.stringify(sea96)}`);
    const okc14 = resolveEraIdentity('OKC', 2014);
    assert(okc14.code === 'OKC' && okc14.logoKey === 'OKC', `2014 OKC should resolve to OKC Thunder, got ${JSON.stringify(okc14)}`);
    assert(resolveEraIdentity('MEM', 1999).code === 'VAN', '1999 MEM should resolve to VAN Grizzlies');
    assert(resolveEraIdentity('BKN', 2003).code === 'NJN', '2003 BKN should resolve to NJN Nets');
    assert(resolveEraIdentity('BKN', 1975).code === 'NYA', '1975 BKN should resolve to NYA ABA Nets');
    assert(resolveEraIdentity('WAS', 1988).code === 'WSB', '1988 WAS should resolve to WSB Bullets');
    assert(resolveEraIdentity('CHA', 2010).logoKey === 'CHA_BOBCATS', '2010 CHA should resolve to CHA_BOBCATS');
    const okcLineage = getFranchiseLineageLogos('OKC');
    assert(okcLineage.some((x) => x.key === 'OKC') && okcLineage.some((x) => x.key === 'SEA'), 'OKC franchise lineage must include BOTH OKC Thunder and SEA SuperSonics!');
    const linHtml = renderFranchiseLineageLogosHtml('OKC', { size: 'md', showLabels: true });
    assert(linHtml.includes('OKC.svg') && linHtml.includes('SEA.png'), 'OKC lineage HTML must render both OKC.svg and SEA.png');
    assert(resolveTeamLogoUrl('OKC', 1996).endsWith('/SEA.png'), 'resolveTeamLogoUrl(OKC, 1996) should return SEA.png');
    assert(renderTeamLogoHtml('LAL', { year: 1954, size: 'sm' }).includes('MNL.png'), '1954 LAL should render MNL.png');
  });

  await runTest('v5.0 AAA Game-Feel: Audio Mute/SFX, Holo Rarity Tiers, Walkout Reveal, Half-Court Draft Board & Live 2D SimCast Court', async () => {
    const { ranked } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);

    // 1. Procedural Audio mute persistence & safe event SFX invocation
    setSfxMuted(true);
    assert(isSfxMuted() === true, 'setSfxMuted(true) failed');
    assert(playSfx('dunk') === false, 'Muted playSfx should short-circuit cleanly');
    assert(toggleSfxMuted() === false, 'toggleSfxMuted should unmute');
    assert(isSfxMuted() === false, 'isSfxMuted should be false after toggle');
    setSfxMuted(true); // keep headless browser silent during test run

    // 2. Rarity Tier boundaries (Dark Matter 86+, Galaxy Opal 76+, Gold 64+, Sapphire 52+, Emerald <52)
    assert(getPlayerCardTier(92).id === 'goat', 'Expected 92 -> goat');
    assert(getPlayerCardTier(80).id === 'legend', 'Expected 80 -> legend');
    assert(getPlayerCardTier(70).id === 'allstar', 'Expected 70 -> allstar');
    assert(getPlayerCardTier(58).id === 'starter', 'Expected 58 -> starter');
    assert(getPlayerCardTier(41).id === 'role', 'Expected 41 -> role');

    // 3. Spin-Draft Half-Court Hardwood Formation, Chemistry Badges & Holographic Trading Card Candidate Grid
    const dHost = document.createElement('div');
    document.body.appendChild(dHost);
    const ds = createInitialDraftState(8);
    ds.currentSpin = { tm: 'CHI', year: null, side: 'A', tier: 1 };
    ds.rosterA[0] = { id: 'harpero01', ver: 1996, tm: 'CHI' };
    ds.rosterA[1] = { id: 'jordami01', ver: 1996, tm: 'CHI' };
    ds.rosterA[2] = { id: 'pippesc01', ver: 1996, tm: 'CHI' };
    const dSt = { data: { db, players: db.players, ranked, byId }, activeView: 'arena', arenaTab: 'draft', draft: ds };
    const dCb = { rerender: () => renderDraftArena(dHost, dSt, dCb), showToast: () => {} };
    renderDraftArena(dHost, dSt, dCb);
    assert(dHost.querySelectorAll('.draft-court-stage').length === 2, 'Expected 2 Half-Court Hardwood stages');
    assert(dHost.querySelectorAll('.draft-bench-dugout').length === 2, 'Expected 2 Sideline Bench Dugouts');
    assert(dHost.querySelectorAll('.court-chem-badge').length >= 1, 'Expected real-life teammate chemistry badge on 96 CHI floor');
    assert(dHost.querySelectorAll('.draft-cand-grid .draft-tc-card.holo-card').length >= 8, 'Expected holographic trading card candidate grid');
    assert(dHost.querySelectorAll('svg').length === 0, 'Half-Court Draft Board must remain 100% SVG-free (XSS gate)');

    // 4. Draft Walkout Reveal DOM lifecycle & clean dismissal
    const mj = byId.get('jordami01');
    const mjInst = resolvePlayerInstance({ id: 'jordami01', ver: 1996, tm: 'CHI' }, byId, { officialBaseline: true });
    triggerDraftWalkout({ player: mj, inst: mjInst, slotName: 'SG', tm: 'CHI', year: 1996, side: 'A' });
    dismissDraftWalkout();
    stopDraftTimers();
    dHost.remove();

    // 5. Live 2D SimCast Court: 10 gliding tokens + enriched zone/playType metadata + smooth in-place DOM updates!
    const rA = [
      { id: 'curryst01', ver: 2016, tm: 'GSW' }, { id: 'thompkl01', ver: 2016, tm: 'GSW' },
      { id: 'duranke01', ver: 2017, tm: 'GSW' }, { id: 'greendr01', ver: 2016, tm: 'GSW' },
      { id: 'jokicni01', ver: 2023, tm: 'DEN' }, { id: 'iguodan01', ver: 2016, tm: 'GSW' },
      { id: 'ginobma01', ver: 2008, tm: 'SAS' }, { id: 'rodmade01', ver: 1996, tm: 'CHI' },
    ];
    const rB = [
      { id: 'paulch01', ver: 2008, tm: 'NOP' }, { id: 'jordami01', ver: 1996, tm: 'CHI' },
      { id: 'pippesc01', ver: 1996, tm: 'CHI' }, { id: 'duncati01', ver: 2003, tm: 'SAS' },
      { id: 'olajuha01', ver: 1994, tm: 'HOU' }, { id: 'kerrst01', ver: 1996, tm: 'CHI' },
      { id: 'horryro01', ver: 2002, tm: 'LAL' }, { id: 'mutomdi01', ver: 2001, tm: 'PHI' },
    ];
    const g = createLiveGameState({ rosterA: rA, rosterB: rB, labelA: 'Blue', labelB: 'Red', byId, seed: 20270555, gameNumber: 1 });
    const scHost = document.createElement('div');
    scHost.innerHTML = renderSimCastCourtHtml(g);
    document.body.appendChild(scHost);
    assert(scHost.querySelectorAll('.simcast-court-svg .sc-token').length === 10, 'SimCast court must render exactly 10 on-court player tokens');
    const firstTokenRef = scHost.querySelector('.sc-token');
    let sawZoneMeta = false;
    for (let i = 0; i < 18; i++) {
      const ev = stepNextPossession(g);
      if (ev && ev.zone && ev.playType) sawZoneMeta = true;
      updateSimCastCourt(scHost, g);
      playBroadcastEventSfx(ev, g);
    }
    assert(sawZoneMeta, 'pbpEngine shot events missing v5.0 zone/playType metadata');
    assert(scHost.querySelectorAll('.simcast-court-svg .sc-token').length === 10, 'SimCast court token count drifted after 18 live possessions');
    assert(Boolean(scHost.querySelector('#sc-fx-layer .sc-ball')), 'SimCast court missing animated basketball element');
    assert(Boolean(firstTokenRef), 'Missing initial token ref');
    scHost.remove();
  });

  await runTest('v6.0 Interactive 3D Arena: Blender GLB Loader, Live Play Cards, Green Release Shot Meter, Pack-Rip & Drag-Drop', async () => {
    const { ranked } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
    setSfxMuted(true);

    // 1. Self-hosted Three.js GLTFLoader parses all 3 real Blender 5.2 .glb models cleanly!
    const loader = new GLTFLoader();
    for (const modelPath of ['/app/assets/models/pro_basketball.glb', '/app/assets/models/nba_hoop.glb', '/app/assets/models/larry_trophy.glb']) {
      const gltf = await new Promise((resolve, reject) => loader.load(modelPath, resolve, undefined, reject));
      let meshCount = 0;
      gltf.scene.traverse((o) => { if (o.isMesh) meshCount++; });
      assert(meshCount >= 1, `Blender GLB ${modelPath} loaded with 0 meshes`);
    }

    // 2. Interactive Live Play-Calling Cards + Green Release Shot Timing override inside pbpEngine!
    const rA = [
      { id: 'curryst01', ver: 2016, tm: 'GSW' }, { id: 'thompkl01', ver: 2016, tm: 'GSW' },
      { id: 'duranke01', ver: 2017, tm: 'GSW' }, { id: 'greendr01', ver: 2016, tm: 'GSW' },
      { id: 'jokicni01', ver: 2023, tm: 'DEN' }, { id: 'iguodan01', ver: 2016, tm: 'GSW' },
      { id: 'ginobma01', ver: 2008, tm: 'SAS' }, { id: 'rodmade01', ver: 1996, tm: 'CHI' },
    ];
    const rB = [
      { id: 'paulch01', ver: 2008, tm: 'NOP' }, { id: 'jordami01', ver: 1996, tm: 'CHI' },
      { id: 'pippesc01', ver: 1996, tm: 'CHI' }, { id: 'duncati01', ver: 2003, tm: 'SAS' },
      { id: 'olajuha01', ver: 1994, tm: 'HOU' }, { id: 'kerrst01', ver: 1996, tm: 'CHI' },
      { id: 'horryro01', ver: 2002, tm: 'LAL' }, { id: 'mutomdi01', ver: 2001, tm: 'PHI' },
    ];
    const g = createLiveGameState({ rosterA: rA, rosterB: rB, labelA: 'Blue', labelB: 'Red', byId, seed: 20270601, gameNumber: 1 });
    g.possession = 'A';
    assert(LIVE_PLAY_CARDS.length === 4, 'Expected 4 Live Play Cards');
    queueLivePlayCall(g, 'A', 'three_flare');
    assert(g.queuedPlayA === 'three_flare', 'Play call not queued');
    const prev = previewNextShooter(g);
    assert(prev && prev.zone === 'three' && prev.greenWidth >= 0.11, `Unexpected previewNextShooter: ${JSON.stringify(prev)}`);

    // Execute Green Release shot timing across 20 trials -> >= 75% makes!
    let greenMakes = 0;
    for (let t = 0; t < 20; t++) {
      const gt = createLiveGameState({ rosterA: rA, rosterB: rB, labelA: 'Blue', labelB: 'Red', byId, seed: 20270601 + t * 37, gameNumber: 1 });
      gt.possession = 'A';
      queueLivePlayCall(gt, 'A', 'three_flare');
      const ev = stepNextPossession(gt, { shotTiming: 'green', shooterId: 'curryst01', zone: 'three' });
      assert(gt.queuedPlayA === null, 'Queued play call was not consumed after possession');
      if (ev && (ev.type === 'made_3' || ev.type === 'and1' || ev.deltaA > 0)) greenMakes++;
    }
    assert(greenMakes >= 14, `Expected >=14/20 Green Release Curry 3s, got ${greenMakes}/20`);

    // 3. 3D Arena Shell, Play Deck & Interactive Shot Meter Overlay mount/unmount cleanly
    const aHost = document.createElement('div');
    aHost.innerHTML = renderArena3DShellHtml(g, { camMode: '2k' }) + renderPlayCallDeckHtml(g, 'A', { arcadeClutch: true, isLivePlayable: true });
    document.body.appendChild(aHost);
    assert(Boolean(aHost.querySelector('#arena3d-canvas')), 'Missing #arena3d-canvas');
    assert(aHost.querySelectorAll('.arena3d-cam-btn[data-cam]').length === 3, 'Expected 3 camera angle buttons');
    assert(aHost.querySelectorAll('.play-card[data-playcall]').length === 4, 'Expected 4 live play-calling cards');
    assert(Boolean(aHost.querySelector('#btn-arcade-take-shot')), 'Missing #btn-arcade-take-shot CTA');

    const meterHost = aHost.querySelector('#arena3d-meter-mount');
    launchShotMeterOverlay({ hostEl: meterHost, shooter: prev.shooter, zone: 'three', greenWidth: 0.2, onResolve: () => {} });
    assert(Boolean(meterHost.querySelector('.shotmeter-overlay')), 'Shot meter overlay failed to mount');
    cancelActiveShotMeter();
    aHost.remove();

    // 4. v6.1 Inline Looping Mystery Pack Stage (Sealed -> Leapt-Out Franchise Card) + Drag-Drop Attributes
    const dHost = document.createElement('div');
    document.body.appendChild(dHost);
    const ds = createInitialDraftState(8);
    const dSt = { data: { db, players: db.players, ranked, byId }, activeView: 'arena', arenaTab: 'draft', draft: ds };
    const dCb = { rerender: () => renderDraftArena(dHost, dSt, dCb), showToast: () => {} };
    renderDraftArena(dHost, dSt, dCb);
    assert(Boolean(dHost.querySelector('.pack-pull-arena.is-sealed #pack-hero-pouch')), 'Expected sealed Mystery Pack Hero Pouch');
    assert(dHost.querySelectorAll('.pack-loop-track .pack-loop-chip').length === 60, 'Expected seamless 2x30 looping franchise carousel');

    ds.currentSpin = { tm: 'LAL', year: null, side: 'A', tier: 1 };
    renderDraftArena(dHost, dSt, dCb);
    assert(Boolean(dHost.querySelector('.pack-pull-arena.is-opened #pack-leapt-card')), 'Expected Franchise Card displayed after opening pack');
    assert(dHost.querySelectorAll('.draft-tc-card[data-drag-pid]').length >= 8, 'Missing draggable candidate cards');
    assert(dHost.querySelectorAll('.court-slot-card[data-drop-side="A"]').length === 8, 'Expected 8 drop-ready slots on Team A');
    stopDraftTimers();
    dHost.remove();
  });

  // Test 23: v8.0 Full-Screen Naked-Eye 3D Pack Engine, Blender Jumbotron/White Pack Nodes & HDR Broadcast Pipeline
  await runTest('v8.0 Full-Screen Naked-Eye 3D Pack API, Blender White Pack/Jumbotron Nodes & HDR Broadcast Pipeline', async () => {
    const loader = new GLTFLoader();

    // 1. Parse Blender 5.2 arena_jumbotron.glb & verify multi-mesh geometry
    const jumboGltf = await new Promise((resolve, reject) => loader.load('/app/assets/models/arena_jumbotron.glb', resolve, undefined, reject));
    let jumboMeshes = 0;
    jumboGltf.scene.traverse((o) => { if (o.isMesh) jumboMeshes++; });
    assert(jumboMeshes >= 6, `Expected >= 6 meshes in arena_jumbotron.glb, got ${jumboMeshes}`);

    // 2. Parse Blender 5.2 White-NBA mystery_pack_3d.glb & verify separate tearable PackTopCap + PackBody nodes!
    const packGltf = await new Promise((resolve, reject) => loader.load('/app/assets/models/mystery_pack_3d.glb', resolve, undefined, reject));
    let hasCap = false;
    let hasBody = false;
    packGltf.scene.traverse((o) => {
      if (o.name === 'PackTopCap') hasCap = true;
      if (o.name === 'PackBody') hasBody = true;
    });
    assert(hasCap && hasBody, `mystery_pack_3d.glb missing tearable nodes (PackTopCap=${hasCap}, PackBody=${hasBody})`);

    // 3. Dynamic ES-module import check for Three.js HDR Bloom pipeline & v8.0 Full-Screen Naked-Eye 3D Pack API!
    const { EffectComposer } = await import('/app/vendor/three/post/EffectComposer.js');
    const { UnrealBloomPass } = await import('/app/vendor/three/post/UnrealBloomPass.js');
    const { OutputPass } = await import('/app/vendor/three/post/OutputPass.js');
    const pvMod = await import('/app/packVault3d.js');
    assert(typeof EffectComposer === 'function' && typeof UnrealBloomPass === 'function' && typeof OutputPass === 'function', 'HDR Bloom modules failed to export constructors');
    assert(typeof pvMod.launchFullscreenPack3D === 'function' && typeof pvMod.dismissFullscreenPack3D === 'function', 'packVault3d.js v8.0 full-screen exports missing');

    // 4. Verify v8.0 clean inline pack trigger & clean launch/dismiss lifecycle of Full-Screen 3D Pack Overlay!
    const { ranked } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
    const dHost = document.createElement('div');
    document.body.appendChild(dHost);
    const ds = createInitialDraftState(8);
    const dSt = { data: { db, players: db.players, ranked, byId }, activeView: 'arena', arenaTab: 'draft', draft: ds };
    const dCb = { rerender: () => renderDraftArena(dHost, dSt, dCb), showToast: () => {} };
    renderDraftArena(dHost, dSt, dCb);
    assert(Boolean(dHost.querySelector('.pack-mini-badge')), 'Missing clean white-NBA inline pack mini trigger');
    pvMod.launchFullscreenPack3D({ tm: 'LAL', teamCode: 'LAL', teamName: 'Los Angeles Lakers', teamColor: '#552583', onComplete: () => {} });
    assert(Boolean(document.querySelector('#pack3d-fullscreen-overlay #pack3d-fs-canvas')), 'Full-screen Naked-Eye 3D pack overlay failed to mount');
    pvMod.dismissFullscreenPack3D();
    stopDraftTimers();
    dHost.remove();
  });

  // Test 24: v9.0 Continuous Real-Time 5v5 Full-Game Basketball Engine (Zero Teleport + 2x 24m Pacing + Bit-Exact Full-Game Parity!)
  await runTest('v9.0 Continuous Real-Time 5v5 Full-Game Basketball Sim (Zero Teleport, 2x 24m Clock, Shot Clock & Full-Game Parity)', async () => {
    const { createLiveMatchSim, LIVE_SPEED_PRESETS } = await import('/app/liveMatchSim.js');
    assert(LIVE_SPEED_PRESETS.length === 4 && LIVE_SPEED_PRESETS.some((s) => s.mult === 2), 'Missing 4 continuous speed presets including 2x');

    const bulls96 = SIM_PRESETS.find((p) => p.id === 'bulls96_vs_warriors17').teamA;
    const gsw17 = SIM_PRESETS.find((p) => p.id === 'bulls96_vs_warriors17').teamB;

    // 1. Reference instant game vs Continuous 60Hz real-time physics game (identical seed -> BIT-EXACT parity!)
    const gRef = createLiveGameState({
      rosterA: bulls96, rosterB: gsw17, labelA: '1996 Bulls', labelB: '2017 Warriors',
      byId, ruleset: 'neutral', fitWeight: 0.28, seed: 909090, gameNumber: 1,
    });
    simRestOfGame(gRef);

    const gLive = createLiveGameState({
      rosterA: bulls96, rosterB: gsw17, labelA: '1996 Bulls', labelB: '2017 Warriors',
      byId, ruleset: 'neutral', fitWeight: 0.28, seed: 909090, gameNumber: 1,
    });

    let committedCount = 0;
    const ctrl = createLiveMatchSim(gLive, {
      speedMult: 2,
      onCommitPossession: () => { committedCount++; },
    });
    ctrl.setPlaying(true);

    // 2. Step 45 real seconds at 60 FPS (2,700 frames = 90 game seconds @ 2x) -> verify ZERO single-frame player teleportation!
    let maxFrameStepM = 0;
    let sawShotClockCountDown = false;
    let sawPossChange = false;
    const prevPos = new Map();
    for (const [id, act] of ctrl.sim.actors.entries()) prevPos.set(id, { x: act.x, z: act.z });

    const startClockSec = ctrl.sim.displayClockSec;
    const initOff = ctrl.sim.liveOffSide;
    for (let f = 0; f < 2700; f++) {
      ctrl.tick(1 / 60);
      if (ctrl.sim.displayShotClock < 20 && ctrl.sim.displayShotClock > 0) sawShotClockCountDown = true;
      if (ctrl.sim.liveOffSide !== initOff) sawPossChange = true;
      for (const [id, act] of ctrl.sim.actors.entries()) {
        const prev = prevPos.get(id);
        if (prev) {
          const stepM = Math.hypot(act.x - prev.x, act.z - prev.z);
          if (stepM > maxFrameStepM) maxFrameStepM = stepM;
        }
        prevPos.set(id, { x: act.x, z: act.z });
      }
      // Clear prevPos for subbed-out players so incoming bench subs start smoothly from bench
      for (const id of Array.from(prevPos.keys())) {
        if (!ctrl.sim.actors.has(id)) prevPos.delete(id);
      }
    }
    const clockElapsed = startClockSec - ctrl.sim.displayClockSec;
    assert(maxFrameStepM < 0.55, `TELEPORT DETECTED at 60Hz 2x! Max single-frame player displacement was ${maxFrameStepM.toFixed(3)}m`);
    assert(clockElapsed >= 85 && clockElapsed <= 95, `2x Pacing drift: 45 real sec advanced ${clockElapsed.toFixed(1)} game sec (expected ~90s)`);
    assert(sawShotClockCountDown, '24-second shot clock failed to count down smoothly');
    assert(sawPossChange && committedCount >= 4, `Expected continuous possession transitions & commits (committed=${committedCount})`);

    // 3. Fast-forward the rest of the entire 48-minute game continuously at 8x speed and prove BIT-FOR-BIT parity with simRestOfGame!
    ctrl.setSpeed(8);
    let safety = 0;
    while (!gLive.finished && safety < 40000) {
      ctrl.tick(0.05);
      safety++;
    }
    assert(gLive.finished, `Continuous full-game sim did not reach final buzzer (Q${gLive.quarter} ${gLive.clockSec}s)`);
    assert(
      gLive.scoreA === gRef.scoreA && gLive.scoreB === gRef.scoreB && gLive.winner === gRef.winner && gLive.possCount === gRef.possCount,
      `Continuous vs Instant full-game parity mismatch! Live=${gLive.scoreA}-${gLive.scoreB} (${gLive.possCount}p) vs Ref=${gRef.scoreA}-${gRef.scoreB} (${gRef.possCount}p)`
    );
    ctrl.dispose();

    // 4. Live Broadcast DOM verification: default 2x speed active, live Game Clock & 24s Shot Clock mounted cleanly
    const { ranked } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
    const bHost = document.createElement('div');
    document.body.appendChild(bHost);
    const bDraft = createInitialDraftState(8);
    bDraft.rosterA = bulls96.map((x) => ({ ...x, tm: 'CHI' }));
    bDraft.rosterB = gsw17.map((x) => ({ ...x, tm: 'GSW' }));
    const bState = { data: { db, players: db.players, ranked, byId }, view: 'arena', arenaTab: 'draft', draft: bDraft };
    const bCb = { rerender: () => renderDraftArena(bHost, bState, bCb), showToast: () => {} };
    renderDraftArena(bHost, bState, bCb);
    bHost.querySelector('#btn-pbp-tipoff').click();
    assert(Boolean(bHost.querySelector('#pbp-live-clock')) && Boolean(bHost.querySelector('#pbp-live-shotclock')), 'Missing live Game Clock or 24s Shot Clock DOM nodes');
    assert(bHost.querySelectorAll('[data-pbp-speed]').length === 4, 'Expected 4 real-time speed buttons (1x/2x/4x/8x)');
    assert(bHost.querySelector('[data-pbp-speed="2"]').classList.contains('active'), '2x (24m) should be the default active speed');
    // Switch speed in-place without rebuilding DOM
    const canvasBefore = bHost.querySelector('#arena3d-canvas');
    bHost.querySelector('[data-pbp-speed="4"]').click();
    assert(bHost.querySelector('#arena3d-canvas') === canvasBefore, 'Speed switch unnecessarily rebuilt 3D canvas!');
    assert(bDraft.coachSeries.speedMult === 4, 'Speed switch failed to update speedMult to 4');
    stopDraftTimers();
    bDraft.coachSeries._liveCtrl?.dispose?.();
    bHost.remove();
  });

  window.__TEST_RESULTS__ = results;
})();
</script>
</body></html>
"""


class HarnessHandler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/__harness.html":
            data = TEST_HARNESS_HTML.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        super().do_GET()

    def log_message(self, fmt, *args):
        pass


async def run_cdp(http_port: int, cdp_port: int) -> list[dict]:
    async with aiohttp.ClientSession() as session:
        targets = None
        for _ in range(40):
            try:
                async with session.get(f"http://127.0.0.1:{cdp_port}/json/list", timeout=aiohttp.ClientTimeout(total=1)) as r:
                    targets = await r.json()
                    if any(t.get("type") == "page" for t in targets):
                        break
            except Exception:
                pass
            await asyncio.sleep(0.15)
        page = next(t for t in targets if t.get("type") == "page")
        ws_url = page["webSocketDebuggerUrl"]

        async with session.ws_connect(ws_url, max_msg_size=16 * 1024 * 1024) as ws:
            mid = 0

            async def send(method: str, params: dict | None = None):
                nonlocal mid
                mid += 1
                await ws.send_json({"id": mid, "method": method, "params": params or {}})
                while True:
                    msg = await ws.receive_json()
                    if msg.get("id") == mid:
                        return msg

            await send("Page.enable")
            await send("Runtime.enable")
            await send("Page.navigate", {"url": f"http://127.0.0.1:{http_port}/__harness.html"})

            for _ in range(120):
                res = await send("Runtime.evaluate", {
                    "expression": "window.__TEST_RESULTS__ ? JSON.stringify(window.__TEST_RESULTS__) : null",
                    "returnByValue": True,
                })
                val = res.get("result", {}).get("result", {}).get("value")
                if val:
                    return json.loads(val)
                await asyncio.sleep(0.2)
            raise TimeoutError("Timed out waiting for JS test results in Chromium")


def main() -> int:
    http_port = free_port()
    cdp_port = free_port()
    handler = functools.partial(HarnessHandler, directory=str(ROOT))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", http_port), handler)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()

    browser = find_browser()
    with tempfile.TemporaryDirectory() as prof:
        proc = subprocess.Popen(
            [
                browser,
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                f"--remote-debugging-port={cdp_port}",
                f"--user-data-dir={prof}",
                "about:blank",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        try:
            results = asyncio.run(run_cdp(http_port, cdp_port))
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
            httpd.shutdown()
            httpd.server_close()

    failed = 0
    for r in results:
        status = "PASS" if r["ok"] else "FAIL"
        print(f"  [{status}] {r['name']}")
        if not r["ok"]:
            failed += 1
            print(f"         {r.get('error')}")
    print(f"\nJS Parity Suite: {len(results) - failed}/{len(results)} passed.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
