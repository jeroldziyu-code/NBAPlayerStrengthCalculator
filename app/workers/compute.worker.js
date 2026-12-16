/* Off-Main-Thread ES Module Compute Worker for NBA PSI v1.4
 * Offloads heavy 5,479-player recalculation, 300-trial Weight Lab Monte Carlo audits,
 * 1,000-series Matchup MC, 82-game Regular Seasons, and 100-season League MC.
 */

import { recalculatePool, recalculatePoolDetached, runMonteCarloRankIntervals } from '../engine.js';
import {
  runLeagueMonteCarlo,
  runMonteCarlo5v5,
  simulateRegularSeason,
} from '../sim5v5.js';
import { setLang } from '../i18n.js';

let PLAYERS = [];
let BY_ID = new Map();
let META = null;

function compactRankedRows(ranked) {
  const rows = new Array(ranked.length);
  for (let i = 0; i < ranked.length; i++) {
    const p = ranked[i];
    rows[i] = [
      p.id,
      p._rank,
      p._psi,
      p._ab,
      p._hn,
      p._pk,
      p._cm,
      p._mn,
      p._hraw,
      p._pkRaw ?? 0,
      p._cmRaw ?? 0,
      p._mnRaw ?? 0,
      p._rings ?? 0,
      p._fmvp ?? 0,
      p._mvp ?? 0,
      p._poElev ?? null,
      p._poElevQual ? 1 : 0,
      p._poMpEff ?? 0,
      p._hasLive ? 1 : 0,
      p._hasEstPo ? 1 : 0,
      p._pct ?? 0,
      p._delta ?? 0,
      p._sn ?? p.sn,
      p._to ?? p.to,
    ];
  }
  return rows;
}

self.onmessage = (e) => {
  const msg = e.data || {};
  const { type, reqId } = msg;
  try {
    if (type === 'init') {
      PLAYERS = msg.players || [];
      META = msg.meta || null;
      BY_ID = new Map();
      for (let i = 0; i < PLAYERS.length; i++) {
        BY_ID.set(PLAYERS[i].id, PLAYERS[i]);
      }
      if (msg.lang) setLang(msg.lang);
      self.postMessage({ type: 'init_ok', reqId, count: PLAYERS.length });
      return;
    }

    if (type === 'setLang') {
      if (msg.lang) setLang(msg.lang);
      return;
    }

    if (type === 'recompute') {
      const res = recalculatePool(
        PLAYERS,
        msg.weights,
        msg.scope,
        msg.includeLive,
        msg.hasLivePlayoffs,
        {
          maxYear: msg.maxYear || null,
          honorKeys: META?.honor_keys || null,
          honorAvail: META?.honor_avail || null,
          completedSeason: META?.completed_season || 2026,
        }
      );
      self.postMessage({
        type: 'recompute_ok',
        reqId,
        benchmarks: res.benchmarks,
        rows: compactRankedRows(res.ranked),
      });
      return;
    }

    if (type === 'recomputeDetached') {
      const res = recalculatePoolDetached(
        PLAYERS,
        msg.weights,
        msg.scope,
        msg.includeLive,
        msg.hasLivePlayoffs,
        {
          maxYear: msg.maxYear || null,
          honorKeys: META?.honor_keys || null,
          honorAvail: META?.honor_avail || null,
          completedSeason: META?.completed_season || 2026,
        }
      );
      self.postMessage({
        type: 'recomputeDetached_ok',
        reqId,
        benchmarks: res.benchmarks,
        rows: compactRankedRows(res.ranked),
      });
      return;
    }

    if (type === 'mcAudit') {
      // Ensure players have latest _rank/_psi in worker memory if provided
      const rankedPool = (msg.rankedIds || []).map((id) => BY_ID.get(id)).filter(Boolean);
      const pool = rankedPool.length ? rankedPool : PLAYERS;
      const mc = runMonteCarloRankIntervals(
        pool,
        msg.weights,
        msg.includeLive,
        msg.hasLivePlayoffs,
        {
          ...(msg.opts || {}),
          honorKeys: META?.honor_keys || null,
          honorAvail: META?.honor_avail || null,
          completedSeason: META?.completed_season || 2026,
        }
      );
      const serialized = {
        runs: mc.runs,
        jitter: mc.jitter,
        goatOdds: mc.goatOdds,
        summary: mc.summary.map((r) => ({
          id: r.id,
          baseRank: r.baseRank,
          med: r.med,
          p05: r.p05,
          p95: r.p95,
          minRk: r.minRk,
          maxRk: r.maxRk,
        })),
      };
      self.postMessage({ type: 'mcAudit_ok', reqId, mc: serialized });
      return;
    }

    if (type === 'simSeriesMC') {
      const res = runMonteCarlo5v5(msg.odds, msg.nTrials || 1000);
      self.postMessage({ type: 'simSeriesMC_ok', reqId, result: res });
      return;
    }

    if (type === 'simSeason') {
      if (msg.lang) setLang(msg.lang);
      const res = simulateRegularSeason(msg.leagueTeams, BY_ID, msg.opts || {});
      self.postMessage({ type: 'simSeason_ok', reqId, result: res });
      return;
    }

    if (type === 'simLeagueMC') {
      if (msg.lang) setLang(msg.lang);
      const res = runLeagueMonteCarlo(msg.leagueTeams, BY_ID, msg.opts || {}, msg.nTrials || 100);
      self.postMessage({ type: 'simLeagueMC_ok', reqId, result: res });
      return;
    }
  } catch (err) {
    self.postMessage({ type: 'error', reqId, message: err?.message || String(err) });
  }
};
