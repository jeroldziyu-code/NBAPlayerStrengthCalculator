/**
 * Node.js 20+ Native Test Suite (`node --test tests/test_js_parity.mjs`)
 * Verifies Python <-> JS exact parity, What-If zero-edit parity, pre-1977 Playoff Elevation,
 * All-Decade positional lineups, exact 82-game scheduling, 2017 GSW KD starter, franchise lineage,
 * preset ID integrity, weight sanitization, and SVG XSS escaping.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TEAM_LOGO_FILES,
  getFranchiseLineageLogos,
  renderFranchiseLineageLogosHtml,
  resolveEraIdentity,
  resolveTeamLogoUrl,
} from '../app/teamLogos.js';
import {
  cloneWeights,
  computeDecadeTeams,
  computeFranchiseRankings,
  computePlayoffElevation,
  computeSeasonAbilityRaw,
  decodeWeightsFromHash,
  encodeWeightsToHash,
  evaluateCustomPlayer,
  hydratePrecomputedPool,
  recalculatePool,
  recalculatePoolDetached,
  resolveComparePairInScope,
  sanitizeWeights,
} from '../app/engine.js';
import {
  DYNASTY_SPECS_16,
  SIM_PRESETS,
  buildCrossEraLeague,
  buildHistoricalYearLeague,
  buildPairedDuoMatchup,
  classifySimulatedRing,
  evaluateSlotPositionFit,
  pickPrimarySlotIndex,
  resolvePlayerInstance,
  simulateRegularSeason,
} from '../app/sim5v5.js';
import {
  buildFranchiseCandidatePool,
  buildFranchiseTierBuckets,
  buildTeamYearTierBuckets,
  createSharedSnakeSchedule,
  createTierSchedule,
  evaluateBenchDepth,
  evaluateDraftMatchup,
  evaluateLineupFit5v5,
  findRealTeammatePairs,
  pickSmartAiDraftMove,
  shouldAiReroll,
} from '../app/fitEngine.js';
import {
  adaptAiCoachBetweenGames,
  applyCoachPlanUpdate,
  callCoachTimeout,
  createCoachSeriesState,
  createLiveGameState,
  makeManualSubstitution,
  recordCompletedSeriesGame,
  simQuarter,
  simRestOfGame,
} from '../app/pbpEngine.js';
import { computeMoversDiffs } from '../app/views_extra.js';
import { decodeRouteHash, encodeRouteHash } from '../app/router.js';
import {
  formatCourtShortName,
  renderCareerTrajectorySVG,
  renderDualTrajectorySVG,
  renderRadarSVG,
} from '../app/charts.js';
import { PLAYER_NAME_ZH, playerDisplayName, setLang } from '../app/i18n.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '..', 'app', 'data');
const manifest = JSON.parse(fs.readFileSync(path.join(dataDir, 'manifest.json'), 'utf-8'));
const lbChunk = JSON.parse(fs.readFileSync(path.join(dataDir, manifest.chunks.leaderboard), 'utf-8'));
const smChunk = JSON.parse(fs.readFileSync(path.join(dataDir, manifest.chunks.seasons_modern), 'utf-8'));
const scChunk = JSON.parse(fs.readFileSync(path.join(dataDir, manifest.chunks.seasons_classic), 'utf-8'));
const db = {
  meta: lbChunk.meta,
  defaults: lbChunk.defaults,
  benchmarks: lbChunk.benchmarks,
  players: lbChunk.players.map((p) => ({
    ...p,
    ...(smChunk[p.id] || scChunk[p.id] || {}),
  })),
};
const byId = new Map(db.players.map((p) => [p.id, p]));
const optsBase = {
  honorKeys: db.meta.honor_keys,
  honorAvail: db.meta.honor_avail,
  completedSeason: db.meta.completed_season || 2026,
};

test('Python <-> JS exact zero-mismatch rank parity (All-Time, Post-Merger, Completed-Only)', () => {
  const w = cloneWeights(db.defaults);
  const hasLivePo = Boolean(db.meta?.live?.has_live_playoffs);

  const resAll = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
  let mismatchAll = 0;
  for (const p of resAll.ranked) {
    if (p._rank !== p.r) mismatchAll++;
  }
  assert.equal(mismatchAll, 0, `Expected 0 All-Time rank mismatches, got ${mismatchAll}`);

  const resPm = recalculatePool(db.players, w, 'postmerger', true, hasLivePo, optsBase);
  let mismatchPm = 0;
  for (const p of resPm.ranked) {
    if (p._rank !== p.rpm) mismatchPm++;
  }
  assert.equal(mismatchPm, 0, `Expected 0 Post-Merger rank mismatches, got ${mismatchPm}`);

  const resComp = recalculatePool(db.players, w, 'alltime', false, hasLivePo, optsBase);
  let mismatchComp = 0;
  for (const p of resComp.ranked) {
    if (p._rank !== p.rc) mismatchComp++;
  }
  assert.equal(mismatchComp, 0, `Expected 0 Completed-Only rank mismatches, got ${mismatchComp}`);
});

test('What-If zero-edit parity (0.00 PSI & Honors drift across all eras)', () => {
  const w = cloneWeights(db.defaults);
  const hasLivePo = Boolean(db.meta?.live?.has_live_playoffs);
  const { ranked, benchmarks } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);

  for (const pid of ['ervinju01', 'russebi01', 'chambwi01', 'jordami01', 'jokicni01']) {
    const p = byId.get(pid);
    assert.ok(p, `Missing player ${pid}`);
    const out = evaluateCustomPlayer(
      p.s.map((r) => r.slice()),
      { ...p.h },
      w,
      benchmarks,
      ranked,
      p.act === 1,
      true,
      hasLivePo,
      {
        basePlayer: p,
        baseHonors: { ...p.h },
        honorKeys: db.meta.honor_keys,
        honorAvail: db.meta.honor_avail,
        completedSeason: db.meta.completed_season || 2026,
      }
    );
    assert.ok(Math.abs(out.psi - p._psi) < 1e-6, `${p.n} PSI drift: ${out.psi} vs ${p._psi}`);
    assert.ok(Math.abs(out.hnIdx - p._hn) < 1e-6, `${p.n} Honors drift: ${out.hnIdx} vs ${p._hn}`);
  }
});

test('Pre-1977 estimated playoffs never leak into Playoff Elevation', () => {
  for (const pid of ['russebi01', 'chambwi01', 'westje01', 'roberos01', 'mikange01']) {
    const p = byId.get(pid);
    assert.ok(p, `Missing pre-77 legend ${pid}`);
    const pe = computePlayoffElevation(p.s);
    assert.equal(pe.elev, null, `${p.n} should have null Playoff Elevation`);
    assert.equal(pe.qualified, false, `${p.n} should not qualify for observed Playoff Elevation`);
  }
});

test('All-Decade positional accuracy (1990s Stockton/MJ, 2000s true PG/Kobe)', () => {
  const w = cloneWeights(db.defaults);
  const { ranked } = recalculatePool(db.players, w, 'alltime', true, false, optsBase);
  const decs = computeDecadeTeams(ranked);
  const d90 = decs.find((d) => d.id === '1990s');
  const d00 = decs.find((d) => d.id === '2000s');

  const slotMap = (d) => Object.fromEntries(d.starting5.map((x) => [x.slot, x.player?.id]));
  const s90 = slotMap(d90);
  const s00 = slotMap(d00);

  assert.equal(s90.PG, 'stockjo01', `1990s PG should be Stockton, got ${s90.PG}`);
  assert.equal(s90.SG, 'jordami01', `1990s SG should be Jordan, got ${s90.SG}`);
  assert.notEqual(s00.PG, 'bryanko01', '2000s PG must NOT be Kobe Bryant');
  assert.equal(s00.SG, 'bryanko01', `2000s SG should be Kobe Bryant, got ${s00.SG}`);
});

test('Exact 82-game schedule (41H / 41A) for even and odd league sizes', () => {
  const w = cloneWeights(db.defaults);
  const { ranked } = recalculatePool(db.players, w, 'alltime', true, false, optsBase);
  const full30 = buildHistoricalYearLeague(2017, db.players, byId, db.meta.franchises);
  assert.equal(full30.length, 30);

  for (const n of [8, 9, 16, 17, 29, 30]) {
    const sub = full30.slice(0, n);
    const res = simulateRegularSeason(sub, byId, { ruleset: 'neutral', durability: true });
    assert.ok(res, `simulateRegularSeason returned null for N=${n}`);
    for (const st of res.overall) {
      assert.equal(st.w + st.l, 82, `N=${n} team ${st.team.tm} played ${st.w + st.l} games instead of 82`);
      assert.equal(st.homeW + st.homeL, 41, `N=${n} team ${st.team.tm} had ${st.homeW + st.homeL} home games`);
      assert.equal(st.awayW + st.awayL, 41, `N=${n} team ${st.team.tm} had ${st.awayW + st.awayL} away games`);
    }
  }
});

test('2017 GSW starts Kevin Durant + franchise lineage & BKN conference + preset IDs', () => {
  const w = cloneWeights(db.defaults);
  const { ranked } = recalculatePool(db.players, w, 'alltime', true, false, optsBase);

  const lg17 = buildHistoricalYearLeague(2017, db.players, byId, db.meta.franchises);
  const gsw17 = lg17.find((t) => t.tm === 'GSW');
  assert.ok(gsw17, '2017 GSW missing');
  const starters17 = gsw17.roster.slice(0, 5).map((x) => x?.id);
  for (const star of ['curryst01', 'thompkl01', 'duranke01', 'greendr01']) {
    assert.ok(starters17.includes(star), `2017 GSW starters missing ${star}: ${starters17.join(',')}`);
  }

  const lg27 = buildHistoricalYearLeague(2027, db.players, byId, db.meta.franchises);
  const bkn27 = lg27.find((t) => t.tm === 'BKN' || t.tm === 'BRK');
  assert.ok(bkn27, '2027 BKN missing');
  assert.equal(bkn27.conf, 'E', `2027 BKN must be East, got ${bkn27.conf}`);

  // Franchise lineage all-time rosters + franchise rankings (SEA->OKC, PHW/SFW->GSW, MNL->LAL, NYA->BKN)
  const { benchmarks } = recalculatePool(db.players, w, 'alltime', true, false, optsBase);
  const fr16 = buildCrossEraLeague('franchises16', db.players, ranked, byId, db.meta);
  const okc = fr16.find((t) => t.tm === 'OKC');
  const gsw = fr16.find((t) => t.tm === 'GSW');
  assert.ok(okc.roster.some((x) => x?.id === 'paytoga01'), 'OKC All-Time should include Gary Payton (SEA)');
  assert.ok(gsw.roster.some((x) => x?.id === 'chambwi01'), 'GSW All-Time should include Wilt Chamberlain (PHW/SFW)');
  const lalFr = computeFranchiseRankings(db.players, w, benchmarks, 'LAL', db.meta, true, false);
  const bknFr = computeFranchiseRankings(db.players, w, benchmarks, 'BKN', db.meta, true, false);
  assert.ok(lalFr.entries.slice(0, 15).some((e) => e.id === 'mikange01'), 'LAL franchise rankings should include George Mikan (MNL)');
  assert.ok(bknFr.entries.slice(0, 10).some((e) => e.id === 'ervinju01'), 'BKN franchise rankings should include Julius Erving (NYA ABA)');

  // All SIM_PRESETS player IDs valid & classifySimulatedRing within [0.08, 1.35]
  for (const pr of SIM_PRESETS) {
    for (const slot of [...pr.teamA, ...pr.teamB]) {
      assert.ok(byId.has(slot.id), `Invalid player ID in preset ${pr.id}: ${slot.id}`);
    }
  }
  const ringInfo = classifySimulatedRing(gsw17, 'duranke01', byId);
  assert.ok(ringInfo.rolePts >= 0.08 && ringInfo.rolePts <= 1.35, `Ring pts out of bounds: ${ringInfo.rolePts}`);

  // All 16 dynasty presets build cleanly
  const dyn16 = buildCrossEraLeague('dynasties16', db.players, ranked, byId, db.meta);
  assert.equal(dyn16.length, DYNASTY_SPECS_16.length);
});

test('Weight sanitization, URL hash codec & SVG XSS escaping', () => {
  const malicious = JSON.parse('{"__proto__":{"polluted":true},"ability_share":999,"po_share":"NaN","norm_mode":"evil","honors":{"mvp":9999,"__proto__":5}}');
  const clean = sanitizeWeights(malicious, db.defaults);
  assert.equal(({}).polluted, undefined);
  assert.ok(clean.ability_share >= 0.05 && clean.ability_share <= 0.95);
  assert.ok(Math.abs(clean.ability_share + clean.honors_share - 1.0) < 1e-6);
  assert.equal(clean.norm_mode, db.defaults.norm_mode);
  assert.equal(clean.honors.mvp, 50);

  const customW = cloneWeights(db.defaults);
  customW.ability_share = 0.72;
  customW.honors_share = 0.28;
  const hash = encodeWeightsToHash(customW, db.defaults);
  const decoded = decodeWeightsFromHash(hash, db.defaults);
  assert.ok(Math.abs(decoded.ability_share - 0.72) < 1e-4);

  const payload = '</title><svg onload="alert(1)">';
  const radar = renderRadarSVG([{ label: payload, dims: [1, 1, 1, 1, 1], stroke: '#000', fill: '#fff' }]);
  const dual = renderDualTrajectorySVG(payload, [1, 2], 'Safe', [1, 2]);
  const traj = renderCareerTrajectorySVG([[2024, 0, payload, 70, 2000, 500, 20, 5, 5, 60, 5, 10, 2, 1, 2, 1, 3, 0, null, 0]], [2.0]);
  assert.ok(!radar.includes('<svg onload='), 'Radar SVG must escape XSS payload');
  assert.ok(!dual.includes('<svg onload='), 'Dual SVG must escape XSS payload');
  assert.ok(!traj.includes('<svg onload='), 'Trajectory SVG must escape XSS payload');
});

test('Split-bundle cold-boot hydration (zero NaN in Franchises & What-If), PO 5-skill delta & Court names', () => {
  // Fresh copy hydrated ONLY via hydratePrecomputedPool + merged seasons (exact cold-boot browser path!)
  const coldPlayers = lbChunk.players.map((p) => ({ ...p, ...(smChunk[p.id] || scChunk[p.id] || {}) }));
  const fastAll = hydratePrecomputedPool(coldPlayers, 'alltime', lbChunk.benchmarks);
  assert.equal(fastAll.ranked.length, db.players.length);
  for (let i = 0; i < fastAll.ranked.length; i++) {
    assert.equal(fastAll.ranked[i].id, db.players[i].id, `Fast hydration mismatch at #${i + 1}`);
  }
  const fastPm = hydratePrecomputedPool(coldPlayers, 'postmerger', lbChunk.benchmarks);
  assert.equal(fastPm.ranked.length, db.meta.postmerger_count);

  // Cold-boot P0-R1 regression guard: Franchises & What-If MUST produce finite exact scores before recalculatePool()!
  const wDef = cloneWeights(db.defaults);
  const lalCold = computeFranchiseRankings(coldPlayers, wDef, fastAll.benchmarks, 'LAL', db.meta, true, false);
  assert.ok(Number.isFinite(lalCold.entries[0].fPsi) && lalCold.entries[0].fPsi > 70, `Cold LAL #1 NaN/invalid: ${lalCold.entries[0].fPsi}`);
  assert.equal(lalCold.entries[0].id, 'johnsma02', `Cold LAL #1 should be Magic Johnson, got ${lalCold.entries[0].id}`);

  const drJ = coldPlayers.find((p) => p.id === 'ervinju01');
  const wiCold = evaluateCustomPlayer(
    drJ.s.map((r) => r.slice()), { ...drJ.h }, wDef, fastAll.benchmarks, fastAll.ranked, false, true, false,
    { basePlayer: drJ, baseHonors: { ...drJ.h }, ...optsBase }
  );
  assert.ok(Number.isFinite(wiCold.psi) && Math.abs(wiCold.psi - drJ._psi) < 0.02, `Cold What-If Dr.J drift/NaN: ${wiCold.psi} vs ${drJ._psi}`);
  assert.equal(wiCold.estRank, drJ._rank, `Cold What-If Dr.J rank mismatch: ${wiCold.estRank} vs ${drJ._rank}`);

  // Moving 5-skill defense weight shifts modern playoff season A-score (not just regular season)
  const kawhi = byId.get('leonaka01');
  const baseAb = computeSeasonAbilityRaw(kawhi.s, cloneWeights(db.defaults), true, true, false);
  const defHeavy = cloneWeights(db.defaults);
  defHeavy.dim_defense = 0.55;
  defHeavy.dim_scoring = 0.15;
  defHeavy.dim_off_impact = 0.12;
  defHeavy.dim_playmaking = 0.09;
  defHeavy.dim_rebounding = 0.09;
  const defAb = computeSeasonAbilityRaw(kawhi.s, defHeavy, true, true, false);
  const idx2019 = kawhi.s.findIndex((s) => s[0] === 2019);
  assert.ok(idx2019 >= 0 && Math.abs(defAb.aVals[idx2019] - baseAb.aVals[idx2019]) > 0.01, '5-skill slider should shift 2019 playoff season');

  // Court short names
  assert.equal(formatCourtShortName({ n: 'Stephen Curry' }, (p) => p.n, 14), 'Stephen Curry');
  assert.equal(formatCourtShortName({ n: 'Shai Gilgeous-Alexander' }, (p) => p.n, 14), 'S. Gilgeous-A.');
});

test('Phase 4 expanded bilingual dictionary (250+ names, 100% Top-100 coverage)', () => {
  const keys = Object.keys(PLAYER_NAME_ZH);
  assert.ok(keys.length >= 250, `Expected >=250 Chinese player names, got ${keys.length}`);
  const prevLang = 'en';
  setLang('zh');
  try {
    assert.equal(playerDisplayName({ n: 'Nikola Jokić' }), '尼古拉·约基奇');
    assert.equal(playerDisplayName({ n: 'Anfernee Hardaway' }), '安芬尼·哈达威 (便士)');
    assert.equal(playerDisplayName({ n: 'Alperen Şengün' }), '阿尔佩伦·申京');
    for (const p of db.players.slice(0, 100)) {
      assert.ok(PLAYER_NAME_ZH[p.n], `Top-100 player missing Chinese translation: ${p.n}`);
    }
  } finally {
    setLang(prevLang);
  }
});

test('v1.5 P0-1 Compare Time-Travel never self-mirrors and restores preferred pair on return', () => {
  const w = cloneWeights(db.defaults);
  const res1998 = recalculatePool(db.players, w, 'alltime', true, false, { ...optsBase, maxYear: 1998 });
  const [a98, b98] = resolveComparePairInScope('jamesle01', 'jordami01', 'jamesle01', 'jordami01', res1998.ranked);
  assert.notEqual(a98, b98, `Time-Travel 1998 caused self-mirroring: ${a98} vs ${b98}`);
  assert.equal(b98, 'jordami01', `Jordan should remain in slot B in 1998, got ${b98}`);

  const res2027 = recalculatePool(db.players, w, 'alltime', true, false, optsBase);
  const [a27, b27] = resolveComparePairInScope('jamesle01', 'jordami01', a98, b98, res2027.ranked);
  assert.equal(a27, 'jamesle01', 'Returning to 2027 must restore LeBron in slot A');
  assert.equal(b27, 'jordami01', 'Returning to 2027 must restore Jordan in slot B');
});

test('v1.5 P0-2 Active-only Live Movers excludes retired 1960s anchor shifts by default', () => {
  const fakeHistory = {
    snapshots: [
      { label: 'Day 1', players: { chambwi01: [5, 76.2], jokicni01: [12, 69.5], gilgesh01: [28, 56.1] } },
      { label: 'Day 2', players: { chambwi01: [5, 76.0], jokicni01: [11, 70.1], gilgesh01: [27, 56.6] } },
    ],
  };
  const activeOnly = computeMoversDiffs(fakeHistory, byId, 'latest', false);
  const allIds = [...activeOnly.risers, ...activeOnly.fallers].map((d) => d.id);
  assert.ok(!allIds.includes('chambwi01'), 'Retired Wilt Chamberlain leaked into default Active Movers');
  assert.ok(allIds.includes('jokicni01'), 'Active Jokić missing from Movers');

  const withHist = computeMoversDiffs(fakeHistory, byId, 'latest', true);
  const histIds = [...withHist.risers, ...withHist.fallers].map((d) => d.id);
  assert.ok(histIds.includes('chambwi01'), 'Historical anchor shift toggle failed to include Wilt');
});

test('v1.5 P0-3 Duo Synergy slots Jokic at C and builds zero-overlap equal-cap rival', () => {
  const w = cloneWeights(db.defaults);
  const { ranked } = recalculatePool(db.players, w, 'alltime', true, false, optsBase);
  const jokic = byId.get('jokicni01');
  assert.equal(pickPrimarySlotIndex(jokic), 4, `Expected Jokic primary slot 4 (C), got ${pickPrimarySlotIndex(jokic)}`);

  const built = buildPairedDuoMatchup('jokicni01', 'prime', 'jordami01', ranked, byId, 'neutral');
  assert.ok(built, 'buildPairedDuoMatchup returned null');
  assert.equal(built.slotA, 4, `Expected Jokic in C (4), got ${built.slotA}`);
  assert.equal(built.teamA[4].id, 'jokicni01');
  assert.equal(built.slotB, 1, `Expected Jordan in SG (1), got ${built.slotB}`);
  assert.equal(built.teamB.length, 8);

  const idsA = new Set(built.teamA.map((x) => x?.id).filter(Boolean));
  const idsB = new Set(built.teamB.map((x) => x?.id).filter(Boolean));
  for (const id of idsA) {
    assert.ok(!idsB.has(id), `Duplicate player ${id} found on both Team A and Rival Team B`);
  }
});

test('v1.5 Universal Deep-Link URL Router roundtrips & multi-param custom weights', () => {
  const cw = cloneWeights(db.defaults);
  cw.ability_share = 0.75;
  cw.honors_share = 0.25;

  const hPlayer = encodeRouteHash({ activeView: 'leaderboard', dossierId: 'jokicni01', scope: 'alltime', timeYear: 2027, db, weights: db.defaults }, db.defaults);
  assert.equal(hPlayer, '#v=player&id=jokicni01');
  assert.equal(decodeRouteHash(hPlayer).pid, 'jokicni01');

  const hCmp = encodeRouteHash({ activeView: 'compare', cmpA: 'curryst01', cmpB: 'duranke01', scope: 'postmerger', timeYear: 2022, includeLive: true, db, weights: cw }, db.defaults);
  const dCmp = decodeRouteHash(hCmp);
  assert.equal(dCmp.view, 'compare');
  assert.equal(dCmp.cmpA, 'curryst01');
  assert.equal(dCmp.cmpB, 'duranke01');
  assert.equal(dCmp.scope, 'postmerger');
  assert.equal(dCmp.timeYear, 2022);
  assert.equal(dCmp.hasCustomWeights, true);
  const wDec = decodeWeightsFromHash(hCmp, db.defaults);
  assert.ok(wDec && Math.abs(wDec.ability_share - 0.75) < 1e-4, 'decodeWeightsFromHash failed on multi-param route hash');

  const hSim = encodeRouteHash({
    activeView: 'sim5v5',
    scope: 'alltime',
    timeYear: 2027,
    db,
    weights: db.defaults,
    sim5v5: { subtab: 'matchup', activePreset: 'bulls96_vs_gsw17', cap: 0, ruleset: 'physical90s' },
  }, db.defaults);
  const dSim = decodeRouteHash(hSim);
  assert.equal(dSim.view, 'sim5v5');
  assert.equal(dSim.simPreset, 'bulls96_vs_gsw17');
  assert.equal(dSim.simRuleset, 'physical90s');
});

test('v3.0 Detached Essay recalc isolation, clamped psiCost, officialBaseline & unified router', () => {
  const w = cloneWeights(db.defaults);
  const hasLivePo = Boolean(db.meta?.live?.has_live_playoffs);
  const { ranked } = recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);

  const mj = byId.get('jordami01');
  const beforePsi = mj._psi;
  const beforeRank = mj._rank;
  const extremeW = cloneWeights(w);
  extremeW.peak_share = 0.68;
  extremeW.cum_share = 0.10;
  extremeW.mean_share = 0.22;
  const det = recalculatePoolDetached(db.players, extremeW, 'alltime', true, hasLivePo, optsBase);
  assert.equal(det.ranked.length, db.players.length);
  assert.equal(mj._psi, beforePsi, 'recalculatePoolDetached mutated global _psi');
  assert.equal(mj._rank, beforeRank, 'recalculatePoolDetached mutated global _rank');

  // Clamped psiCost >= 8 on bottom players + immutable p.pa officialBaseline
  const tailP = ranked[ranked.length - 1];
  const tailInst = resolvePlayerInstance({ id: tailP.id, ver: 'prime' }, byId);
  assert.ok(tailInst && tailInst.psiCost >= 8 && tailInst.psiCost <= 100, `Unexpected tail psiCost: ${tailInst?.psiCost}`);
  mj._psi = 10.0;
  try {
    const off = resolvePlayerInstance({ id: 'jordami01', ver: 'prime' }, byId, { officialBaseline: true });
    assert.ok(off && off.psiCost > 75, `officialBaseline did not use immutable p.pa: ${off?.psiCost}`);
  } finally {
    mj._psi = beforePsi;
  }

  // Unified v3.0 router multiSlots & legacy /lab/ compatibility
  const hMulti = encodeRouteHash({
    pillar: 'compare',
    pillarTab: { compare: 'multi' },
    multiSlots: [{ id: 'jordami01', ver: '1996' }, { id: 'jamesle01', ver: '2013' }],
    scope: 'alltime',
    timeYear: 2027,
    db,
    weights: db.defaults,
  }, db.defaults);
  const dMulti = decodeRouteHash(hMulti);
  assert.equal(dMulti.pillar, 'compare');
  assert.equal(dMulti.tab, 'multi');
  assert.equal(dMulti.multiSlots.length, 2);
  assert.equal(dMulti.multiSlots[0].ver, '1996');

  const dRoom = decodeRouteHash('#v=draft&room=W8Q4');
  assert.equal(dRoom.pillar, 'arena');
  assert.equal(dRoom.tab, 'draft');
  assert.equal(dRoom.draftRoom, 'W8Q4');
});

test('v3.1 Spin-Draft 5v5 fairness overhaul: 3-tier positions, Usage/Prime/Provisional, basketball truth & parity engine', () => {
  const w = cloneWeights(db.defaults);
  const hasLivePo = Boolean(db.meta?.live?.has_live_playoffs);
  recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);
  const frs = db.meta.franchises || [];

  // 3-tier positions
  assert.equal(evaluateSlotPositionFit(resolvePlayerInstance({ id: 'duranke01', ver: 2014 }, byId, { officialBaseline: true }), 'SF').tier, 'natural');
  assert.equal(evaluateSlotPositionFit(resolvePlayerInstance({ id: 'wallabe01', ver: 2004 }, byId, { officialBaseline: true }), 'C').tier, 'natural');
  assert.equal(evaluateSlotPositionFit(resolvePlayerInstance({ id: 'greendr01', ver: 2016 }, byId, { officialBaseline: true }), 'C').tier, 'natural');
  assert.equal(evaluateSlotPositionFit(resolvePlayerInstance({ id: 'curryst01', ver: 2016 }, byId, { officialBaseline: true }), 'SG').tier, 'flex');
  assert.equal(evaluateSlotPositionFit(resolvePlayerInstance({ id: 'curryst01', ver: 2016 }, byId, { officialBaseline: true }), 'C').tier, 'hard_oop');
  assert.equal(evaluateSlotPositionFit(resolvePlayerInstance({ id: 'onealsh01', ver: 2000 }, byId, { officialBaseline: true }), 'PG').tier, 'hard_oop');

  // Hard-OOP fit cap + 0-OOP cohesive beats 4-OOP chaos at default 28% Fit
  const cohesive = [
    { id: 'paulch01', ver: 2009 }, { id: 'thompkl01', ver: 2016 }, { id: 'pippesc01', ver: 1996 },
    { id: 'nowitdi01', ver: 2011 }, { id: 'goberru01', ver: 2021 },
  ];
  const chaos = [
    { id: 'onealsh01', ver: 2000 }, { id: 'jokicni01', ver: 2023 }, { id: 'curryst01', ver: 2016 },
    { id: 'jamesle01', ver: 2013 }, { id: 'jordami01', ver: 1996 },
  ];
  const evBlue = evaluateLineupFit5v5(cohesive, byId, 'neutral');
  const evRed = evaluateLineupFit5v5(chaos, byId, 'neutral');
  assert.equal(evRed.hardOopCount, 4);
  assert.ok(evRed.fitIndex <= 55.0);
  const m = evaluateDraftMatchup(evBlue, evRed, { fitWeight: 0.28, ruleset: 'neutral' });
  assert.ok(m.seriesProbA > 0.55);
  assert.ok(Math.abs(m.poElevContribA) <= 1.501 && Math.abs(m.poElevContribB) <= 1.501);

  // Usage neutral on 1 player + Prime & provisional '27 Wemby calibration
  const ev1 = evaluateLineupFit5v5([{ id: 'jamesle01', ver: 2013 }, null, null, null, null], byId, 'neutral');
  assert.equal(ev1.axes.usage, 80);
  const mjPrime = resolvePlayerInstance({ id: 'jordami01', ver: 'prime' }, byId, { officialBaseline: true });
  assert.ok(mjPrime.pkScore >= 78);
  const wemby27 = resolvePlayerInstance({ id: 'wembavi01', ver: 2027 }, byId, { officialBaseline: true });
  assert.ok(wemby27.pkScore < 94);

  // Phantom traded teammates eliminated + rim-dunkers not stretch bigs
  assert.equal(findRealTeammatePairs([resolvePlayerInstance({ id: 'duranke01', ver: 2023 }, byId), resolvePlayerInstance({ id: 'bridgmi01', ver: 2023 }, byId)]).length, 0);
  assert.equal(findRealTeammatePairs([resolvePlayerInstance({ id: 'doncilu01', ver: 2025 }, byId), resolvePlayerInstance({ id: 'davisan02', ver: 2025 }, byId)]).length, 0);
  assert.equal(findRealTeammatePairs([resolvePlayerInstance({ id: 'halibty01', ver: 2022 }, byId), resolvePlayerInstance({ id: 'sabondo01', ver: 2022 }, byId)]).length, 0);
  assert.ok(findRealTeammatePairs([resolvePlayerInstance({ id: 'leonaka01', ver: 2019 }, byId), resolvePlayerInstance({ id: 'gasolma01', ver: 2019 }, byId)]).length >= 1);

  // Fair-spin parity & Smart AI GM
  assert.equal(buildFranchiseTierBuckets(frs, db.players).length, 5);
  assert.equal(buildTeamYearTierBuckets(frs, db.players).length, 5);
  assert.equal(createTierSchedule(42).slice().sort().join(','), '0,1,2,3,4');
  assert.equal(new Set(createSharedSnakeSchedule('franchise', frs, db.players, 99).map((x) => x.tm)).size, 5);
  const needSf = [{ id: 'curryst01', ver: 2016 }, { id: 'jordami01', ver: 1996 }, null, { id: 'duncati01', ver: 2003 }, { id: 'onealsh01', ver: 2000 }];
  const miaPool = buildFranchiseCandidatePool('MIA', frs, db.players, new Set(needSf.filter(Boolean).map((x) => x.id)));
  const move = pickSmartAiDraftMove(needSf, miaPool, byId, { fitWeight: 0.28, ruleset: 'neutral' });
  assert.ok(move && move.slotIdx === 2 && move.previewEval.hardOopCount === 0);
  assert.equal(shouldAiReroll(needSf, { previewEval: { hardOopCount: 1 } }, byId, 'neutral'), true);
});

test('v4.0 Possession-by-Possession Broadcast Engine, 8-Man Bench Rotation & Adaptive Coaching Tactics', () => {
  const w = cloneWeights(db.defaults);
  const hasLivePo = Boolean(db.meta?.live?.has_live_playoffs);
  recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);

  const preset = SIM_PRESETS.find((p) => p.id === 'bulls96_vs_warriors17');
  const g1 = createLiveGameState({
    rosterA: preset.teamA, rosterB: preset.teamB, labelA: '1996 Bulls', labelB: '2017 Warriors',
    byId, ruleset: 'neutral', fitWeight: 0.28, seed: 424242, gameNumber: 1,
  });
  simRestOfGame(g1);
  assert.equal(g1.finished, true);
  assert.notEqual(g1.scoreA, g1.scoreB);
  assert.equal(g1.playersA.reduce((s, p) => s + p.stats.pts, 0), g1.scoreA);
  assert.equal(g1.playersB.reduce((s, p) => s + p.stats.pts, 0), g1.scoreB);
  assert.equal(g1.quarterScoresA.reduce((s, x) => s + x, 0), g1.scoreA);
  assert.ok(g1.playersA.filter((p) => !p.isStarter).reduce((s, p) => s + p.secPlayed, 0) > 600);

  // Pace setting moves possession counts; Timeout & Manual Sub mutate live game state
  const gSlow = createLiveGameState({ rosterA: preset.teamA, rosterB: preset.teamB, byId, coachA: { pace: 'slow' }, coachB: { pace: 'slow' }, seed: 7711 });
  const gFast = createLiveGameState({ rosterA: preset.teamA, rosterB: preset.teamB, byId, coachA: { pace: 'fast' }, coachB: { pace: 'fast' }, seed: 7711 });
  simRestOfGame(gSlow); simRestOfGame(gFast);
  assert.ok(gFast.possCount > gSlow.possCount + 10);

  const gLive = createLiveGameState({ rosterA: preset.teamA, rosterB: preset.teamB, byId, seed: 5522 });
  simQuarter(gLive);
  assert.equal(callCoachTimeout(gLive, 'A'), true);
  assert.equal(gLive.timeoutsA, 6);
  applyCoachPlanUpdate(gLive, 'A', { defense: 'blitz', focusTargetId: 'curryst01' });
  assert.equal(gLive.coachA.defense, 'blitz');
  const benchP = gLive.playersA.find((p) => p.onCourtSlot < 0);
  assert.equal(makeManualSubstitution(gLive, 'A', 0, benchP.id), true);
  assert.equal(benchP.onCourtSlot, 0);

  // AI Coach adapts between games + Best-of-7 Series completes cleanly
  g1.playersA[1].stats.pts = 39;
  const adapt = adaptAiCoachBetweenGames(g1, g1.coachB);
  assert.equal(adapt.nextPlan.defense, 'blitz');
  assert.equal(adapt.nextPlan.focusTargetId, g1.playersA[1].id);

  const series = createCoachSeriesState();
  recordCompletedSeriesGame(series, g1);
  assert.equal(series.games.length, 1);
  assert.equal(createTierSchedule(123, 8).length, 8);
  assert.equal(evaluateBenchDepth(preset.teamA.slice(5, 8), byId).count, 3);
});

test('v4.1 Re-Audit Fixes: Franchise Prime, 3PT Balance, Hot-Seat AI Isolation, Bench Verdict & Modern/Historical Team Logos', () => {
  const w = cloneWeights(db.defaults);
  const hasLivePo = Boolean(db.meta?.live?.has_live_playoffs);
  recalculatePool(db.players, w, 'alltime', true, hasLivePo, optsBase);

  const mjWas = resolvePlayerInstance({ id: 'jordami01', ver: 'team_prime:WAS', tm: 'WAS' }, byId, { officialBaseline: true });
  const mjChi = resolvePlayerInstance({ id: 'jordami01', ver: 'team_prime:CHI', tm: 'CHI' }, byId, { officialBaseline: true });
  assert.ok(mjWas && mjWas.pkScore < 62);
  assert.ok(mjChi && mjChi.pkScore > 92);

  const torPool = buildFranchiseCandidatePool('TOR', db.meta.franchises, db.players);
  assert.ok(torPool.findIndex((c) => c.player.id === 'leonaka01') < torPool.findIndex((c) => c.player.id === 'olajuha01'));

  const preset = SIM_PRESETS.find((p) => p.id === 'bulls96_vs_warriors17');
  const hs = createCoachSeriesState({ coachB: { offense: 'paint_post', defense: 'press' }, aiSide: null });
  const gHs = createLiveGameState({ rosterA: preset.teamA, rosterB: preset.teamB, byId, coachB: hs.coachB, aiSide: null, seed: 77711 });
  simRestOfGame(gHs);
  recordCompletedSeriesGame(hs, gHs);
  assert.equal(hs.coachB.defense, 'press');
  assert.equal(hs.aiAdaptNotesEn.length, 0);
  const zaza = gHs.playersB.find((p) => p.id === 'pachuza01');
  assert.equal(zaza?.stats?.tpa || 0, 0);

  assert.ok(Object.keys(TEAM_LOGO_FILES).length >= 120);
  assert.equal(resolveEraIdentity('OKC', 1996).code, 'SEA');
  assert.equal(resolveEraIdentity('OKC', 2014).code, 'OKC');
  assert.equal(resolveEraIdentity('MEM', 1999).code, 'VAN');
  assert.equal(resolveEraIdentity('BKN', 2003).code, 'NJN');
  assert.equal(resolveTeamLogoUrl('OKC', 1996), './assets/logos/SEA.png');
  assert.ok(getFranchiseLineageLogos('OKC').some((x) => x.key === 'SEA'));
  assert.ok(renderFranchiseLineageLogosHtml('OKC').includes('SEA.png'));
});
