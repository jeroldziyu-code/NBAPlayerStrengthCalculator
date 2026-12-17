/* Unified Modern & Historical NBA/ABA Team Logo Registry & Era-Aware Renderer (v4.1)
 *
 * All 126 verified team logos are self-hosted same-origin under `app/assets/logos/`:
 *  - 30 crisp official NBA CDN SVGs (`OKC.svg`, `LAL.svg`, `MEM.svg`, `BKN.svg`, ...)
 *  - 68 historical / relocated / defunct NBA & ABA franchise logos (`SEA.png`, `VAN.png`,
 *    `NJN.png`, `CHH.png`, `NOH.png`, `NOJ.png`, `WSB.png`, `BAL.png`, `MNL.png`, `SYR.png`,
 *    `BUF.png`, `SDC.png`, `PHW.png`, `SFW.png`, `KCK.png`, `CIN.png`, `ROC.png`, `STL.png`,
 *    `FTW.png`, `SDR.png`, `NYA.png`, `INA.png`, `DNA.png`, `SAA.png`, `KEN.png`, `SSL.png`, ...)
 *  - 28 iconic throwback era logos (`TOR_CLASSIC`, `CHA_BOBCATS`, `DEN_RAINBOW`, `UTA_MOUNTAIN`,
 *    `PHX_SUNBURST`, `HOU_CLASSIC`, `ORL_CLASSIC`, `PHI_IVERSON`, `DET_BADBOYS`, `DET_TEAL`, ...)
 *
 * Zero external network dependency, 100% Mainland China & offline PWA instant, 100% CORS/Canvas safe,
 * and strictly CSP-compliant (zero inline event handlers).
 */

import { isZh } from './i18n.js';

// Verified self-hosted files in app/assets/logos/
export const TEAM_LOGO_FILES = {
  ANA: 'ANA.png', ATL: 'ATL.svg', ATL_PACMAN: 'ATL_PACMAN.png', BAL: 'BAL.png',
  BKN: 'BKN.svg', BLB: 'BLB.png', BOS: 'BOS.svg', BRK: 'BKN.svg', BUF: 'BUF.png',
  CAP: 'CAP.png', CAR: 'CAR.png', CHA: 'CHA.svg', CHA_BOBCATS: 'CHA_BOBCATS.png',
  CHH: 'CHH.png', CHI: 'CHI.svg', CHO: 'CHA.svg', CHP: 'CHP.png', CHS: 'CHS.png',
  CHZ: 'CHZ.png', CIN: 'CIN.png', CLE: 'CLE.svg', CLE_90S: 'CLE_90S.png',
  CLE_LEBRON1: 'CLE_LEBRON1.png', CLR: 'CLR.png', DAL: 'DAL.svg', DAL_CLASSIC: 'DAL_CLASSIC.png',
  DEN: 'DEN.svg', DEN_RAINBOW: 'DEN_RAINBOW.png', DET: 'DET.svg', DET_BADBOYS: 'DET_BADBOYS.png',
  DET_TEAL: 'DET_TEAL.png', DLC: 'DLC.png', DNA: 'DNA.png', DNN: 'DNN.png', DNR: 'DNR.png',
  FLO: 'FLO.png', FTW: 'FTW.png', GSW: 'GSW.svg', GSW_RUN_TMC: 'GSW_RUN_TMC.png',
  GSW_WE_BELIEVE: 'GSW_WE_BELIEVE.png', HOU: 'HOU.svg', HOU_CLASSIC: 'HOU_CLASSIC.png',
  HOU_PINSTRIPE: 'HOU_PINSTRIPE.png', HSM: 'HSM.png', INA: 'INA.png', IND: 'IND.svg',
  IND_FLOJO: 'IND_FLOJO.png', KCK: 'KCK.png', KCO: 'KCO.png', KEN: 'KEN.png',
  LAC: 'LAC.svg', LAL: 'LAL.svg', LAL_SHOWTIME: 'LAL_SHOWTIME.png', LAS: 'LAS.png',
  MEM: 'MEM.svg', MIA: 'MIA.svg', MIA_CLASSIC: 'MIA_CLASSIC.png', MIL: 'MIL.svg',
  MIL_PURPLE: 'MIL_PURPLE.png', MIN: 'MIN.svg', MIN_KG: 'MIN_KG.png', MLH: 'MLH.png',
  MMF: 'MMF.png', MMP: 'MMP.png', MMS: 'MMS.png', MMT: 'MMT.png', MNL: 'MNL.png',
  MNM: 'MNM.png', MNP: 'MNP.png', NJA: 'NJA.png', NJN: 'NJN.png', NJN_CLASSIC: 'NJN_CLASSIC.png',
  NOB: 'NOB.png', NOH: 'NOH.png', NOJ: 'NOJ.png', NOK: 'NOK.png', NOP: 'NOP.svg',
  NYA: 'NYA.png', NYK: 'NYK.svg', NYK_90S: 'NYK_90S.png', NYN: 'NYN.png', OAK: 'OAK.png',
  OKC: 'OKC.svg', ORL: 'ORL.svg', ORL_CLASSIC: 'ORL_CLASSIC.png', PHI: 'PHI.svg',
  PHI_IVERSON: 'PHI_IVERSON.png', PHO: 'PHX.svg', PHW: 'PHW.png', PHX: 'PHX.svg',
  PHX_SUNBURST: 'PHX_SUNBURST.png', POR: 'POR.svg', PRO: 'PRO.png', PTC: 'PTC.png',
  PTP: 'PTP.png', ROC: 'ROC.png', SAA: 'SAA.png', SAC: 'SAC.svg', SAC_CLASSIC: 'SAC_CLASSIC.png',
  SAS: 'SAS.svg', SAS_FIESTA: 'SAS_FIESTA.png', SDA: 'SDA.png', SDC: 'SDC.png',
  SDR: 'SDR.png', SDS: 'SDS.png', SEA: 'SEA.png', SEA_79: 'SEA_79.png', SEA_96: 'SEA_96.png',
  SFW: 'SFW.png', SSL: 'SSL.png', STB: 'STB.png', STL: 'STL.png', SYR: 'SYR.png',
  TEX: 'TEX.png', TOR: 'TOR.svg', TOR_CLASSIC: 'TOR_CLASSIC.png', TRH: 'TRH.png',
  TRI: 'TRI.png', UTA: 'UTA.svg', UTA_MOUNTAIN: 'UTA_MOUNTAIN.png', UTS: 'UTS.png',
  VAN: 'VAN.png', VIR: 'VIR.png', WAS: 'WAS.svg', WSA: 'WSA.png', WSB: 'WSB.png',
};

// Historical predecessor identities shown alongside modern franchise emblems (e.g. Thunder + SuperSonics!)
export const FRANCHISE_HISTORICAL_LINEAGE = {
  OKC: [
    { key: 'OKC', code: 'OKC', en: 'Oklahoma City Thunder (2009–)', zh: '俄克拉荷马城雷霆 (2009–)' },
    { key: 'SEA', code: 'SEA', en: 'Seattle SuperSonics (1968–2008)', zh: '西雅图超音速 (1968–2008)' },
  ],
  MEM: [
    { key: 'MEM', code: 'MEM', en: 'Memphis Grizzlies (2002–)', zh: '孟菲斯灰熊 (2002–)' },
    { key: 'VAN', code: 'VAN', en: 'Vancouver Grizzlies (1996–2001)', zh: '温哥华灰熊 (1996–2001)' },
  ],
  BKN: [
    { key: 'BKN', code: 'BKN', en: 'Brooklyn Nets (2013–)', zh: '布鲁克林篮网 (2013–)' },
    { key: 'NJN', code: 'NJN', en: 'New Jersey Nets (1978–2012)', zh: '新泽西篮网 (1978–2012)' },
    { key: 'NYA', code: 'NYA', en: 'New York Nets (ABA 1969–77)', zh: '纽约篮网 (ABA 1969–77)' },
  ],
  CHA: [
    { key: 'CHA', code: 'CHA', en: 'Charlotte Hornets (2015–)', zh: '夏洛特黄蜂 (2015–)' },
    { key: 'CHA_BOBCATS', code: 'CHA', en: 'Charlotte Bobcats (2005–14)', zh: '夏洛特山猫 (2005–14)' },
    { key: 'CHH', code: 'CHH', en: 'Original Charlotte Hornets (1989–02)', zh: '初代夏洛特黄蜂 (1989–02)' },
  ],
  NOP: [
    { key: 'NOP', code: 'NOP', en: 'New Orleans Pelicans (2014–)', zh: '新奥尔良鹈鹕 (2014–)' },
    { key: 'NOH', code: 'NOH', en: 'New Orleans Hornets (2003–13)', zh: '新奥尔良黄蜂 (2003–13)' },
  ],
  WAS: [
    { key: 'WAS', code: 'WAS', en: 'Washington Wizards (1998–)', zh: '华盛顿奇才 (1998–)' },
    { key: 'WSB', code: 'WSB', en: 'Washington Bullets (1975–97)', zh: '华盛顿子弹 (1975–97)' },
    { key: 'BAL', code: 'BAL', en: 'Baltimore Bullets (1964–73)', zh: '巴尔的摩子弹 (1964–73)' },
  ],
  LAC: [
    { key: 'LAC', code: 'LAC', en: 'LA Clippers (1985–)', zh: '洛杉矶快船 (1985–)' },
    { key: 'SDC', code: 'SDC', en: 'San Diego Clippers (1979–84)', zh: '圣迭戈快船 (1979–84)' },
    { key: 'BUF', code: 'BUF', en: 'Buffalo Braves (1971–78)', zh: '布法罗勇敢者 (1971–78)' },
  ],
  LAL: [
    { key: 'LAL', code: 'LAL', en: 'Los Angeles Lakers (1961–)', zh: '洛杉矶湖人 (1961–)' },
    { key: 'MNL', code: 'MNL', en: 'Minneapolis Lakers (1949–60)', zh: '明尼阿波利斯湖人 (1949–60)' },
  ],
  PHI: [
    { key: 'PHI', code: 'PHI', en: 'Philadelphia 76ers (1964–)', zh: '费城 76 人 (1964–)' },
    { key: 'SYR', code: 'SYR', en: 'Syracuse Nationals (1950–63)', zh: '锡拉丘兹民族 (1950–63)' },
  ],
  GSW: [
    { key: 'GSW', code: 'GSW', en: 'Golden State Warriors (1972–)', zh: '金州勇士 (1972–)' },
    { key: 'SFW', code: 'SFW', en: 'San Francisco Warriors (1963–71)', zh: '旧金山勇士 (1963–71)' },
    { key: 'PHW', code: 'PHW', en: 'Philadelphia Warriors (1947–62)', zh: '费城勇士 (1947–62)' },
  ],
  SAC: [
    { key: 'SAC', code: 'SAC', en: 'Sacramento Kings (1986–)', zh: '萨克拉门托国王 (1986–)' },
    { key: 'KCK', code: 'KCK', en: 'Kansas City Kings (1973–85)', zh: '堪萨斯城国王 (1973–85)' },
    { key: 'CIN', code: 'CIN', en: 'Cincinnati Royals (1958–72)', zh: '辛辛那提皇家 (1958–72)' },
    { key: 'ROC', code: 'ROC', en: 'Rochester Royals (1949–57)', zh: '罗彻斯特皇家 (1949–57)' },
  ],
  ATL: [
    { key: 'ATL', code: 'ATL', en: 'Atlanta Hawks (1969–)', zh: '亚特兰大老鹰 (1969–)' },
    { key: 'STL', code: 'STL', en: 'St. Louis Hawks (1956–68)', zh: '圣路易斯老鹰 (1956–68)' },
    { key: 'MLH', code: 'MLH', en: 'Milwaukee / Tri-Cities Hawks (1950–55)', zh: '密尔沃基/三城黑鹰 (1950–55)' },
  ],
  DET: [
    { key: 'DET', code: 'DET', en: 'Detroit Pistons (1958–)', zh: '底特律活塞 (1958–)' },
    { key: 'FTW', code: 'FTW', en: 'Fort Wayne Pistons (1949–57)', zh: '韦恩堡活塞 (1949–57)' },
  ],
  HOU: [
    { key: 'HOU', code: 'HOU', en: 'Houston Rockets (1972–)', zh: '休斯顿火箭 (1972–)' },
    { key: 'SDR', code: 'SDR', en: 'San Diego Rockets (1968–71)', zh: '圣迭戈火箭 (1968–71)' },
  ],
  UTA: [
    { key: 'UTA', code: 'UTA', en: 'Utah Jazz (1980–)', zh: '犹他爵士 (1980–)' },
    { key: 'NOJ', code: 'NOJ', en: 'New Orleans Jazz (1975–79)', zh: '新奥尔良爵士 (1975–79)' },
  ],
  DEN: [
    { key: 'DEN', code: 'DEN', en: 'Denver Nuggets (1977–)', zh: '丹佛掘金 (1977–)' },
    { key: 'DEN_RAINBOW', code: 'DEN', en: 'Classic Rainbow Nuggets (1982–93)', zh: '经典彩虹掘金 (1982–93)' },
    { key: 'DNA', code: 'DNA', en: 'Denver Rockets / Nuggets (ABA)', zh: 'ABA 丹佛火箭/掘金 (1968–76)' },
  ],
  SAS: [
    { key: 'SAS', code: 'SAS', en: 'San Antonio Spurs (1977–)', zh: '圣安东尼奥马刺 (1977–)' },
    { key: 'SAA', code: 'SAA', en: 'ABA Spurs / Dallas Chaparrals (1968–76)', zh: 'ABA 马刺 / 达拉斯矮树丛 (1968–76)' },
  ],
  IND: [
    { key: 'IND', code: 'IND', en: 'Indiana Pacers (1977–)', zh: '印第安纳步行者 (1977–)' },
    { key: 'INA', code: 'INA', en: 'ABA Indiana Pacers (1968–76)', zh: 'ABA 印第安纳步行者 (1968–76)' },
  ],
  TOR: [
    { key: 'TOR', code: 'TOR', en: 'Toronto Raptors (2009–)', zh: '多伦多猛龙 (2009–)' },
    { key: 'TOR_CLASSIC', code: 'TOR', en: 'Classic Purple Dino Raptors (1996–08)', zh: '经典紫恐龙猛龙 (1996–08)' },
  ],
};

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanSingleCode(rawCode) {
  const s = String(rawCode || '').trim().toUpperCase();
  if (!s) return '';
  if (s.includes('/')) {
    const parts = s.split('/').map((x) => x.trim()).filter(Boolean);
    return parts[parts.length - 1] || '';
  }
  return s;
}

/**
 * Resolve the authentic historical identity `{ code, logoKey, en, zh }` for a franchise + exact year.
 * Example: `resolveEraIdentity('OKC', 1996)` -> `{ code: 'SEA', logoKey: 'SEA', en: 'Seattle SuperSonics', zh: '西雅图超音速' }`!
 */
export function resolveEraIdentity(rawCode, year = null) {
  const code = cleanSingleCode(rawCode);
  const yr = typeof year === 'number' && Number.isFinite(year) ? year : (/^\d{4}$/.test(String(year || '')) ? Number(year) : null);

  if (!code) return { code: '', logoKey: '', en: '', zh: '' };
  if (!yr) {
    return { code, logoKey: TEAM_LOGO_FILES[code] ? code : '', en: '', zh: '' };
  }

  // Relocated / Renamed Franchise Historical Identities
  if (code === 'OKC' || code === 'SEA') {
    if (yr <= 1995) return { code: 'SEA', logoKey: 'SEA_79', en: 'Seattle SuperSonics', zh: '西雅图超音速' };
    if (yr <= 2008) return { code: 'SEA', logoKey: 'SEA', en: 'Seattle SuperSonics', zh: '西雅图超音速' };
    return { code: 'OKC', logoKey: 'OKC', en: 'Oklahoma City Thunder', zh: '俄克拉荷马城雷霆' };
  }
  if (code === 'MEM' || code === 'VAN') {
    if (yr <= 2001) return { code: 'VAN', logoKey: 'VAN', en: 'Vancouver Grizzlies', zh: '温哥华灰熊' };
    return { code: 'MEM', logoKey: 'MEM', en: 'Memphis Grizzlies', zh: '孟菲斯灰熊' };
  }
  if (code === 'BKN' || code === 'BRK' || code === 'NJN' || code === 'NYN' || code === 'NYA' || code === 'NJA') {
    if (yr <= 1968) return { code: 'NJA', logoKey: 'NJA', en: 'New Jersey Americans', zh: '新泽西美洲人' };
    if (yr <= 1976) return { code: 'NYA', logoKey: 'NYA', en: 'New York Nets (ABA)', zh: '纽约篮网 (ABA)' };
    if (yr === 1977) return { code: 'NYN', logoKey: 'NYN', en: 'New York Nets', zh: '纽约篮网' };
    if (yr <= 2012) return { code: 'NJN', logoKey: 'NJN', en: 'New Jersey Nets', zh: '新泽西篮网' };
    return { code: 'BKN', logoKey: 'BKN', en: 'Brooklyn Nets', zh: '布鲁克林篮网' };
  }
  if (code === 'CHA' || code === 'CHO' || code === 'CHH') {
    if (yr <= 2002) return { code: 'CHH', logoKey: 'CHH', en: 'Charlotte Hornets (Classic)', zh: '初代夏洛特黄蜂' };
    if (yr <= 2014) return { code: 'CHA', logoKey: 'CHA_BOBCATS', en: 'Charlotte Bobcats', zh: '夏洛特山猫' };
    return { code: 'CHA', logoKey: 'CHA', en: 'Charlotte Hornets', zh: '夏洛特黄蜂' };
  }
  if (code === 'NOP' || code === 'NOH' || code === 'NOK') {
    if (yr === 2006 || yr === 2007) return { code: 'NOK', logoKey: 'NOK', en: 'NO/OKC Hornets', zh: '新奥尔良/俄城黄蜂' };
    if (yr <= 2013) return { code: 'NOH', logoKey: 'NOH', en: 'New Orleans Hornets', zh: '新奥尔良黄蜂' };
    return { code: 'NOP', logoKey: 'NOP', en: 'New Orleans Pelicans', zh: '新奥尔良鹈鹕' };
  }
  if (code === 'WAS' || code === 'WSB' || code === 'BAL' || code === 'CAP' || code === 'CHZ' || code === 'CHP') {
    if (yr <= 1962) return { code: 'CHP', logoKey: 'CHP', en: 'Chicago Packers', zh: '芝加哥包装工' };
    if (yr === 1963) return { code: 'CHZ', logoKey: 'CHZ', en: 'Chicago Zephyrs', zh: '芝加哥西风' };
    if (yr <= 1973) return { code: 'BAL', logoKey: 'BAL', en: 'Baltimore Bullets', zh: '巴尔的摩子弹' };
    if (yr === 1974) return { code: 'CAP', logoKey: 'CAP', en: 'Capital Bullets', zh: '首都子弹' };
    if (yr <= 1997) return { code: 'WSB', logoKey: 'WSB', en: 'Washington Bullets', zh: '华盛顿子弹' };
    return { code: 'WAS', logoKey: 'WAS', en: 'Washington Wizards', zh: '华盛顿奇才' };
  }
  if (code === 'LAC' || code === 'SDC' || code === 'BUF') {
    if (yr <= 1978) return { code: 'BUF', logoKey: 'BUF', en: 'Buffalo Braves', zh: '布法罗勇敢者' };
    if (yr <= 1984) return { code: 'SDC', logoKey: 'SDC', en: 'San Diego Clippers', zh: '圣迭戈快船' };
    return { code: 'LAC', logoKey: 'LAC', en: 'LA Clippers', zh: '洛杉矶快船' };
  }
  if (code === 'LAL' || code === 'MNL') {
    if (yr <= 1960) return { code: 'MNL', logoKey: 'MNL', en: 'Minneapolis Lakers', zh: '明尼阿波利斯湖人' };
    if (yr <= 2001) return { code: 'LAL', logoKey: 'LAL_SHOWTIME', en: 'Los Angeles Lakers', zh: '洛杉矶湖人' };
    return { code: 'LAL', logoKey: 'LAL', en: 'Los Angeles Lakers', zh: '洛杉矶湖人' };
  }
  if (code === 'PHI' || code === 'SYR') {
    if (yr <= 1963) return { code: 'SYR', logoKey: 'SYR', en: 'Syracuse Nationals', zh: '锡拉丘兹民族' };
    if (yr >= 1998 && yr <= 2009) return { code: 'PHI', logoKey: 'PHI_IVERSON', en: 'Philadelphia 76ers', zh: '费城 76 人' };
    return { code: 'PHI', logoKey: 'PHI', en: 'Philadelphia 76ers', zh: '费城 76 人' };
  }
  if (code === 'GSW' || code === 'SFW' || code === 'PHW') {
    if (yr <= 1962) return { code: 'PHW', logoKey: 'PHW', en: 'Philadelphia Warriors', zh: '费城勇士' };
    if (yr <= 1971) return { code: 'SFW', logoKey: 'SFW', en: 'San Francisco Warriors', zh: '旧金山勇士' };
    if (yr >= 1989 && yr <= 1997) return { code: 'GSW', logoKey: 'GSW_RUN_TMC', en: 'Golden State Warriors', zh: '金州勇士' };
    if (yr >= 1998 && yr <= 2010) return { code: 'GSW', logoKey: 'GSW_WE_BELIEVE', en: 'Golden State Warriors', zh: '金州勇士' };
    return { code: 'GSW', logoKey: 'GSW', en: 'Golden State Warriors', zh: '金州勇士' };
  }
  if (code === 'SAC' || code === 'KCK' || code === 'KCO' || code === 'CIN' || code === 'ROC') {
    if (yr <= 1957) return { code: 'ROC', logoKey: 'ROC', en: 'Rochester Royals', zh: '罗彻斯特皇家' };
    if (yr <= 1972) return { code: 'CIN', logoKey: 'CIN', en: 'Cincinnati Royals', zh: '辛辛那提皇家' };
    if (yr <= 1975) return { code: 'KCO', logoKey: 'KCO', en: 'KC-Omaha Kings', zh: '堪萨斯城-奥马哈国王' };
    if (yr <= 1985) return { code: 'KCK', logoKey: 'KCK', en: 'Kansas City Kings', zh: '堪萨斯城国王' };
    if (yr >= 1995 && yr <= 2016) return { code: 'SAC', logoKey: 'SAC_CLASSIC', en: 'Sacramento Kings', zh: '萨克拉门托国王' };
    return { code: 'SAC', logoKey: 'SAC', en: 'Sacramento Kings', zh: '萨克拉门托国王' };
  }
  if (code === 'ATL' || code === 'STL' || code === 'MLH' || code === 'TRI') {
    if (yr <= 1951) return { code: 'TRI', logoKey: 'TRI', en: 'Tri-Cities Blackhawks', zh: '三城黑鹰' };
    if (yr <= 1955) return { code: 'MLH', logoKey: 'MLH', en: 'Milwaukee Hawks', zh: '密尔沃基老鹰' };
    if (yr <= 1968) return { code: 'STL', logoKey: 'STL', en: 'St. Louis Hawks', zh: '圣路易斯老鹰' };
    if (yr <= 1995) return { code: 'ATL', logoKey: 'ATL_PACMAN', en: 'Atlanta Hawks', zh: '亚特兰大老鹰' };
    return { code: 'ATL', logoKey: 'ATL', en: 'Atlanta Hawks', zh: '亚特兰大老鹰' };
  }
  if (code === 'DET' || code === 'FTW') {
    if (yr <= 1957) return { code: 'FTW', logoKey: 'FTW', en: 'Fort Wayne Pistons', zh: '韦恩堡活塞' };
    if (yr >= 1980 && yr <= 1996) return { code: 'DET', logoKey: 'DET_BADBOYS', en: 'Detroit Pistons', zh: '底特律活塞' };
    if (yr >= 1997 && yr <= 2001) return { code: 'DET', logoKey: 'DET_TEAL', en: 'Detroit Pistons', zh: '底特律活塞' };
    return { code: 'DET', logoKey: 'DET', en: 'Detroit Pistons', zh: '底特律活塞' };
  }
  if (code === 'HOU' || code === 'SDR') {
    if (yr <= 1971) return { code: 'SDR', logoKey: 'SDR', en: 'San Diego Rockets', zh: '圣迭戈火箭' };
    if (yr <= 1995) return { code: 'HOU', logoKey: 'HOU_CLASSIC', en: 'Houston Rockets', zh: '休斯顿火箭' };
    if (yr <= 2003) return { code: 'HOU', logoKey: 'HOU_PINSTRIPE', en: 'Houston Rockets', zh: '休斯顿火箭' };
    return { code: 'HOU', logoKey: 'HOU', en: 'Houston Rockets', zh: '休斯顿火箭' };
  }
  if (code === 'UTA' || code === 'NOJ') {
    if (yr <= 1979) return { code: 'NOJ', logoKey: 'NOJ', en: 'New Orleans Jazz', zh: '新奥尔良爵士' };
    if (yr >= 1997 && yr <= 2004) return { code: 'UTA', logoKey: 'UTA_MOUNTAIN', en: 'Utah Jazz', zh: '犹他爵士' };
    return { code: 'UTA', logoKey: 'UTA', en: 'Utah Jazz', zh: '犹他爵士' };
  }
  if (code === 'DEN' || code === 'DNA' || code === 'DNR') {
    if (yr <= 1974) return { code: 'DNR', logoKey: 'DNR', en: 'Denver Rockets (ABA)', zh: '丹佛火箭 (ABA)' };
    if (yr <= 1976) return { code: 'DNA', logoKey: 'DNA', en: 'Denver Nuggets (ABA)', zh: '丹佛掘金 (ABA)' };
    if (yr >= 1982 && yr <= 1993) return { code: 'DEN', logoKey: 'DEN_RAINBOW', en: 'Denver Nuggets', zh: '丹佛掘金' };
    return { code: 'DEN', logoKey: 'DEN', en: 'Denver Nuggets', zh: '丹佛掘金' };
  }
  if (code === 'SAS' || code === 'SAA' || code === 'DLC' || code === 'TEX') {
    if (yr === 1971) return { code: 'TEX', logoKey: 'TEX', en: 'Texas Chaparrals', zh: '德克萨斯矮树丛' };
    if (yr <= 1973) return { code: 'DLC', logoKey: 'DLC', en: 'Dallas Chaparrals', zh: '达拉斯矮树丛' };
    if (yr <= 1976) return { code: 'SAA', logoKey: 'SAA', en: 'San Antonio Spurs (ABA)', zh: '圣安东尼奥马刺 (ABA)' };
    if (yr >= 1990 && yr <= 2002) return { code: 'SAS', logoKey: 'SAS_FIESTA', en: 'San Antonio Spurs', zh: '圣安东尼奥马刺' };
    return { code: 'SAS', logoKey: 'SAS', en: 'San Antonio Spurs', zh: '圣安东尼奥马刺' };
  }
  if (code === 'IND' || code === 'INA') {
    if (yr <= 1976) return { code: 'INA', logoKey: 'INA', en: 'Indiana Pacers (ABA)', zh: '印第安纳步行者 (ABA)' };
    if (yr >= 1991 && yr <= 2005) return { code: 'IND', logoKey: 'IND_FLOJO', en: 'Indiana Pacers', zh: '印第安纳步行者' };
    return { code: 'IND', logoKey: 'IND', en: 'Indiana Pacers', zh: '印第安纳步行者' };
  }
  // Classic era throwbacks for active franchises that never relocated
  if (code === 'TOR' && yr <= 2008) return { code: 'TOR', logoKey: 'TOR_CLASSIC', en: 'Toronto Raptors', zh: '多伦多猛龙' };
  if ((code === 'PHX' || code === 'PHO') && yr >= 1993 && yr <= 2000) return { code: 'PHX', logoKey: 'PHX_SUNBURST', en: 'Phoenix Suns', zh: '菲尼克斯太阳' };
  if (code === 'ORL' && yr <= 2000) return { code: 'ORL', logoKey: 'ORL_CLASSIC', en: 'Orlando Magic', zh: '奥兰多魔术' };
  if (code === 'MIL' && yr >= 1994 && yr <= 2006) return { code: 'MIL', logoKey: 'MIL_PURPLE', en: 'Milwaukee Bucks', zh: '密尔沃基雄鹿' };
  if (code === 'MIN' && yr >= 1997 && yr <= 2008) return { code: 'MIN', logoKey: 'MIN_KG', en: 'Minnesota Timberwolves', zh: '明尼苏达森林狼' };
  if (code === 'DAL' && yr <= 2001) return { code: 'DAL', logoKey: 'DAL_CLASSIC', en: 'Dallas Mavericks', zh: '达拉斯独行侠' };
  if (code === 'CLE' && yr >= 1995 && yr <= 2003) return { code: 'CLE', logoKey: 'CLE_90S', en: 'Cleveland Cavaliers', zh: '克利夫兰骑士' };
  if (code === 'CLE' && yr >= 2004 && yr <= 2010) return { code: 'CLE', logoKey: 'CLE_LEBRON1', en: 'Cleveland Cavaliers', zh: '克利夫兰骑士' };
  if (code === 'MIA' && yr <= 1999) return { code: 'MIA', logoKey: 'MIA_CLASSIC', en: 'Miami Heat', zh: '迈阿密热火' };
  if (code === 'NYK' && yr >= 1993 && yr <= 2011) return { code: 'NYK', logoKey: 'NYK_90S', en: 'New York Knicks', zh: '纽约尼克斯' };

  return { code, logoKey: TEAM_LOGO_FILES[code] ? code : '', en: '', zh: '' };
}

export function resolveTeamLogoUrl(code, year = null) {
  const id = resolveEraIdentity(code, year);
  const fname = TEAM_LOGO_FILES[id.logoKey] || TEAM_LOGO_FILES[cleanSingleCode(code)];
  if (!fname) return '';
  return `./assets/logos/${fname}`;
}

export function getFranchiseAllCodes(franchiseId) {
  const code = cleanSingleCode(franchiseId);
  const GROUPS = [
    ['OKC', 'SEA'],
    ['MEM', 'VAN'],
    ['BKN', 'BRK', 'NJN', 'NYN', 'NYA', 'NJA'],
    ['CHA', 'CHO', 'CHH'],
    ['NOP', 'NOH', 'NOK'],
    ['WAS', 'WSB', 'BAL', 'CAP', 'CHZ', 'CHP'],
    ['LAC', 'SDC', 'BUF'],
    ['LAL', 'MNL'],
    ['PHI', 'SYR'],
    ['GSW', 'SFW', 'PHW'],
    ['SAC', 'KCK', 'KCO', 'CIN', 'ROC'],
    ['ATL', 'STL', 'MLH', 'TRI'],
    ['DET', 'FTW'],
    ['HOU', 'SDR'],
    ['UTA', 'NOJ'],
    ['DEN', 'DNA', 'DNR'],
    ['SAS', 'SAA', 'DLC', 'TEX'],
    ['IND', 'INA'],
    ['PHX', 'PHO'],
  ];
  for (const grp of GROUPS) {
    if (grp.includes(code)) return new Set(grp);
  }
  return new Set(code ? [code] : []);
}

export function getFranchiseLineageLogos(franchiseId) {
  const code = cleanSingleCode(franchiseId);
  const custom = FRANCHISE_HISTORICAL_LINEAGE[code];
  if (custom) {
    return custom
      .filter((item) => TEAM_LOGO_FILES[item.key])
      .map((item) => ({
        ...item,
        url: `./assets/logos/${TEAM_LOGO_FILES[item.key]}`,
      }));
  }
  const url = resolveTeamLogoUrl(code);
  if (!url) return [];
  return [{ key: code, code, en: code, zh: code, url }];
}

/**
 * Render a single crisp NBA/ABA team emblem `<img>` (modern or era-authentic historical).
 * Sizes: 'xs' (16px) | 'sm' (20px) | 'md' (28px) | 'lg' (44px) | 'xl' (64px)
 */
export function renderTeamLogoHtml(code, { year = null, size = 'sm', title = '', className = '' } = {}) {
  const url = resolveTeamLogoUrl(code, year);
  if (!url) return '';
  const era = resolveEraIdentity(code, year);
  const alt = title || (isZh() && era.zh ? era.zh : era.en) || cleanSingleCode(code);
  return `<img class="team-logo team-logo-${size} ${className}" src="${esc(url)}" alt="${esc(alt)}" title="${esc(alt)}" loading="lazy" decoding="async" />`;
}

/**
 * Render BOTH modern & historical franchise emblems side-by-side (e.g., OKC Thunder + Seattle SuperSonics!).
 */
export function renderFranchiseLineageLogosHtml(franchiseId, { size = 'sm', max = 3, showLabels = false } = {}) {
  const items = getFranchiseLineageLogos(franchiseId).slice(0, max);
  if (!items.length) return '';
  return `
    <span class="team-lineage-logos">
      ${items.map((it) => {
        const lbl = isZh() ? it.zh : it.en;
        return showLabels
          ? `<span class="team-lineage-chip" title="${esc(lbl)}"><img class="team-logo team-logo-${size}" src="${esc(it.url)}" alt="${esc(lbl)}" loading="lazy" decoding="async" /><span>${esc(it.code)}</span></span>`
          : `<img class="team-logo team-logo-${size}" src="${esc(it.url)}" alt="${esc(lbl)}" title="${esc(lbl)}" loading="lazy" decoding="async" />`;
      }).join('')}
    </span>`;
}
