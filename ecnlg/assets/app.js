(function () {
  'use strict';

  // ---- Configuration -------------------------------------------------------
  var AGES = [
    { key: 'u13', label: 'U13' }, { key: 'u14', label: 'U14' }, { key: 'u15', label: 'U15' },
    { key: 'u16', label: 'U16' }, { key: 'u17', label: 'U17' }, { key: 'u19', label: 'U18/19' }
  ];
  var DEFAULT_AGE = 'u19';
  // All editable display text (National Ranking name and notes) lives in data/meta.js (window.ECNL_META).
  var META = window.ECNL_META || {};
  var COMP_LABELS = { conference_league: 'Conference League', league_cup: 'League Cup', national_event: 'National Event' };

  // ---- Helpers -------------------------------------------------------------
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k]; else if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { e.appendChild(c); });
    return e;
  }
  function groupLabel(raw) {
    return raw.replace(/^Separate group:\s*/, '').replace(/\s*\[cluster (\d+)\]/, ' (cluster $1)');
  }
  function rankRange(t) {
    if (t.p10 == null || t.p90 == null) return '';
    return t.p10 === t.p90 ? String(t.p10) : t.p10 + '\u2013' + t.p90;
  }
  function wdlPoints(t) { var p = (t.wdl || '0-0-0').split('-').map(Number); return p[0] * 3 + p[1]; }

  var state = { age: DEFAULT_AGE, view: null, query: '', sort: {} };
  var ctx = null; // { view, rankOf, viewKey } for the table the panel was opened from

  function mkCols(o) {
    var cols = [
      { key: 'rank', label: o.rankLabel || 'Rank', cls: 'num', val: o.rankOf },
      { key: 'name', label: 'Team', cls: '', val: function (t) { return t.name.toLowerCase(); } },
      { key: 'power', label: 'Power', cls: 'num', val: function (t) { return t.power; } },
      { key: 'wdl', label: 'W-D-L', cls: 'num', val: wdlPoints },
      { key: 'games', label: 'Games', cls: 'num', val: function (t) { return t.games; } },
      { key: 'tier', label: 'Tier', cls: 'num', val: function (t) { return t.tier; } }
    ];
    return cols;
  }
  var REC_COLS = [
    { key: 'name', label: 'Team', cls: '', val: function (t) { return t.name.toLowerCase(); } },
    { key: 'wdl', label: 'W-D-L', cls: 'num', val: wdlPoints },
    { key: 'games', label: 'Games', cls: 'num', val: function (t) { return t.games; } },
    { key: 'gfga', label: 'GF\u2013GA', cls: 'num', val: function (t) { return t.gf; } }
  ];

  function sortTeams(list, s, cols, ranked, rankOf) {
    var col = cols.filter(function (c) { return c.key === s.col; })[0] || cols[0];
    var dir = s.dir === 'desc' ? -1 : 1;
    return list.slice().sort(function (a, b) {
      var x = col.val(a), y = col.val(b);
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      if (x < y) return -dir; if (x > y) return dir;
      if (ranked) return (rankOf(a) || 0) - (rankOf(b) || 0);
      return (b.games - a.games) || (wdlPoints(b) - wdlPoints(a)) || (a.name < b.name ? -1 : 1);
    });
  }

  // ---- Rendering -----------------------------------------------------------
  function matchesQuery(t) { return !state.query || t.name.toLowerCase().indexOf(state.query) !== -1; }

  function moveEl(data, viewKey, t) {
    var mv = data.movement && data.movement[viewKey] && data.movement[viewKey][t.id];
    if (!mv) return null;
    if (mv.new) return el('span', { 'class': 'mv new', text: 'NEW', title: 'Not ranked in this list at the previous refresh' });
    var tip = 'vs. previous refresh (' + data.prev_date + ')';
    if (mv.m > 0) return el('span', { 'class': 'mv up', text: '\u25B2' + mv.m, title: 'Up ' + mv.m + ' ' + tip, 'aria-label': 'up ' + mv.m });
    if (mv.m < 0) return el('span', { 'class': 'mv down', text: '\u25BC' + (-mv.m), title: 'Down ' + (-mv.m) + ' ' + tip, 'aria-label': 'down ' + (-mv.m) });
    return el('span', { 'class': 'mv same', text: '\u2013', title: 'No change ' + tip, 'aria-label': 'no change' });
  }

  // o: { gkey, teams, ranked, rankOf, rankLabel, viewKey, likely, natTag, defaultSort, view }
  function buildTable(o) {
    var data = window.ECNL_DATA[state.age];
    var cols = o.ranked ? mkCols(o) : REC_COLS;
    var s = state.sort[o.gkey] || (state.sort[o.gkey] = o.defaultSort || { col: o.ranked ? 'rank' : 'name', dir: 'asc' });
    var rows = sortTeams(o.teams, s, cols, o.ranked, o.rankOf);
    var thead = el('tr');
    cols.forEach(function (c) {
      var th = el('th', { scope: 'col', 'class': c.cls });
      if (s.col === c.key) th.setAttribute('aria-sort', s.dir === 'asc' ? 'ascending' : 'descending');
      var b = el('button', { type: 'button', text: c.label, title: 'Sort by ' + c.label });
      b.addEventListener('click', function () {
        var cur = state.sort[o.gkey];
        if (cur.col === c.key) cur.dir = cur.dir === 'asc' ? 'desc' : 'asc';
        else { cur.col = c.key; cur.dir = (c.key === 'name' || c.key === 'rank' || c.key === 'tier') ? 'asc' : 'desc'; }
        render();
        var nb = document.querySelector('[data-g="' + o.gkey + '"] th button[title="Sort by ' + c.label + '"]');
        if (nb) nb.focus();
      });
      th.appendChild(b); thead.appendChild(th);
    });
    var tbody = el('tbody');
    rows.forEach(function (t) {
      var tr = el('tr', o.ranked && o.rankOf(t) === 1 ? { 'class': 'top1' } : {});
      cols.forEach(function (c) {
        var td = el('td', { 'class': c.cls });
        switch (c.key) {
          case 'rank':
            td.className += ' rank';
            td.appendChild(document.createTextNode(String(o.rankOf(t))));
            var mvE = moveEl(data, o.viewKey, t); if (mvE) td.appendChild(mvE);
            break;
          case 'name':
            td.className += ' team';
            var btn = el('button', { type: 'button', text: t.name, 'aria-haspopup': 'dialog' });
            btn.addEventListener('click', function (e) { e.stopPropagation(); openPanel(t, btn, o); });
            td.appendChild(btn);
            var meta = el('div', { 'class': 'meta' });
            if (t.prov) { meta.appendChild(el('span', { 'class': 'badge-p', text: 'P', title: 'Provisional: few games or limited connection to the rest of the field, so the rating is less certain.', 'aria-label': 'Provisional' })); }
            if (o.ranked && o.likely && rankRange(t)) meta.appendChild(el('span', { text: 'Likely rank ' + rankRange(t) }));
            if (o.ranked && o.natTag && t.nat) meta.appendChild(el('span', { text: 'National #' + t.rank }));
            if (meta.childNodes.length) td.appendChild(meta);
            break;
          case 'power': td.textContent = t.power == null ? '\u2014' : t.power.toFixed(2); break;
          case 'wdl': td.textContent = t.wdl; break;
          case 'games': td.textContent = t.games; break;
          case 'gfga': td.textContent = t.gf + '\u2013' + t.ga; break;
          case 'tier': td.className += ' tier'; td.appendChild(el('span', { text: t.tier == null ? '\u2014' : t.tier })); break;
        }
        tr.appendChild(td);
      });
      tr.addEventListener('click', function () { openPanel(t, tr.querySelector('button'), o); });
      tbody.appendChild(tr);
    });
    var wrap = el('div', { 'class': 'tw' }, [
      el('div', { 'class': 'table-wrap' }, [el('table', o.ranked ? {} : { 'class': 'rec' }, [el('thead', {}, [thead]), tbody])]),
      buildMobile(o, data)]);
    return wrap;
  }

  function initials(name) {
    var toks = name.split(/\s+/).map(function (x) { return x.replace(/[^A-Za-z0-9]/g, ''); }).filter(Boolean);
    if (!toks.length) return '?';
    if (toks.length === 1) return /^[A-Z0-9]{2,4}$/.test(toks[0]) ? toks[0] : toks[0].slice(0, 2).toUpperCase();
    var out = toks.map(function (x) { return /^[A-Z0-9]{2,3}$/.test(x) ? x : x[0].toUpperCase(); }).join('');
    return out.slice(0, 4);
  }
  function buildMobile(o, data) {
    var list = el('div', { 'class': 'mlist' });
    var rows, minP = Infinity, maxP = -Infinity;
    data.teams.forEach(function (t) { if (t.ranked && t.power != null) { minP = Math.min(minP, t.power); maxP = Math.max(maxP, t.power); } });
    if (o.ranked) rows = sortTeams(o.teams, { col: 'rank', dir: 'asc' }, mkCols(o), true, o.rankOf);
    else rows = sortTeams(o.teams, { col: 'games', dir: 'desc' }, REC_COLS, false);
    rows.forEach(function (t) {
      var r = o.ranked ? o.rankOf(t) : null;
      var row = el('div', { 'class': 'mrow' + (o.ranked && r === 1 ? ' top1' : ''), role: 'button', tabindex: '0', 'aria-haspopup': 'dialog' });
      var rk = el('div', { 'class': 'mrank' }, [el('div', { text: r == null ? '\u2013' : String(r) })]);
      if (o.ranked) { var mvE = moveEl(data, o.viewKey, t); if (mvE) { mvE.className += ' mmv'; mvE.style.marginLeft = '0'; rk.appendChild(mvE); } }
      row.appendChild(rk);
      row.appendChild((function () { var i = initials(t.name); return el('div', { 'class': 'mav', 'data-len': String(Math.min(i.length, 4)), text: i, 'aria-hidden': 'true' }); })());
      var meta = el('div', { 'class': 'mmeta' });
      if (o.ranked && t.tier != null) meta.appendChild(el('span', { 'class': 'chip', text: 'Tier ' + t.tier }));
      meta.appendChild(el('span', { text: t.wdl }));
      if (!o.ranked) meta.appendChild(el('span', { text: t.games + ' games \u00b7 GF\u2013GA ' + t.gf + '\u2013' + t.ga }));
      if (t.prov) meta.appendChild(el('span', { 'class': 'badge-p', text: 'P', title: 'Provisional', 'aria-label': 'Provisional' }));
      if (o.ranked && o.likely && rankRange(t)) meta.appendChild(el('span', { text: 'Likely ' + rankRange(t) }));
      if (o.ranked && o.natTag && t.nat) meta.appendChild(el('span', { text: 'National #' + t.rank }));
      row.appendChild(el('div', { 'class': 'mname' }, [el('div', { 'class': 'mteam', text: t.name }), meta]));
      if (o.ranked) {
        var pw = el('div', { 'class': 'mpow' }, [el('div', { 'class': 'pv', text: t.power == null ? '\u2014' : t.power.toFixed(2) })]);
        var pct = (maxP > minP && t.power != null) ? Math.max(0, Math.min(100, (t.power - minP) / (maxP - minP) * 100)) : 0;
        var fill = el('i'); fill.style.width = pct + '%';
        pw.appendChild(el('div', { 'class': 'pbar' }, [fill]));
        row.appendChild(pw);
      }
      row.addEventListener('click', function () { openPanel(t, row, o); });
      row.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPanel(t, row, o); } });
      list.appendChild(row);
    });
    return list;
  }

  var noteOpen = false; // collapsed on every page load
  function setNote(text, short) {
    var note = $('age-note');
    note.innerHTML = ''; note.className = 'note';
    if (!text) { note.hidden = true; return; }
    note.hidden = false;
    if (!short) { note.textContent = text; return; }
    var btn = el('button', { type: 'button', 'class': 'note-short', 'aria-expanded': noteOpen ? 'true' : 'false', 'aria-controls': 'note-full' });
    btn.appendChild(document.createTextNode(short + ' '));
    btn.appendChild(el('span', { 'class': 'more', text: 'More info ' + (noteOpen ? '\u25B4' : '\u25BE') }));
    btn.addEventListener('click', function () {
      noteOpen = !noteOpen;
      note.classList.toggle('open', noteOpen);
      btn.setAttribute('aria-expanded', noteOpen ? 'true' : 'false');
      btn.lastChild.textContent = 'More info ' + (noteOpen ? '\u25B4' : '\u25BE');
    });
    note.appendChild(btn);
    note.appendChild(el('div', { 'class': 'note-full', id: 'note-full', text: text }));
    if (noteOpen) note.classList.add('open');
  }

  function section(gkey, children) { return el('section', { 'data-g': gkey }, children); }
  function rankOfRank(t) { return t.rank; }
  function rankOfConf(t) { return t.cr; }

  function renderPills(data) {
    var box = $('view-pills'); box.innerHTML = '';
    if (!data.views) { box.hidden = true; return; }
    box.hidden = false;
    var vs = data.views.slice();
    if (META.u15NationalPosition === 'last') vs.push(vs.shift());   // 'national' is first in the data
    vs.forEach(function (v) {
      var b = el('button', { type: 'button', text: v.label, 'aria-pressed': v.key === state.view.key ? 'true' : 'false' });
      b.addEventListener('click', function () { location.hash = state.age + '/' + v.key; });
      box.appendChild(b);
    });
  }

  function render() {
    var data = window.ECNL_DATA[state.age];
    var content = $('content'); content.innerHTML = '';
    renderPills(data);
    $('legend-likely').hidden = !!(state.view && state.view.type === 'conf');
    var teams = data.teams;
    var shown = 0;

    if (data.views) {
      var v = state.view;
      if (v.type === 'national') {
        setNote(META.nationalNote, META.nationalNoteShort);
        var nt = teams.filter(function (t) { return t.nat; });
        var list = nt.filter(matchesQuery); shown += list.length;
        if (list.length) content.appendChild(section(state.age + '|national', [buildTable({
          gkey: state.age + '|national', teams: list, ranked: true, rankOf: rankOfRank, viewKey: 'national', likely: true, view: v })]));
      } else {
        var members = teams.filter(function (t) { return t.conf === v.conf; });
        var rk = members.filter(function (t) { return t.ranked; });
        var un = members.filter(function (t) { return !t.ranked; });
        var notes = [];
        if (v.hasRanked) { notes.push(META.confNote); if (!v.inNational) notes.push(META.confNotInNational); }
        else notes.push(META.recordsNote);
        setNote(notes.filter(Boolean).join(' '));
        var rl = rk.filter(matchesQuery); shown += rl.length;
        if (rl.length) content.appendChild(section(state.age + '|' + v.key, [buildTable({
          gkey: state.age + '|' + v.key, teams: rl, ranked: true, rankOf: rankOfConf, rankLabel: 'Conf. rank',
          viewKey: v.key, likely: false, natTag: v.inNational, view: v })]));
        var ul = un.filter(matchesQuery); shown += ul.length;
        if (ul.length) {
          var kids = [];
          if (v.hasRanked) kids.push(el('h2', { 'class': 'group', text: 'Records only' }));
          kids.push(buildTable({ gkey: state.age + '|' + v.key + '|rec', teams: ul, ranked: false, viewKey: v.key, view: v,
            defaultSort: { col: 'games', dir: 'desc' } }));
          content.appendChild(section(state.age + '|' + v.key + '|rec', kids));
        }
      }
    } else {
      var ranked = teams.filter(function (t) { return t.ranked; });
      var unranked = teams.filter(function (t) { return !t.ranked; });
      var groups = {}, order = [];
      ranked.forEach(function (t) { if (!groups[t.region]) { groups[t.region] = []; order.push(t.region); } groups[t.region].push(t); });
      order.sort(function (a, b) { return groups[b].length - groups[a].length; });
      var multi = order.length > 1;
      setNote('');
      order.forEach(function (g) {
        var gl = groups[g].filter(matchesQuery); shown += gl.length;
        var kids = [];
        if (multi) {
          kids.push(el('h2', { 'class': 'group', text: groupLabel(g) }));
          kids.push(el('p', { 'class': 'group-meta', text: groups[g].length + ' teams \u00b7 ranks compare within this group only' }));
        }
        if (gl.length) kids.push(buildTable({ gkey: state.age + '|' + g, teams: gl, ranked: true, rankOf: rankOfRank, viewKey: g, likely: true }));
        else if (state.query) return;
        content.appendChild(section(state.age + '|' + g, kids));
      });
      var recs = unranked.filter(matchesQuery);
      if (recs.length) {
        shown += recs.length;
        content.appendChild(section(state.age + '|records', [
          el('h2', { 'class': 'group', text: 'Records only' }),
          el('p', { 'class': 'group-meta', text: 'These teams are in groups too small or too disconnected to rank, or have not played yet. Their records are shown without a rank.' }),
          buildTable({ gkey: state.age + '|records', teams: recs, ranked: false, viewKey: 'records' })]));
      }
    }
    if (!shown) content.appendChild(el('p', { 'class': 'empty', text: 'No teams match your search.' }));
  }

  // ---- Team panel ----------------------------------------------------------
  var lastFocus = null;
  function fmtDate(d) {
    var p = d.split('-'); var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return m[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0];
  }
  function openPanel(t, trigger, o) {
    lastFocus = trigger;
    var data = window.ECNL_DATA[state.age];
    var games = data.matches.filter(function (m) { return m.h === t.id || m.a === t.id; });
    $('panel-title').textContent = t.name;
    var sub = [];
    var inConf = o && o.view && o.view.type === 'conf';
    if (t.ranked && inConf) { if (t.cr) sub.push('Conference rank #' + t.cr); if (t.nat) sub.push('National #' + t.rank); }
    else if (t.ranked) {
      sub.push((o && o.view ? 'National Ranking #' : 'Rank #') + t.rank);
      if (rankRange(t)) sub.push('Likely rank ' + rankRange(t));
    }
    sub.push('Record ' + t.wdl + ' (' + t.games + ' games)');
    if (t.prov) sub.push('Provisional');
    $('panel-sub').textContent = sub.join(' \u00b7 ');
    var body = $('panel-body'); body.innerHTML = '';
    if (t.moved && !inConf) body.appendChild(el('p', { 'class': 'panel-note', text: 'Provisional: held outside the top 10 until it has more games (model rank ' + t.model_rank + ').' }));
    if (!games.length) { body.appendChild(el('p', { 'class': 'empty', text: 'No played games found this season.' })); }
    else {
      var head = el('tr');
      ['Date', 'Opponent', 'Score', 'Result', 'Competition'].forEach(function (h) { head.appendChild(el('th', { scope: 'col', text: h })); });
      var tb = el('tbody');
      games.forEach(function (m) {
        var home = m.h === t.id;
        var gf = home ? m.hs : m.as, ga = home ? m.as : m.hs;
        var res = gf > ga ? 'W' : gf < ga ? 'L' : 'D';
        var pk = '';
        if (m.hp != null && m.ap != null) pk = ' (' + (home ? m.hp + '-' + m.ap : m.ap + '-' + m.hp) + ' pens)';
        var venue = m.n ? 'Neutral' : home ? 'Home' : 'Away';
        var comp = (COMP_LABELS[m.c] || m.c) + (m.e ? ' \u2013 ' + m.e : '');
        var tr = el('tr');
        tr.appendChild(el('td', { text: fmtDate(m.d) }));
        tr.appendChild(el('td', { 'class': 'opp' }, [el('div', { text: home ? m.an : m.hn }), el('span', { 'class': 'venue', text: venue })]));
        tr.appendChild(el('td', { text: gf + '\u2013' + ga + pk }));
        tr.appendChild(el('td', { 'class': 'res ' + res, text: res }));
        tr.appendChild(el('td', { text: comp }));
        tb.appendChild(tr);
      });
      body.appendChild(el('table', {}, [el('thead', {}, [head]), tb]));
    }
    var dlg = $('panel');
    document.body.classList.add('modal-open');
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    dlg.scrollTop = 0;
    body.scrollTop = 0;
  }
  function closePanel() { var d = $('panel'); if (d.close) d.close(); else d.removeAttribute('open'); }

  // ---- Tabs / routing ------------------------------------------------------
  function parseHash() {
    var parts = location.hash.replace('#', '').toLowerCase().split('/');
    var h = parts[0];
    if (h === 'u18' || h === 'u18-19') h = 'u19';
    var age = AGES.some(function (a) { return a.key === h; }) ? h : DEFAULT_AGE;
    return { age: age, view: parts[1] || '' };
  }
  function buildTabs() {
    var tabs = $('tabs');
    AGES.forEach(function (a) {
      var b = el('button', { type: 'button', role: 'tab', id: 'tab-' + a.key, text: a.label });
      b.addEventListener('click', function () { location.hash = a.key; });
      b.addEventListener('keydown', function (e) {
        var i = AGES.indexOf(a), n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
        if (n == null) return; e.preventDefault();
        n = (n + AGES.length) % AGES.length; location.hash = AGES[n].key; $('tab-' + AGES[n].key).focus();
      });
      tabs.appendChild(b);
    });
  }
  function selectAge() {
    var h = parseHash();
    state.age = h.age;
    var data = window.ECNL_DATA[state.age];
    state.view = null;
    if (data.views) {
      state.view = data.views.filter(function (v) { return v.key === h.view; })[0] ||
        data.views.filter(function (v) { return v.key === (META.u15DefaultView || 'national'); })[0] || data.views[0];
    }
    AGES.forEach(function (a) {
      var b = $('tab-' + a.key); b.setAttribute('aria-selected', a.key === state.age ? 'true' : 'false'); b.tabIndex = a.key === state.age ? 0 : -1;
    });
    render();
  }

  // ---- Init ----------------------------------------------------------------
  $('data-date').textContent = window.ECNL_META.label;
  $('footer-date').textContent = window.ECNL_META.label + '.';
  buildTabs();
  $('search').addEventListener('input', function (e) { state.query = e.target.value.trim().toLowerCase(); render(); });
  $('panel-close').addEventListener('click', closePanel);
  $('panel').addEventListener('click', function (e) { if (e.target === $('panel')) closePanel(); });
  $('panel').addEventListener('close', function () { document.body.classList.remove('modal-open'); if (lastFocus && document.body.contains(lastFocus)) lastFocus.focus(); });
  function setBand() { document.documentElement.style.setProperty('--band-h', $('band').offsetHeight + 'px'); }
  setBand(); window.addEventListener('resize', setBand);
  window.addEventListener('hashchange', selectAge);
  selectAge();
})();
