#!/usr/bin/env python3
"""Build data/*.js from per-age rankings.csv + matches.csv.
Usage: python3 tools/build_data.py [SRC_DIR] [SNAPSHOT_DATE YYYY-MM-DD] [--prev FILE]
SRC_DIR holds u13,u14,u15,u16,u17,u19 folders (default ../data-src or ./data-src)."""
import argparse, csv, glob, json, os, re, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument('src', nargs='?', help='folder with u13..u19 sub-folders')
ap.add_argument('snapshot', nargs='?', default='2026-12-19', help='data date YYYY-MM-DD')
ap.add_argument('--prev', help='previous history snapshot file (default: latest earlier file in data/history/)')
args = ap.parse_args()
SRC = args.src or next(p for p in (os.path.join(ROOT, 'data-src'), os.path.join(ROOT, '..', 'data-src')) if os.path.isdir(p))
SNAP = args.snapshot
AGES = ['u13', 'u14', 'u15', 'u16', 'u17', 'u19']
CONF_VIEW_AGES = {'u15'}   # ages that get a "National Ranking" + per-conference views
OUT = os.path.join(ROOT, 'data')
HIST = os.path.join(OUT, 'history')

# Default texts, written to data/meta.js only if missing there. Edit them in data/meta.js afterwards:
# build_data.py preserves every key in meta.js except 'snapshot' and 'label'.
DEFAULT_META = {
    'nationalLabel': 'National Ranking',
    'nationalNote': ('National Ranking (in progress): it currently includes 56 teams from four conferences: Mid-Atlantic, '
                     'Northern Cal, Southwest and Texas. They are linked by games at the San Diego National Event in October. '
                     'Comparisons within a conference rest on many league games. Comparisons across conferences rest on only a '
                     'few San Diego games, so they are less certain. Midwest, Southeast and the other conferences join as spring '
                     'National Event games connect them. Until then, see each conference\'s own list.'),
    'nationalNoteShort': 'In progress: 4 conferences linked by San Diego games.',
    'u15NationalPosition': 'last',
    'u15DefaultView': 'mid-atlantic',
    'confNote': 'Conference list: teams ordered by power rating within the conference.',
    'confNotInNational': "This conference hasn't played teams from other conferences yet, so it isn't in the National Ranking.",
    'recordsNote': ('Too few games so far to rate this conference (league play has barely started). Records only; '
                    'teams are ranked once they have enough games.'),
}

SUFFIX = re.compile(r'\s*[-–]?\s*(?:(?:ECNL|ECRL|Pre-?ECNL|Conference League|CL)(?:\s*(?:RL|Pre|Regional League))?\s+)?G\s*\d{2,4}(?:\s*[/-]\s*\d{2,4})*\s*$', re.I)
def clean(name):
    n = SUFFIX.sub('', name or '').strip()
    n = re.sub(r'\s+(?:ECNL|ECRL)\s+RL\s+G\d{4}(?:[/-]\d{2,4})*\s+', ' ', n)  # mid-name tags, e.g. 'X ECNL RL G2012/13 Blue'
    return re.sub(r'\s*-\s*$', '', n).strip()

def num(v):
    return float(v) if v not in ('', None) else None
def intv(v):
    return int(float(v)) if v not in ('', None) else None

os.makedirs(OUT, exist_ok=True)
os.makedirs(HIST, exist_ok=True)

# meta.js: keep hand-edited keys, refresh snapshot/label
META = dict(DEFAULT_META)
_mp = os.path.join(OUT, 'meta.js')
if os.path.exists(_mp):
    _t = open(_mp, encoding='utf-8').read()
    META.update(json.loads(_t[_t.index('{'):_t.rindex('}') + 1]))

# previous snapshot
prev = None
if args.prev:
    prev_file = args.prev
else:
    earlier = sorted(f for f in glob.glob(os.path.join(HIST, '*.json')) if os.path.basename(f)[:-5] < SNAP)
    prev_file = earlier[-1] if earlier else None
if prev_file:
    prev = json.load(open(prev_file, encoding='utf-8'))
    print('previous snapshot:', prev_file)
else:
    print('no previous snapshot: movement arrows will not be shown')
cur_snap = {}
for age in AGES:
    teams = []
    for r in csv.DictReader(open(os.path.join(SRC, age, 'rankings.csv'), encoding='utf-8')):
        teams.append({
            'id': r['team_id'], 'raw': r['team'], 'name': clean(r['team']), 'region': r['region'],
            'ranked': r['ranked'].lower() == 'yes', 'rank': intv(r['rank']),
            'power': num(r['power']), 'games': intv(r['games']), 'wdl': r['W_D_L'],
            'p10': intv(r['rank_p10']), 'p90': intv(r['rank_p90']), 'tier': intv(r['tier']),
            'prov': r['provisional'].strip().lower() in ('yes', 'true', '1'),
            'conf': r['conference']})
    # Display rule: provisional teams are kept out of the top 10 of their group (ratings unchanged).
    groups = {}
    for t in teams:
        t['model_rank'] = t['rank']; t['display_rank'] = None; t['moved'] = False
        if t['ranked']:
            groups.setdefault(t['region'], []).append(t)
    for g in groups.values():
        g.sort(key=lambda t: t['model_rank'])
        order, held, nonprov = [], [], 0
        for t in g:
            if t['prov'] and nonprov < 10:
                held.append(t)
            else:
                order.append(t)
                if not t['prov']:
                    nonprov += 1
                if nonprov == 10 and held:   # 10th non-provisional placed: release held teams right after it
                    order.extend(held); held = []; nonprov = 11
        order.extend(held)   # fewer than 10 non-provisional teams: held go last
        for i, t in enumerate(order, 1):
            t['display_rank'] = i
            t['moved'] = t['prov'] and i > t['model_rank'] and t['model_rank'] <= 10
        for t in g:
            t['rank'] = t['display_rank']
    names = {t['id']: t['name'] for t in teams}
    matches = []
    for m in csv.DictReader(open(os.path.join(SRC, age, 'matches.csv'), encoding='utf-8')):
        if m['hs'] == '' or m['as_'] == '':
            continue  # unplayed
        matches.append({
            'd': m['date'], 'h': m['home_id'], 'hn': clean(m['home']), 'a': m['away_id'], 'an': clean(m['away']),
            'hs': int(float(m['hs'])), 'as': int(float(m['as_'])),
            'hp': intv(m['hpk']), 'ap': intv(m['apk']),
            'n': m['neutral'] == 'True', 'c': m['comp'], 'e': m['event'],
            'flag': m['flag']})
    matches.sort(key=lambda x: x['d'])
    byid = {t['id']: t for t in teams}
    for t in teams:
        t['gf'] = t['ga'] = 0
    for m in matches:
        if m['h'] in byid: byid[m['h']]['gf'] += m['hs']; byid[m['h']]['ga'] += m['as']
        if m['a'] in byid: byid[m['a']]['gf'] += m['as']; byid[m['a']]['ga'] += m['hs']

    # ---- views (for movement snapshots and, for U15, the National Ranking + conference views) ----
    views = {}   # view key -> list of (team, display rank or None)
    extra = {}
    if age in CONF_VIEW_AGES and groups:
        nat_region = max(groups, key=lambda r: len(groups[r]))
        for t in teams:
            t['nat'] = t['ranked'] and t['region'] == nat_region
            t['cr'] = None
        confs = sorted({t['conf'] for t in teams if t['conf']})
        vlist = [{'key': 'national', 'label': META['nationalLabel'], 'type': 'national'}]
        views['national'] = [(t, t['rank']) for t in teams if t['nat']]
        for c in confs:
            slug = re.sub(r'[^a-z0-9]+', '-', c.lower()).strip('-')
            members = [t for t in teams if t['conf'] == c]
            ranked_m = sorted([t for t in members if t['ranked']], key=lambda t: (-(t['power'] or 0), t['model_rank']))
            for i, t in enumerate(ranked_m, 1):
                t['cr'] = i
            views[slug] = [(t, t['cr']) for t in members]
            vlist.append({'key': slug, 'label': c, 'type': 'conf', 'conf': c,
                          'hasRanked': bool(ranked_m), 'inNational': any(t['nat'] for t in members)})
        extra = {'views': vlist, 'national': nat_region}
    else:
        for r, g in groups.items():
            views[r] = [(t, t['rank']) for t in g]

    # ---- movement vs previous snapshot ----
    cur_snap[age] = {v: {t['id']: {'rank': rk, 'ranked': rk is not None} for t, rk in lst} for v, lst in views.items()}
    if prev:
        movement = {}
        pa = prev.get('ages', {}).get(age, {})
        for v, lst in views.items():
            pv = pa.get(v, {})
            mv = {}
            for t, rk in lst:
                if rk is None:
                    continue
                pr = pv.get(t['id'])
                if pr and pr.get('ranked') and pr.get('rank') is not None:
                    mv[t['id']] = {'m': pr['rank'] - rk}
                else:
                    mv[t['id']] = {'new': True}
            movement[v] = mv
        extra['movement'] = movement
        extra['prev_date'] = prev.get('date')
    js = 'window.ECNL_DATA = window.ECNL_DATA || {};\nwindow.ECNL_DATA[%s] = %s;\n' % (
        json.dumps(age), json.dumps(dict({'teams': teams, 'matches': matches}, **extra), separators=(',', ':'), ensure_ascii=False))
    open(os.path.join(OUT, age + '.js'), 'w', encoding='utf-8').write(js)
    print(age, 'provisional moved:', sum(t['moved'] for t in teams), '|', len(teams), 'teams,', sum(t['ranked'] for t in teams), 'ranked,', len(matches), 'played matches')

d = datetime.date.fromisoformat(SNAP)
META['snapshot'] = SNAP
META['label'] = 'Data through %s %d, %d' % (d.strftime('%b'), d.day, d.year)
_body = ',\n'.join('  %s: %s' % (json.dumps(k), json.dumps(v, ensure_ascii=False)) for k, v in META.items())
open(_mp, 'w', encoding='utf-8').write('window.ECNL_META = {\n%s\n};\n' % _body)
json.dump({'date': SNAP, 'ages': cur_snap}, open(os.path.join(HIST, SNAP + '.json'), 'w'), separators=(',', ':'))
print('wrote history/%s.json' % SNAP)
