/* CSP-Safe /lab/ Legacy Deep-Link Trampoline -> Unified NBA PSI v3.0 Root SPA
 * Zero inline script required; preserves window.location.search (?lang=zh) and translates
 * every v2.0/v2.1/v2.2 /lab/ bookmark, WeChat share link, Live 2P Room (?room=), & Challenge (#chal=).
 */
(function () {
  var raw = String(window.location.hash || '').replace(/^#/, '');
  var search = window.location.search || '';
  var out = new URLSearchParams();

  if (!raw) {
    out.set('v', 'live');
    window.location.replace('../' + search + '#' + out.toString());
    return;
  }

  var params;
  if (raw.indexOf('=') === -1) {
    params = new URLSearchParams();
    params.set('v', raw.toLowerCase());
  } else {
    params = new URLSearchParams(raw);
  }

  var v = (params.get('v') || '').toLowerCase();
  var tab = (params.get('tab') || '').toLowerCase();
  var room = params.get('room');
  var chal = params.get('chal');
  var id = params.get('id') || params.get('pid');

  if (room || chal || v === 'draft') {
    out.set('v', 'arena');
    out.set('tab', 'draft');
    if (room) out.set('room', room);
    if (chal) out.set('chal', chal);
  } else if (v === 'gm') {
    out.set('v', 'arena');
    if (tab === 'trade') {
      out.set('tab', 'trade');
      if (params.get('yr')) out.set('gy', params.get('yr'));
      if (params.get('ta')) out.set('ta', params.get('ta'));
      if (params.get('tb')) out.set('tb', params.get('tb'));
    } else if (tab === 'dynasty') {
      out.set('tab', 'dynasty');
      if (params.get('yr')) out.set('gy', params.get('yr'));
      if (params.get('tm')) out.set('tm', params.get('tm'));
    } else {
      out.set('tab', 'draft');
    }
  } else if (v === 'archive') {
    out.set('v', 'rankings');
    if (tab === 'seasons') {
      out.set('tab', 'seasons');
      if (params.get('ss')) out.set('ss', params.get('ss'));
    } else {
      out.set('tab', 'map');
      if (params.get('sp')) out.set('sp', params.get('sp'));
    }
  } else if (v === 'scout') {
    if (tab === 'multi') {
      out.set('v', 'compare');
      out.set('tab', 'multi');
      if (params.get('ids')) out.set('ids', params.get('ids'));
    } else if (tab === 'blind') {
      out.set('v', 'compare');
      out.set('tab', 'blind');
    } else {
      out.set('v', 'rankings');
      if (id) {
        out.set('player', id);
        out.set('ptab', 'twins');
      }
    }
  } else if (v === 'essays') {
    out.set('v', 'studio');
    out.set('tab', 'essays');
    if (params.get('e')) out.set('e', params.get('e'));
  } else if (v === 'pulse' || v === 'live') {
    out.set('v', 'live');
    if (tab === 'awards') out.set('tab', 'awards');
    else if (tab === 'title') { out.set('tab', 'watch'); out.set('sub', 'title'); }
    else if (tab === 'milestones' || tab === 'watch') out.set('tab', 'watch');
  } else {
    out.set('v', 'live');
  }

  window.location.replace('../' + search + '#' + out.toString());
})();
