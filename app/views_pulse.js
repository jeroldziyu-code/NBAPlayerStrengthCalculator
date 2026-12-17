/* Pillar 2: LIVE — Daily Briefing (Scoreboard, Overnight Movers, MVP & Passing), Awards Race & Season Watch */

import { FRANCHISE_ZH, L, isZh, playerDisplayName } from './i18n.js';
import { renderAvatarHtml } from './headshots.js';
import { renderTeamLogoHtml } from './teamLogos.js';
import { renderMoversDrawerHTML } from './views_extra.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function teamDisp(tm, fallbackName) {
  if (isZh() && FRANCHISE_ZH[tm]) return `${tm} · ${FRANCHISE_ZH[tm]}`;
  return fallbackName ? `${tm} · ${fallbackName}` : tm;
}

export function renderPulseView(container, state, cb) {
  const pulse = state.data?.pulse || state.pulse;
  if (!pulse) {
    container.innerHTML = `<div class="sheet">${L('Live pulse data unavailable.', '实时赛季脉搏数据暂不可用。')}</div>`;
    return;
  }

  // Canonical v3.0 Pillar 2 tabs: 'briefing' | 'awards' | 'watch' (also accepts legacy 'overview'|'title'|'milestones')
  const rawTab = state.pillarTab?.live || state.pulseTab || 'briefing';
  const tab = rawTab === 'overview' ? 'briefing'
    : (rawTab === 'title' || rawTab === 'milestones' ? 'watch' : rawTab);
  const watchMode = rawTab === 'title' ? 'title'
    : rawTab === 'milestones' ? 'milestones'
    : (state.liveWatchMode || 'milestones');

  const mvp1 = pulse.mvp_ladder?.[0];
  const fav1 = pulse.title_equity?.[0];
  const closeMs = pulse.milestones?.[0];

  const openPlayer = (pid, ptab = 'overview') => {
    if (cb.openPlayer) cb.openPlayer(pid, ptab);
    else if (cb.openScout) cb.openScout(pid);
  };
  const openCompare = (a, b) => {
    if (cb.openCompare) cb.openCompare(a, b);
    else window.location.hash = `#v=compare&a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`;
  };

  const kpiHtml = `
    <div class="kpi-strip">
      <div class="kpi-cell">
        <div class="kpi-k">${L(`${pulse.season_label} LIVE FINALS`, `${pulse.season_label} 已完赛场次`)}</div>
        <div class="kpi-v num">${pulse.completed_games || 0}</div>
        <div class="kpi-s num">${L('Through', '截至')} ${esc(pulse.latest_game_date || '—')} · ${pulse.n_sims}× MC</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-k">${L('LIVE MVP FRONTRUNNER', '实时 MVP 领跑者')}</div>
        <div style="display:flex;align-items:center;gap:9px;margin-top:3px;cursor:pointer" ${mvp1 ? `data-open-pid="${esc(mvp1.id)}"` : ''}>
          ${mvp1 ? renderAvatarHtml(mvp1, { size: 'sm', accent: 'blue', priority: true }) : ''}
          <div style="min-width:0">
            <div class="kpi-v" style="color:var(--blue);font-size:24px;line-height:1.05">${esc(mvp1 ? playerDisplayName(mvp1.n) : '—')}</div>
            <div class="kpi-s num">${mvp1 ? `${mvp1.tm} · ${mvp1.ppg}p / ${mvp1.rpg}r / ${mvp1.apg}a · RS Z +${mvp1.rs_z.toFixed(2)}` : ''}</div>
          </div>
        </div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-k">${L('TITLE FAVORITE (500× MC)', '夺冠头号热门 (500季)')}</div>
        <div class="kpi-v" style="color:var(--red);font-size:26px;display:flex;align-items:center;gap:7px">${fav1 ? renderTeamLogoHtml(fav1.tm, { size: 'md' }) : ''}<span>${esc(fav1 ? `${fav1.tm} · ${fav1.title_pct.toFixed(1)}%` : '—')}</span></div>
        <div class="kpi-s num">${fav1 ? `${L('Proj.', '预计')} ${fav1.avg_wins.toFixed(1)}W · Net ${fav1.net_rtg >= 0 ? '+' : ''}${fav1.net_rtg.toFixed(1)}` : ''}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-k">${L('NEXT ALL-TIME PASSING', '最快历史超越预警')}</div>
        <div style="display:flex;align-items:center;gap:9px;margin-top:3px;cursor:pointer" ${closeMs ? `data-open-pid="${esc(closeMs.id)}"` : ''}>
          ${closeMs ? renderAvatarHtml(closeMs, { size: 'sm', accent: 'gold', priority: true }) : ''}
          <div style="min-width:0">
            <div class="kpi-v" style="color:var(--gold-text);font-size:22px;line-height:1.05">${esc(closeMs ? playerDisplayName(closeMs.n) : '—')}</div>
            <div class="kpi-s num">${closeMs ? `#${closeMs.rank} → #${closeMs.next_rank} ${esc(playerDisplayName(closeMs.next_n))} (-${closeMs.gap_psi.toFixed(2)} PSI)` : ''}</div>
          </div>
        </div>
      </div>
    </div>
  `;

  let bodyHtml = '';

  if (tab === 'briefing') {
    bodyHtml = `
      <div class="grid-12-8" style="margin-bottom:18px">
        <div class="sheet sheet-blue">
          <div class="sheet-head">
            <h3>${L('Live 2026–27 MVP Race (Top 10)', '2026–27 实时 MVP 阶梯榜（前 10）')}</h3>
            <span class="sheet-sub">${L('RS Z + Team Strength + Availability', '常规赛 Z 值 + 球队战力 + 出勤')}</span>
          </div>
          <div class="table-scroll">
            <table class="ed-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>${L('Player', '球星')}</th>
                  <th class="hide-mb">${L('Tm', '队')}</th>
                  <th class="r">${L('PPG / RPG / APG', '得分/板/助')}</th>
                  <th class="r hide-mb">rTS%</th>
                  <th class="r">RS Z</th>
                  <th class="r">${L('Score', '综合')}</th>
                </tr>
              </thead>
              <tbody>
                ${(pulse.mvp_ladder || []).slice(0, 10).map((r, i) => `
                  <tr data-open-pid="${esc(r.id)}" style="cursor:pointer">
                    <td class="num"><strong>#${i + 1}</strong></td>
                    <td><span class="lab-player-flex">${renderAvatarHtml(r, { size: 'sm', priority: i < 5 })}<span><strong>${esc(playerDisplayName(r.n))}</strong> <span class="pill">#${r.rank}</span> <span class="pill show-mb-inline team-pill-inline">${renderTeamLogoHtml(r.tm, { size: 'xs' })}${esc(r.tm)}</span></span></span></td>
                    <td class="num hide-mb"><span class="team-pill-inline">${renderTeamLogoHtml(r.tm, { size: 'xs' })}${esc(r.tm)}</span></td>
                    <td class="r num">${r.ppg.toFixed(1)}/${r.rpg.toFixed(1)}/${r.apg.toFixed(1)}</td>
                    <td class="r num hide-mb" style="color:${r.rts >= 0 ? 'var(--green)' : 'var(--red)'}">${r.rts >= 0 ? '+' : ''}${r.rts.toFixed(1)}%</td>
                    <td class="r num"><strong>+${r.rs_z.toFixed(2)}</strong></td>
                    <td class="r num" style="color:var(--blue);font-weight:700">${r.score.toFixed(2)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:18px">
          <div class="sheet sheet-red">
            <div class="sheet-head">
              <h3>${L('Championship Equity Top 10', '总冠军概率榜（前 10 强）')}</h3>
              <span class="sheet-sub">${pulse.n_sims}× ${L('Precomputed', '预计算')}</span>
            </div>
            <div class="table-scroll">
              <table class="ed-table">
                <thead>
                  <tr>
                    <th>${L('Team', '球队')}</th>
                    <th class="r">${L('Proj W', '均胜')}</th>
                    <th class="r">${L('Net', '净效率')}</th>
                    <th class="r">${L('Title %', '夺冠率')}</th>
                  </tr>
                </thead>
                <tbody>
                  ${(pulse.title_equity || []).slice(0, 10).map((t) => {
                    const barW = Math.min(100, t.title_pct * 2.5);
                    return `
                      <tr>
                        <td><span class="team-pill-inline">${renderTeamLogoHtml(t.tm, { size: 'sm' })}<strong>${esc(t.tm)}</strong> <span class="pill ${t.conf === 'W' ? 'pill-red' : 'pill-blue'}">${t.conf}</span></span></td>
                        <td class="r num">${t.avg_wins.toFixed(1)}</td>
                        <td class="r num" style="color:${t.net_rtg >= 0 ? 'var(--green)' : 'var(--red)'}">${t.net_rtg >= 0 ? '+' : ''}${t.net_rtg.toFixed(1)}</td>
                        <td class="r num">
                          <span class="bar-track" style="width:54px;margin-right:6px"><span class="bar-fill is-red" style="width:${barW.toFixed(0)}%"></span></span>
                          <strong>${t.title_pct.toFixed(1)}%</strong>
                        </td>
                      </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div class="sheet sheet-gold">
            <div class="sheet-head">
              <h3>${L('All-Time Passing Watch', '历史总榜超越预警')}</h3>
              <span class="sheet-sub">${L('Active Stars Closing In', '现役球星冲刺')}</span>
            </div>
            ${(pulse.milestones || []).slice(0, 5).map((m) => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--surface-alt);cursor:pointer" data-open-pid="${esc(m.id)}" data-open-ptab="twins">
                <div style="display:flex;align-items:center;gap:8px;min-width:0">
                  ${renderAvatarHtml(m, { size: 'sm', accent: 'gold' })}
                  <div style="min-width:0">
                    <div><strong class="num" style="color:var(--blue)">#${m.rank}</strong> <strong>${esc(playerDisplayName(m.n))}</strong> <span class="sheet-sub">(${m.psi.toFixed(2)})</span></div>
                    <div style="font-size:12px;color:var(--muted)">${L('Chasing', '紧追')} <strong>#${m.next_rank} ${esc(playerDisplayName(m.next_n))}</strong> (${m.next_psi.toFixed(2)})</div>
                  </div>
                </div>
                <span class="pill pill-gold num">-${m.gap_psi.toFixed(2)} PSI</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="grid-2" style="margin-top:4px">
        <div class="sheet sheet-ink">
          <div class="sheet-head">
            <h3>${L('Daily NBA Scoreboard & Schedule', 'NBA 每日官方赛果与赛程')}</h3>
            <span class="sheet-sub">${L('Auto-Synced from Official NBA Feed', '官方数据自动同步')}</span>
          </div>
          <div id="live-briefing-scoreboard"></div>
        </div>
        <div class="sheet sheet-blue">
          <div class="sheet-head">
            <h3>${L('Overnight All-Time Rank Movers', '昨夜全历史排名实时变动榜')}</h3>
            <span class="sheet-sub">${L('Active Game-Night & Season-to-Date Shifts', '昨夜单日与本季累计升降')}</span>
          </div>
          <div id="live-briefing-movers"></div>
        </div>
      </div>
    `;
  } else if (tab === 'awards') {
    const renderLadder = (title, accent, rows, metricLbl, metricFn) => `
      <div class="sheet ${accent}">
        <div class="sheet-head">
          <h3>${title}</h3>
          <span class="sheet-sub">${L(`${pulse.season_label} Live Race`, `${pulse.season_label} 实时榜`)}</span>
        </div>
        <div class="table-scroll">
          <table class="ed-table">
            <thead>
              <tr><th>#</th><th>${L('Player', '球员')}</th><th>${L('Tm', '队')}</th><th class="r">${L('PPG/RPG/APG', '得分/板/助')}</th><th class="r">${metricLbl}</th><th class="r">${L('Index', '评分')}</th></tr>
            </thead>
            <tbody>
              ${rows.map((r, idx) => `
                <tr data-open-pid="${esc(r.id)}" style="cursor:pointer">
                  <td class="num"><strong>#${idx + 1}</strong></td>
                  <td><span class="lab-player-flex">${renderAvatarHtml(r, { size: 'sm' })}<strong>${esc(playerDisplayName(r.n))}</strong></span></td>
                  <td class="num"><span class="team-pill-inline">${renderTeamLogoHtml(r.tm, { size: 'xs' })}${esc(r.tm)}</span></td>
                  <td class="r num">${r.ppg.toFixed(1)}/${r.rpg.toFixed(1)}/${r.apg.toFixed(1)}</td>
                  <td class="r num">${metricFn(r)}</td>
                  <td class="r num" style="font-weight:700;color:var(--blue)">${r.score.toFixed(2)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const allNbaGroups = [1, 2, 3].map((tmIdx) => ({
      tmIdx,
      rows: (pulse.all_nba || []).filter((x) => x.team === tmIdx),
    }));

    bodyHtml = `
      <div class="grid-3" style="margin-bottom:18px">
        ${allNbaGroups.map((g) => `
          <div class="sheet ${g.tmIdx === 1 ? 'sheet-gold' : g.tmIdx === 2 ? 'sheet-blue' : 'sheet-ink'}">
            <div class="sheet-head">
              <h3>${g.tmIdx === 1 ? L('All-NBA 1st Team', '最佳阵容一阵') : g.tmIdx === 2 ? L('All-NBA 2nd Team', '最佳阵容二阵') : L('All-NBA 3rd Team', '最佳阵容三阵')}</h3>
              <span class="sheet-sub">${L('Positionless', '无位置限制')}</span>
            </div>
            ${g.rows.map((r, i) => `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid var(--surface-alt);cursor:pointer" data-open-pid="${esc(r.id)}">
                <div class="lab-player-flex">
                  <span class="num" style="color:var(--subtle)">${(g.tmIdx - 1) * 5 + i + 1}.</span>
                  ${renderAvatarHtml(r, { size: 'sm', accent: g.tmIdx === 1 ? 'gold' : g.tmIdx === 2 ? 'blue' : '' })}
                  <span><strong>${esc(playerDisplayName(r.n))}</strong> <span class="pill team-pill-inline" style="margin-left:3px">${renderTeamLogoHtml(r.tm, { size: 'xs' })}${esc(r.tm)}</span></span>
                </div>
                <span class="num" style="font-size:12px;color:var(--blue);font-weight:700">RS Z +${r.rs_z.toFixed(2)}</span>
              </div>
            `).join('')}
          </div>
        `).join('')}
      </div>
      <div class="grid-2">
        ${renderLadder(L('Live DPOY Ladder', '实时最佳防守球员 (DPOY)'), 'sheet-blue', pulse.dpoy_ladder || [], L('Def SD', '防守SD'), (r) => `+${(r.def_sd || 0).toFixed(2)}`)}
        ${renderLadder(L('Live 6th Man of Year (6MOY)', '实时最佳第六人 (6MOY)'), 'sheet-red', pulse.smoy_ladder || [], 'RS Z', (r) => `${r.rs_z >= 0 ? '+' : ''}${r.rs_z.toFixed(2)}`)}
      </div>
    `;
  } else {
    // Watch tab: toggles cleanly between All-Time Passing Watch & Full 30-Team Title Equity
    bodyHtml = `
      <div class="subtabs" style="margin-bottom:14px">
        <button type="button" class="subtab ${watchMode === 'milestones' ? 'active' : ''}" data-wmode="milestones">${L('All-Time Passing Watch', '历史总榜超越预警')}</button>
        <button type="button" class="subtab ${watchMode === 'title' ? 'active' : ''}" data-wmode="title">${L('30-Team Title Equity (500× MC)', '全联盟 30 队夺冠概率')}</button>
      </div>
      ${watchMode === 'title' ? `
        <div class="sheet sheet-ink">
          <div class="sheet-head">
            <h3>${L('All 30 Teams — 2026–27 Precomputed 500-Season Playoff & Title Equity', '全联盟 30 队 — 2026–27 赛季 500 轮预计算季后赛与夺冠概率')}</h3>
            <span class="sheet-sub">${L('Live 8-Man Roster Net Rating + 16-Team Best-of-7 Monte Carlo', '实时 8 人轮换净效率 + 16 强七场四胜制蒙特卡洛')}</span>
          </div>
          <div class="table-scroll">
            <table class="ed-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>${L('Team', '球队')}</th>
                  <th>${L('Conf', '分区')}</th>
                  <th>${L('Core Duo', '核心双星')}</th>
                  <th class="r">${L('Off', '进攻')}</th>
                  <th class="r">${L('Def', '防守')}</th>
                  <th class="r">${L('Net', '净效率')}</th>
                  <th class="r">${L('Proj W', '均胜')}</th>
                  <th class="r">${L('Playoffs', '季后赛')}</th>
                  <th class="r">${L('Conf F', '分决')}</th>
                  <th class="r">${L('Finals', '总决')}</th>
                  <th class="r">${L('Title %', '夺冠率')}</th>
                </tr>
              </thead>
              <tbody>
                ${(pulse.title_equity || []).map((t, idx) => `
                  <tr>
                    <td class="num"><strong>#${idx + 1}</strong></td>
                    <td><span class="team-pill-inline">${renderTeamLogoHtml(t.tm, { size: 'sm' })}<strong>${esc(teamDisp(t.tm, t.name))}</strong></span></td>
                    <td><span class="pill ${t.conf === 'W' ? 'pill-red' : 'pill-blue'}">${t.conf === 'W' ? L('West', '西') : L('East', '东')}</span></td>
                    <td style="font-size:12px;color:var(--muted)"><span style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap">${(t.stars || []).map((s) => `<span class="lab-player-flex" style="gap:5px;cursor:pointer" data-open-pid="${esc(s.id)}">${renderAvatarHtml(s, { size: 'xs' })}<span style="text-decoration:underline dotted">${esc(playerDisplayName(s.n))}</span></span>`).join('')}</span></td>
                    <td class="r num">${t.off_rtg.toFixed(1)}</td>
                    <td class="r num">${t.def_rtg.toFixed(1)}</td>
                    <td class="r num" style="color:${t.net_rtg >= 0 ? 'var(--green)' : 'var(--red)'};font-weight:700">${t.net_rtg >= 0 ? '+' : ''}${t.net_rtg.toFixed(1)}</td>
                    <td class="r num"><strong>${t.avg_wins.toFixed(1)}</strong></td>
                    <td class="r num">${t.playoff_pct.toFixed(0)}%</td>
                    <td class="r num">${t.conf_finals_pct.toFixed(1)}%</td>
                    <td class="r num">${t.finals_pct.toFixed(1)}%</td>
                    <td class="r num" style="color:${t.title_pct >= 10 ? 'var(--red)' : 'var(--ink)'};font-weight:800">${t.title_pct.toFixed(1)}%</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : `
        <div class="sheet sheet-gold">
          <div class="sheet-head">
            <h3>${L('All-Time PSI Passing & Milestone Tracker (Top 120 Active Stars)', '现役球星历史总榜超越追踪（历史前 120）')}</h3>
            <span class="sheet-sub">${L('Sorted by smallest PSI gap to the legend directly ahead', '按与前一名历史名宿的 PSI 分差升序排列')}</span>
          </div>
          <div class="table-scroll">
            <table class="ed-table">
              <thead>
                <tr>
                  <th>${L('Active Star', '现役球星')}</th>
                  <th class="r">${L('Current Rank', '当前排名')}</th>
                  <th class="r">${L('Current PSI', '当前 PSI')}</th>
                  <th>${L('Next Legend Ahead', '即将超越名宿')}</th>
                  <th class="r">${L('Target PSI', '目标 PSI')}</th>
                  <th class="r">${L('Gap', '分差')}</th>
                  <th class="r">${L('Live PPG / RS Z', '本季得分/Z')}</th>
                  <th class="r">${L('Actions', '操作')}</th>
                </tr>
              </thead>
              <tbody>
                ${(pulse.milestones || []).map((m) => `
                  <tr>
                    <td><span class="lab-player-flex" style="cursor:pointer" data-open-pid="${esc(m.id)}">${renderAvatarHtml(m, { size: 'sm' })}<span><strong>${esc(playerDisplayName(m.n))}</strong> <span class="pill team-pill-inline">${renderTeamLogoHtml(m.tm, { size: 'xs' })}${esc(m.tm)}</span></span></span></td>
                    <td class="r num"><strong>#${m.rank}</strong></td>
                    <td class="r num">${m.psi.toFixed(2)}</td>
                    <td><span class="lab-player-flex" style="cursor:pointer" data-open-pid="${esc(m.next_id)}">${renderAvatarHtml({ id: m.next_id, nid: m.next_nid }, { size: 'sm' })}<span><strong class="num">#${m.next_rank}</strong> ${esc(playerDisplayName(m.next_n))}</span></span></td>
                    <td class="r num">${m.next_psi.toFixed(2)}</td>
                    <td class="r num"><span class="pill pill-gold">-${m.gap_psi.toFixed(2)}</span></td>
                    <td class="r num">${m.live_ppg.toFixed(1)} · ${m.live_rs_z >= 0 ? '+' : ''}${m.live_rs_z.toFixed(2)}</td>
                    <td class="r">
                      <button type="button" class="lab-btn lab-btn-sm" data-open-pid="${esc(m.id)}" data-open-ptab="twins">${L('Forecast', '推演')}</button>
                      <button type="button" class="lab-btn lab-btn-sm lab-btn-ghost" data-h2h-a="${esc(m.id)}" data-h2h-b="${esc(m.next_id)}">${L('1v1 VS →', '对比 →')}</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `}
    `;
  }

  container.innerHTML = `
    <div class="ed-hero">
      <div>
        <div class="ed-kicker">${L(`${pulse.season_label} REAL-TIME NBA COMMAND CENTER`, `${pulse.season_label} 实时 NBA 赛季情报中枢`)}</div>
        <h1 class="ed-title">${L('Live Season Pulse & Title Oracle', '实时赛季脉搏与夺冠预测')}</h1>
        <p class="ed-lead">${L(
          'Automated 2-hour live scoreboard, overnight rank movers, MVP/DPOY/All-NBA ladders, 500-season championship equity, and All-Time passing alerts.',
          '每 2 小时自动同步的每日官方赛果、昨夜排名变动、MVP/DPOY/最佳阵容实时竞争、500 季夺冠概率测算与历史总榜超越预警。'
        )}</p>
      </div>
      <div class="ed-actions">
        <button type="button" class="lab-btn lab-btn-red" id="btn-launch-draft-pk">🏀 ${L('Spin-Draft PK →', '转盘选秀 PK →')}</button>
        <button type="button" class="lab-btn lab-btn-primary" id="btn-pulse-poster">${L('Morning Pulse Poster', '生成早报海报')}</button>
      </div>
    </div>

    ${kpiHtml}
    ${bodyHtml}
  `;

  if (tab === 'briefing') {
    const sbEl = document.getElementById('live-briefing-scoreboard');
    const st = state.liveStatus || state.db?.meta?.live;
    if (sbEl && st) {
      const upcoming = st.upcoming_games || [];
      const finals = st.recent_finals || [];
      const inProg = st.in_progress_games || 0;
      const renderPill = (g, isLive = false) => `
        <span class="game-pill ${isLive ? 'in-progress' : ''}">
          <strong class="num">${esc(g.matchup)}</strong>
          <span class="game-pill-st">${esc(g.status)}${g.label ? ' · ' + esc(g.label) : ''}</span>
          <span class="game-pill-st">${esc(String(g.date || '').slice(5))}</span>
        </span>`;
      sbEl.innerHTML = `
        <div class="games-section-grid">
          <div>
            <div class="games-col-title">${L(`In Progress & Upcoming (${inProg} live)`, `进行中与即将开打（${inProg} 场进行中）`)}</div>
            <div class="games-pill-list">
              ${upcoming.length ? upcoming.map((g) => renderPill(g, Boolean(g.live))).join('') : `<span class="brand-meta">${L('No upcoming games scheduled', '暂无赛程')}</span>`}
            </div>
          </div>
          <div>
            <div class="games-col-title">${L('Latest Finalized Games', '已纳入排名的最新完赛')}</div>
            <div class="games-pill-list">
              ${finals.length ? finals.map((g) => renderPill(g, false)).join('') : `<span class="brand-meta">${L('No finalized games yet', '暂无完赛记录')}</span>`}
            </div>
          </div>
        </div>
      `;
    } else if (sbEl) {
      sbEl.innerHTML = `<div class="sheet-sub" style="padding:14px 0">${L('Syncing official NBA scoreboard…', '正在加载官方 NBA 赛果…')}</div>`;
    }
    const mvEl = document.getElementById('live-briefing-movers');
    if (mvEl && state.byId) {
      const paintMovers = () => {
        mvEl.innerHTML = renderMoversDrawerHTML(
          state.rankHistory,
          state.byId,
          state.moversMode || 'latest',
          Boolean(state.moversIncludeRetired)
        );
        mvEl.querySelectorAll('.mover-mode-btn').forEach((btn) =>
          btn.addEventListener('click', () => {
            state.moversMode = btn.dataset.mmode;
            paintMovers();
          })
        );
        mvEl.querySelector('#btn-mover-hist-toggle')?.addEventListener('click', () => {
          state.moversIncludeRetired = !state.moversIncludeRetired;
          paintMovers();
        });
        mvEl.querySelectorAll('.mover-row').forEach((row) =>
          row.addEventListener('click', () => openPlayer(row.dataset.pid, 'overview'))
        );
      };
      paintMovers();
    }
  }

  container.querySelectorAll('[data-wmode]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.liveWatchMode = btn.dataset.wmode;
      cb.rerender();
    })
  );
  container.querySelectorAll('[data-open-pid]').forEach((el) =>
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-h2h-a]')) return;
      openPlayer(el.dataset.openPid, el.dataset.openPtab || 'overview');
    })
  );
  container.querySelectorAll('[data-h2h-a]').forEach((btn) =>
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openCompare(btn.dataset.h2hA, btn.dataset.h2hB);
    })
  );
  document.getElementById('btn-pulse-poster')?.addEventListener('click', () => cb.sharePulsePoster?.());
  document.getElementById('btn-launch-draft-pk')?.addEventListener('click', () => cb.openDraftArena?.());
}
