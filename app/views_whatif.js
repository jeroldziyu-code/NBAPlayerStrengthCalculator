/* Modular What-If / Custom Hypothetical Player Sandbox Renderer (PSI v1.4)
 * - 1-Click Season Archetypes (MVP Peak / All-NBA / All-Star / Twilight)
 * - Full 47-Honor Editor (Tiers 1–3 visible + Tiers 4–6 expandable)
 * - Live Real-vs-Projected Rank & PSI Delta Banner + Nearest Historical Neighbors
 */

import { HONOR_GROUPS, evaluateCustomPlayer } from './engine.js';
import { renderCareerTrajectorySVG } from './charts.js';
import { renderAvatarHtml } from './headshots.js';
import {
  HONOR_ITEM_ZH,
  L,
  getPhaseShort,
  isZh,
  playerDisplayName,
} from './i18n.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const WHATIF_SEASON_ARCHETYPES = {
  mvp: {
    en: '+ MVP Peak',
    zh: '+ MVP 巅峰季',
    row: (yr, tm, pos = 'SF') => [yr, 0, tm, 76, 2780, 740, 29.5, 9.0, 7.5, 63.0, 11.0, 15.5, 3.6, 1.0, 3.4, 1.0, 5.5, 0, null, 0, 76, pos],
  },
  allnba: {
    en: '+ All-NBA',
    zh: '+ 最佳阵主力季',
    row: (yr, tm, pos = 'SF') => [yr, 0, tm, 74, 2650, 560, 25.5, 7.0, 5.8, 60.5, 7.0, 11.5, 2.5, 1.0, 2.3, 1.0, 3.0, 0, null, 0, 74, pos],
  },
  allstar: {
    en: '+ All-Star',
    zh: '+ 全明星季',
    row: (yr, tm, pos = 'SF') => [yr, 0, tm, 72, 2480, 360, 21.5, 6.0, 4.5, 58.5, 4.2, 8.2, 1.6, 1.0, 1.4, 0.86, 1.5, 0, null, 0, 72, pos],
  },
  twilight: {
    en: '+ Twilight',
    zh: '+ 生涯末期季',
    row: (yr, tm, pos = 'SF') => [yr, 0, tm, 60, 1650, 0, 13.5, 4.2, 3.0, 53.5, 0.2, 3.2, -0.2, 0.91, 0.0, 0.0, -2.0, 0, null, 0, 20, pos],
  },
};

const DECIMAL_HONOR_KEYS = new Set(['champ_role', 'dynasty_bonus', 'finals_app', 'mvp_share_rem', 'dpoy_share_rem', 'all_star']);

function renderWhatIfHonorField(it, wi) {
  const k = it.key;
  const isDec = DECIMAL_HONOR_KEYS.has(k);
  const rawVal = Number(wi.honors[k] || 0);
  const dispVal = isDec ? Number(rawVal.toFixed(2)) : Math.round(rawVal);
  const lbl = isZh() && HONOR_ITEM_ZH[k] ? HONOR_ITEM_ZH[k] : it.label;
  const hint = k === 'champ_role'
    ? `<span class="wi-field-hint">${L('1.0 ≈ #1 option · 1.35 = solo carry · 0.85 = Big 3', '1.0 ≈ 核心夺冠 · 1.35 单核奇迹 · 0.85 三巨头')}</span>`
    : k === 'dynasty_bonus'
      ? `<span class="wi-field-hint">${L('+0.15 repeat · +0.30 3-peat', '两连冠 +0.15 · 三连冠 +0.30')}</span>`
      : '';
  return `
    <label class="honor-input-item">
      <span>${esc(lbl)}${hint}</span>
      <input type="number" step="${isDec ? '0.1' : '1'}" min="0" class="wi-h" data-hk="${k}" value="${dispVal}" />
    </label>`;
}

export function renderWhatIfEditorView(col, state, cb) {
  if (!col) return;
  const wi = state.whatIf;
  const primaryGroups = HONOR_GROUPS.filter((g) => ['tier1', 'tier2', 'tier3'].includes(g.id));
  const extraGroups = HONOR_GROUPS.filter((g) => !['tier1', 'tier2', 'tier3'].includes(g.id));
  const primaryItems = primaryGroups.flatMap((g) => g.items);
  const extraItems = extraGroups.flatMap((g) => g.items);
  const nextSeasonYr = (state.db?.meta?.live?.season || state.db?.meta?.completed_season || 2027) + 1;

  col.innerHTML = `
    <div class="panel-card" style="margin-bottom:14px">
      <div class="section-head">
        <h3>${L(`Profile & Career Seasons (${wi.seasons.length} Seasons)`, `球星档案与生涯赛季（共 ${wi.seasons.length} 季）`)}</h3>
        <span class="brand-meta">${L('1-Click Season Archetypes', '一键添加典型赛季模板')}</span>
      </div>
      <div style="margin-bottom:10px">
        <input id="wi-name" class="input" style="width:100%;font-weight:700" value="${esc(wi.name)}" />
      </div>
      <div class="wi-arch-bar">
        ${Object.entries(WHATIF_SEASON_ARCHETYPES)
          .map(([akey, cfg]) => `<button type="button" class="btn btn-sm ${akey === 'mvp' ? 'btn-primary' : ''} wi-add-arch" data-arch="${akey}">${esc(L(cfg.en, cfg.zh))}</button>`)
          .join('')}
      </div>
      <div style="overflow-x:auto;max-height:380px;overflow-y:auto">
        <table class="season-mini-table wi-season-table">
          <thead>
            <tr>
              <th>${L('Year', '年份')}</th><th>${L('Era', '时代')}</th><th>${L('Tm', '球队')}</th><th>MP</th><th>${L('PO MP', '季后分')}</th><th>${L('RS Z', '常规Z')}</th><th>${L('PO Z', '季后Z')}</th><th>rTS%</th><th></th>
            </tr>
          </thead>
          <tbody id="wi-seasons-body">
            ${wi.seasons
              .map(
                (s, i) => `
              <tr>
                <td data-lbl="${L('Year', '年份')}"><input type="number" class="wi-s" data-i="${i}" data-c="0" value="${s[0]}" /></td>
                <td data-lbl="${L('Era', '时代')}">
                  <select class="wi-s" data-i="${i}" data-c="1" style="font-size:11.5px;padding:2px">
                    <option value="0" ${s[1] === 0 ? 'selected' : ''}>NBA</option>
                    <option value="1" ${s[1] === 1 ? 'selected' : ''}>${getPhaseShort(1)}</option>
                    <option value="2" ${s[1] === 2 ? 'selected' : ''}>${getPhaseShort(2)}</option>
                    <option value="3" ${s[1] === 3 ? 'selected' : ''}>${getPhaseShort(3)}</option>
                    <option value="4" ${s[1] === 4 ? 'selected' : ''}>${getPhaseShort(4)}</option>
                    <option value="5" ${s[1] === 5 ? 'selected' : ''}>${getPhaseShort(5)}</option>
                  </select>
                </td>
                <td data-lbl="${L('Tm', '球队')}"><input type="text" class="wi-s" data-i="${i}" data-c="2" value="${esc(s[2])}" style="width:46px" /></td>
                <td data-lbl="MP"><input type="number" class="wi-s" data-i="${i}" data-c="4" value="${s[4]}" /></td>
                <td data-lbl="${L('PO MP', '季后分')}"><input type="number" class="wi-s" data-i="${i}" data-c="5" value="${s[5]}" /></td>
                <td data-lbl="${L('RS Z', '常规Z')}"><input type="number" step="0.1" class="wi-s" data-i="${i}" data-c="12" value="${Number(s[12] || 0).toFixed(2)}" /></td>
                <td data-lbl="${L('PO Z', '季后Z')}"><input type="number" step="0.1" class="wi-s" data-i="${i}" data-c="14" value="${Number(s[14] || 0).toFixed(2)}" /></td>
                <td data-lbl="rTS%"><input type="number" step="0.5" class="wi-s" data-i="${i}" data-c="16" value="${Number(s[16] ?? 0).toFixed(1)}" /></td>
                <td class="wi-del-cell"><button class="btn btn-sm btn-ghost wi-del" data-i="${i}" type="button" title="${L('Remove season', '删除该赛季')}">✕</button></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel-card">
      <div class="section-head">
        <h3>${L('Complete Official Career Honors Editor (All 47 Honors)', '完整生涯官方荣誉编辑器（全 47 项）')}</h3>
        <span class="brand-meta">${L('Tiers 1–3 shown · Tiers 4–6 expandable below', '默认显示第 1–3 档 · 下方可展开第 4–6 档')}</span>
      </div>
      <div class="honors-edit-grid">
        ${primaryItems.map((it) => renderWhatIfHonorField(it, wi)).join('')}
      </div>
      <details class="wi-extra-honors">
        <summary>${L(`Show Tiers 4–6: Stat Leaders, Monthly/Weekly, Intangibles & Meta (${extraItems.length} more)`, `展开第 4–6 档：单项数据王、月/周最佳与元荣誉（共 ${extraItems.length} 项）`)}</summary>
        <div class="honors-edit-grid">
          ${extraItems.map((it) => renderWhatIfHonorField(it, wi)).join('')}
        </div>
      </details>
    </div>
  `;

  document.getElementById('wi-name').addEventListener('input', (e) => {
    state.whatIf.name = e.target.value;
    state.whatIf.titlePair = null;
    cb.onResultUpdate();
  });

  col.querySelectorAll('.wi-add-arch').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cfg = WHATIF_SEASON_ARCHETYPES[btn.dataset.arch];
      if (!cfg) return;
      const lastYr = wi.seasons.length ? wi.seasons[wi.seasons.length - 1][0] + 1 : nextSeasonYr;
      const lastTm = wi.seasons.length ? (wi.seasons[wi.seasons.length - 1][2] || 'PRO') : 'PRO';
      const lastPos = wi.seasons.length ? (wi.seasons[wi.seasons.length - 1][21] || wi.basePlayer?.pos || 'SF') : 'SF';
      wi.seasons.push(cfg.row(lastYr, lastTm, lastPos));
      cb.onFullUpdate();
    });
  });

  col.querySelectorAll('.wi-del').forEach((btn) => {
    btn.addEventListener('click', () => {
      wi.seasons.splice(Number(btn.dataset.i), 1);
      cb.onFullUpdate();
    });
  });

  col.querySelectorAll('.wi-s').forEach((inp) => {
    inp.addEventListener('change', () => {
      const i = Number(inp.dataset.i);
      const c = Number(inp.dataset.c);
      const s = wi.seasons[i];
      if (c === 2) {
        s[2] = inp.value.toUpperCase();
      } else {
        const v = parseFloat(inp.value) || 0;
        s[c] = c === 0 || c === 1 || c === 4 || c === 5 ? Math.round(v) : v;
        if (c === 4) s[13] = Math.min(1.0, Math.sqrt(Math.max(0, s[4]) / 2000.0));
        if (c === 5) s[15] = s[5] > 0 ? Math.min(1.0, Math.pow(s[5] / 520.0, 0.42)) : 0;
      }
      cb.onResultUpdate();
    });
  });

  col.querySelectorAll('.wi-h').forEach((inp) => {
    inp.addEventListener('input', () => {
      const k = inp.dataset.hk;
      wi.honors[k] = Math.max(0, parseFloat(inp.value) || 0);
      cb.onResultUpdate();
    });
  });
}

export function renderWhatIfResultView(el, state, cb) {
  if (!el) return;
  const wi = state.whatIf;
  const res = evaluateCustomPlayer(
    wi.seasons,
    wi.honors,
    state.weights,
    state.benchmarks,
    state.ranked,
    wi.isActive,
    state.includeLive,
    cb.hasLivePlayoffs(),
    {
      basePlayer: wi.basePlayer || null,
      baseHonors: wi.baseHonors || null,
      honorKeys: state.db?.meta?.honor_keys || null,
      honorAvail: state.db?.meta?.honor_avail || null,
      completedSeason: cb.completedSeason(),
    }
  );
  const trajSvg = renderCareerTrajectorySVG(res.usedSeasons, res.aVals, 480, 175);
  const baseP = wi.basePlayer ? state.byId.get(wi.basePlayer.id) : null;
  let deltaBannerHtml = '';
  if (baseP && baseP._rank) {
    const rkDelta = baseP._rank - res.estRank;
    const psiDelta = res.psi - baseP._psi;
    const cls = rkDelta > 0 || psiDelta > 0.05 ? 'is-up' : (rkDelta < 0 || psiDelta < -0.05 ? 'is-dn' : '');
    const rkTag = rkDelta > 0 ? `▲${rkDelta}` : (rkDelta < 0 ? `▼${Math.abs(rkDelta)}` : L('No Rank Change', '排名不变'));
    deltaBannerHtml = `
      <div class="wi-delta-banner ${cls}">
        <span class="num">${L('Real', '真实')} #${baseP._rank} → ${L('Projected', '推演')} #${res.estRank} (${rkTag})</span>
        <span class="num">${psiDelta >= 0 ? '+' : ''}${psiDelta.toFixed(2)} PSI</span>
      </div>`;
  }

  el.innerHTML = `
    <div class="panel-card" style="margin-bottom:14px">
      <div class="section-head">
        <div style="display:flex;align-items:center;gap:10px;min-width:0">
          ${baseP ? renderAvatarHtml(baseP, { size: 'md', accent: 'blue' }) : ''}
          <h3>${esc(wi.name || L('Custom Player', '自定义球员'))}</h3>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span class="psi-pill num">${L('Projected', '预计排名')} #${res.estRank}</span>
          <button id="btn-wi-share" class="btn btn-sm btn-primary" type="button" title="${L('Generate 1080×1350 What-If Projection Card', '生成 1080×1350 假设推演海报')}">${L('Share Card', '生成海报')}</button>
        </div>
      </div>
      ${deltaBannerHtml}
      <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:12px">
        <div class="kpi-box" style="background:var(--accent-soft);border-color:#BFDBFE">
          <div class="kpi-label" style="color:var(--accent)">${L('Total PSI', '综合 PSI')}</div>
          <div class="kpi-val num" style="color:var(--accent)">${res.psi.toFixed(2)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${L('Ability', '球场实力')}</div>
          <div class="kpi-val num">${res.abIdx.toFixed(1)}</div>
          <div class="kpi-sub">${L('Prm', '峰')} ${res.pkN.toFixed(0)} · ${L('Cum', '累')} ${res.cmN.toFixed(0)} · ${L('Cs', '稳')} ${res.mnN.toFixed(0)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${L('Honors', '荣誉指数')}</div>
          <div class="kpi-val num" style="color:var(--amber)">${res.hnIdx.toFixed(1)}</div>
          <div class="kpi-sub">${res.hraw.toFixed(1)} ${L('raw pts', '原始分')}</div>
        </div>
      </div>
      ${trajSvg}
    </div>

    <div class="panel-card">
      <div class="section-head">
        <h3>${L('Nearest Historical Neighbors', '相邻历史参照球员')}</h3>
        <span class="brand-meta">${L(`In current ${state.ranked.length.toLocaleString()}-player scope`, `当前 ${state.ranked.length.toLocaleString()} 人池中定位`)}</span>
      </div>
      <div style="overflow-x:auto">
      <table class="season-mini-table wi-neighbors-table">
        <thead><tr><th>${L('Rk', '排名')}</th><th>${L('Player', '球员')}</th><th class="r">PSI</th><th class="r">${L('Abil', '实力')}</th><th class="r">${L('Hon', '荣誉')}</th></tr></thead>
        <tbody>
          ${(() => {
            const customRowHtml = `<tr style="background:var(--accent-soft);font-weight:700">
              <td class="num" style="color:var(--accent)">#${res.estRank}</td>
              <td style="color:var(--accent)">★ ${esc(wi.name)}</td>
              <td class="r num" style="color:var(--accent)">${res.psi.toFixed(2)}</td>
              <td class="r num">${res.abIdx.toFixed(1)}</td>
              <td class="r num">${res.hnIdx.toFixed(1)}</td>
            </tr>`;
            let inserted = false;
            const out = [];
            for (const p of res.neighbors) {
              if (!inserted && p._rank >= res.estRank) {
                out.push(customRowHtml);
                inserted = true;
              }
              const shifted = p._rank >= res.estRank;
              const dispRk = shifted ? p._rank + 1 : p._rank;
              const shiftTag = shifted ? ' <span class="rank-shift-dn" title="' + esc(L('Displaced down 1 spot by custom entry', '因自定义球员插入顺延 1 位')) + '">↓1</span>' : '';
              out.push(`<tr>
                <td class="num">#${dispRk}${shiftTag}</td>
                <td><span class="player-row-flex" style="display:inline-flex">${renderAvatarHtml(p, { size: 'xs' })}<span>${esc(playerDisplayName(p))}</span></span></td>
                <td class="r num">${p._psi.toFixed(2)}</td>
                <td class="r num">${p._ab.toFixed(1)}</td>
                <td class="r num">${p._hn.toFixed(1)}</td>
              </tr>`);
            }
            if (!inserted) out.push(customRowHtml);
            return out.join('');
          })()}
        </tbody>
      </table>
      </div>
    </div>
  `;

  document.getElementById('btn-wi-share')?.addEventListener('click', () => {
    if (cb.shareWhatIfCard) cb.shareWhatIfCard(wi, res, baseP);
  });
}
