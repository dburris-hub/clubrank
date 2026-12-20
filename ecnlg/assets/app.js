(function () {
  'use strict';

  // ---- Configuration -------------------------------------------------------
  var AGES = [
    { key: 'u13', label: 'U13' }, { key: 'u14', label: 'U14' }, { key: 'u15', label: 'U15' },
    { key: 'u16', label: 'U16' }, { key: 'u17', label: 'U17' }, { key: 'u19', label: 'U18/19' },
    { key: 'clubs', label: 'Clubs' }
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
      var tr = el('tr', o.ranked && o.rankOf(t) === 1 ? { 'class': 'top1', 'data-tid': t.id } : { 'data-tid': t.id });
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
      var row = el('div', { 'class': 'mrow' + (o.ranked && r === 1 ? ' top1' : ''), role: 'button', tabindex: '0', 'aria-haspopup': 'dialog', 'data-tid': t.id });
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
    $('search').placeholder = state.age === 'clubs' ? 'Search clubs' : 'Search teams';
    if (state.age === 'clubs') { renderClubs(); applyHighlight(); return; }
    restoreLegend();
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
    applyHighlight();
  }

  // ---- Clubs tab -----------------------------------------------------------
  var legendHTML = null;
  function restoreLegend() { if (legendHTML !== null) document.querySelector('.legend').innerHTML = legendHTML; }
  var ageLabel = {}; AGES.forEach(function (a) { ageLabel[a.key] = a.label; });
  function clubMoveEl(C, c) {
    if (!c.mv) return null;
    var fake = { movement: { c: {} }, prev_date: C.prev_date };
    fake.movement.c[c.cid] = c.mv;
    return moveEl(fake, 'c', { id: c.cid });
  }
  function clubInitials(n) { return initials(n); }
  function renderClubs() {
    var C = window.ECNL_CLUBS || { ages: [], clubs: [], unranked: [] };
    var content = $('content'); content.innerHTML = '';
    $('view-pills').hidden = true;
    if (legendHTML === null) legendHTML = document.querySelector('.legend').innerHTML;
    document.querySelector('.legend').innerHTML = '<span class="badge-p" aria-hidden="true">P</span> <b>P:</b> a club with a provisional team or a missing age group; kept outside the top 10. Click a club to see its teams.';
    setNote(META.clubsNote, META.clubsNoteShort);
    var rows = C.clubs.filter(function (c) { return !state.query || c.name.toLowerCase().indexOf(state.query) !== -1; });
    var un = C.unranked.filter(function (c) { return !state.query || c.name.toLowerCase().indexOf(state.query) !== -1; });
    var gkey = 'clubs|main';
    var s = state.sort[gkey] || (state.sort[gkey] = { col: 'rank', dir: 'asc' });
    var cols = [
      { key: 'rank', label: 'Rank', cls: 'num', val: function (c) { return c.rank; } },
      { key: 'name', label: 'Club', cls: '', val: function (c) { return c.name.toLowerCase(); } },
      { key: 'score', label: 'Score', cls: 'num', val: function (c) { return c.score; } }
    ].concat(C.ages.map(function (a) { return { key: a.key, label: a.label, cls: 'num', val: function (c) { return c.ages[a.key] ? c.ages[a.key].rank : null; } }; }));
    var col = cols.filter(function (c) { return c.key === s.col; })[0] || cols[0];
    var dir = s.dir === 'desc' ? -1 : 1;
    var sorted = rows.slice().sort(function (a, b) {
      var x = col.val(a), y = col.val(b);
      if (x < y) return -dir; if (x > y) return dir; return a.rank - b.rank;
    });
    var sc = C.clubs.map(function (c) { return c.score; }), minS = Math.min.apply(null, sc), maxS = Math.max.apply(null, sc);
    // desktop table
    var thead = el('tr');
    cols.forEach(function (c) {
      var th = el('th', { scope: 'col', 'class': c.cls });
      if (s.col === c.key) th.setAttribute('aria-sort', s.dir === 'asc' ? 'ascending' : 'descending');
      var b = el('button', { type: 'button', text: c.label, title: 'Sort by ' + c.label });
      b.addEventListener('click', function () {
        var cur = state.sort[gkey];
        if (cur.col === c.key) cur.dir = cur.dir === 'asc' ? 'desc' : 'asc';
        else { cur.col = c.key; cur.dir = c.key === 'score' ? 'desc' : 'asc'; }
        render();
        var nb = document.querySelector('[data-g="clubs"] th button[title="Sort by ' + c.label + '"]'); if (nb) nb.focus();
      });
      th.appendChild(b); thead.appendChild(th);
    });
    var tbody = el('tbody');
    sorted.forEach(function (c) {
      var tr = el('tr', c.rank === 1 ? { 'class': 'top1' } : {});
      var rk = el('td', { 'class': 'num rank' }); rk.appendChild(document.createTextNode(String(c.rank)));
      var mv = clubMoveEl(C, c); if (mv) rk.appendChild(mv); tr.appendChild(rk);
      var nm = el('td', { 'class': 'team' });
      var btn = el('button', { type: 'button', text: c.name, 'aria-haspopup': 'dialog' });
      btn.addEventListener('click', function (e) { e.stopPropagation(); openClubPanel(c, btn); });
      nm.appendChild(btn);
      if (c.prov) { nm.appendChild(document.createTextNode(' ')); nm.appendChild(el('span', { 'class': 'badge-p', text: 'P', title: 'Provisional: a team of this club is provisional or the club is missing a counted age group.', 'aria-label': 'Provisional' })); }
      tr.appendChild(nm);
      tr.appendChild(el('td', { 'class': 'num', text: c.score.toFixed(2) }));
      C.ages.forEach(function (a) {
        var e = c.ages[a.key];
        if (!e) { tr.appendChild(el('td', { 'class': 'num muted', text: '\u2013', title: a.label + ': ' + c.missing[a.key] })); return; }
        var td = el('td', { 'class': 'num', text: '#' + e.rank });
        if (e.prov) { td.appendChild(document.createTextNode(' ')); td.appendChild(el('span', { 'class': 'badge-p', text: 'P', title: 'Provisional', 'aria-label': 'Provisional' })); }
        tr.appendChild(td);
      });
      tr.addEventListener('click', function () { openClubPanel(c, nm.querySelector('button')); });
      tbody.appendChild(tr);
    });
    // mobile rows
    var list = el('div', { 'class': 'mlist' });
    rows.slice().sort(function (a, b) { return a.rank - b.rank; }).forEach(function (c) {
      var row = el('div', { 'class': 'mrow' + (c.rank === 1 ? ' top1' : ''), role: 'button', tabindex: '0', 'aria-haspopup': 'dialog' });
      var rk = el('div', { 'class': 'mrank' }, [el('div', { text: String(c.rank) })]);
      var mv = clubMoveEl(C, c); if (mv) { mv.className += ' mmv'; mv.style.marginLeft = '0'; rk.appendChild(mv); }
      row.appendChild(rk);
      var ini = clubInitials(c.name);
      row.appendChild(el('div', { 'class': 'mav', 'data-len': String(Math.min(ini.length, 4)), text: ini, 'aria-hidden': 'true' }));
      var meta = el('div', { 'class': 'mmeta' });
      meta.appendChild(el('span', { text: C.ages.map(function (a) { return a.label + ' ' + (c.ages[a.key] ? '#' + c.ages[a.key].rank : '\u2013'); }).join(' \u00b7 ') }));
      if (c.n_ages < C.ages.length) meta.appendChild(el('span', { text: c.n_ages + ' of ' + C.ages.length + ' ages' }));
      if (c.prov) meta.appendChild(el('span', { 'class': 'badge-p', text: 'P', title: 'Provisional', 'aria-label': 'Provisional' }));
      row.appendChild(el('div', { 'class': 'mname' }, [el('div', { 'class': 'mteam', text: c.name }), meta]));
      var pct = maxS > minS ? Math.max(0, Math.min(100, (c.score - minS) / (maxS - minS) * 100)) : 0;
      var fill = el('i'); fill.style.width = pct + '%';
      row.appendChild(el('div', { 'class': 'mpow' }, [el('div', { 'class': 'pv', text: c.score.toFixed(2) }), el('div', { 'class': 'pbar' }, [fill])]));
      row.addEventListener('click', function () { openClubPanel(c, row); });
      row.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openClubPanel(c, row); } });
      list.appendChild(row);
    });
    var kids = [];
    if (rows.length) kids.push(el('div', { 'class': 'tw' }, [el('div', { 'class': 'table-wrap' }, [el('table', {}, [el('thead', {}, [thead]), tbody])]), list]));
    content.appendChild(el('section', { 'data-g': 'clubs' }, kids));
    if (un.length) {
      var h = el('h2', { 'class': 'group', text: 'Not yet ranked: waiting on games' });
      var p = el('p', { 'class': 'group-meta', text: 'These clubs need a ranked team in at least ' + C.minAges + ' of the ' + C.ages.length + ' counted age groups.' });
      var rl = el('div', { 'class': 'rlist' });
      un.forEach(function (c) {
        rl.appendChild(el('div', { 'class': 'rrow' }, [el('div', { 'class': 'rname', text: c.name }),
          el('div', { 'class': 'muted', text: C.ages.map(function (a) { return c.ages[a.key] ? a.label + ' #' + c.ages[a.key].rank : a.label + ' \u2013 ' + c.missing[a.key]; }).join(' \u00b7 ') })]));
      });
      content.appendChild(el('section', { 'data-g': 'clubs|un' }, [h, p, rl]));
    }
    if (!rows.length && !un.length) content.appendChild(el('p', { 'class': 'empty', text: 'No clubs match your search.' }));
  }
  function openClubPanel(c, trigger) {
    var C = window.ECNL_CLUBS;
    lastFocus = trigger;
    $('panel-title').textContent = c.name;
    $('panel-sub').textContent = 'Club rank #' + c.rank + ' \u00b7 Score ' + c.score.toFixed(2) + (c.n_ages < C.ages.length ? ' \u00b7 ' + c.n_ages + ' of ' + C.ages.length + ' ages' : '') + (c.prov ? ' \u00b7 Provisional' : '');
    var body = $('panel-body'); body.innerHTML = '';
    if (c.moved) body.appendChild(el('p', { 'class': 'panel-note', text: 'Provisional: held outside the top 10 until its teams have more games (score rank ' + c.model_rank + ').' }));
    function link(a, team, label) {
      var A = el('a', { href: '#' + a, text: label, 'class': 'tlink' });
      A.addEventListener('click', function (e) { e.preventDefault(); state.highlight = team; closePanel(); location.hash = a; });
      return A;
    }
    var head = el('tr'); ['Age', 'Team', 'Rank', 'W-D-L', 'Power'].forEach(function (h) { head.appendChild(el('th', { scope: 'col', text: h })); });
    var tb = el('tbody');
    C.ages.forEach(function (a) {
      var e = c.ages[a.key], tr = el('tr');
      if (!e) {
        tr.appendChild(el('td', { text: a.label }));
        tr.appendChild(el('td', { 'class': 'opp muted', colspan: '4', text: 'Missing: ' + c.missing[a.key] }));
        tb.appendChild(tr); return;
      }
      tr.appendChild(el('td', {}, [link(a.key, e.id, a.label)]));
      var td = el('td', { 'class': 'opp' }, [el('div', { text: e.team })]);
      if (e.prov) td.appendChild(el('span', { 'class': 'venue', text: 'Provisional' }));
      tr.appendChild(td);
      tr.appendChild(el('td', { text: '#' + e.rank }));
      tr.appendChild(el('td', { text: e.wdl }));
      tr.appendChild(el('td', { text: e.power.toFixed(2) }));
      tb.appendChild(tr);
    });
    body.appendChild(el('table', {}, [el('thead', {}, [head]), tb]));
    if (c.other && c.other.length) {
      body.appendChild(el('h3', { 'class': 'panel-h3', text: 'Other age groups (not counted)' }));
      var h2 = el('tr'); ['Age', 'Team', 'Standing', 'W-D-L'].forEach(function (h) { h2.appendChild(el('th', { scope: 'col', text: h })); });
      var t2 = el('tbody');
      c.other.forEach(function (o) {
        var tr = el('tr');
        tr.appendChild(el('td', {}, [link(o.age, o.id, o.agelabel)]));
        tr.appendChild(el('td', { 'class': 'opp', text: o.team }));
        tr.appendChild(el('td', { text: o.label }));
        tr.appendChild(el('td', { text: o.wdl }));
        t2.appendChild(tr);
      });
      body.appendChild(el('table', {}, [el('thead', {}, [h2]), t2]));
    }
    document.body.classList.add('modal-open');
    var dlg = $('panel'); if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    dlg.scrollTop = 0;
  }
  function applyHighlight() {
    var id = state.highlight; if (!id) return; state.highlight = null;
    var cands = document.querySelectorAll('[data-tid="' + id + '"]'), t = null;
    for (var i = 0; i < cands.length; i++) if (cands[i].offsetParent !== null) { t = cands[i]; break; }
    if (!t) return;
    t.scrollIntoView({ block: 'center' }); t.classList.add('hl');
    setTimeout(function () { t.classList.remove('hl'); }, 2500);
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
    var data = window.ECNL_DATA[state.age] || {};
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
