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
    'clubAges': ['u16', 'u17', 'u19'],
    'clubMinAges': 2,
    'clubsNote': ("Club ranking: each club's U16, U17 and U18/19 teams are scored against the other teams in their age group. "
                  "The club score is the average across the three. Clubs need a ranked team in every one of these age groups. "
                  "U15 will be added once spring National Events connect its conferences. "
                  "P marks a club whose team in one of these ages is provisional."),
    'clubsNoteShort': "Average strength of each club's U16\u2013U18/19 teams.",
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
AGE_TEAMS = {}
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
    AGE_TEAMS[age] = teams
    print(age, 'provisional moved:', sum(t['moved'] for t in teams), '|', len(teams), 'teams,', sum(t['ranked'] for t in teams), 'ranked,', len(matches), 'played matches')


# ---------------------------------------------------------------------------
# Club ranking (data/clubs.js)
# Method: z = (power - mean) / sd (population sd) over the ranked teams of an age's single ranked group.
# Per club and age use the best (lowest display rank) ranked team. Club score = mean z over the counted ages
# (META['clubAges']); a club is ranked only if it has a ranked team in EVERY counted age. P = any counted team
# is provisional (flag only). Needs <src>/<age>/club_map.csv (team_id, club_id, name_last_season).
import statistics
AGE_LABEL = {'u13': 'U13', 'u14': 'U14', 'u15': 'U15', 'u16': 'U16', 'u17': 'U17', 'u19': 'U18/19'}

def load_club_map(age):
    f = os.path.join(SRC, age, 'club_map.csv')
    if not os.path.exists(f):
        return {}
    return {r['team_id']: r for r in csv.DictReader(open(f, encoding='utf-8'))}

COLOR_WORDS = {'blue', 'white', 'navy', 'green', 'red', 'black', 'royal', 'gold', 'premier', 'platinum', 'elite'}
KEEP_CAPS = {'ECNL', 'ECRL', 'NCFC', 'MVLA', 'USA', 'AFC', 'SUSA', 'FCV', 'SOLAR', 'DELCO'}  # brand names written in capitals
def norm_caps(w):
    return w.title() if (len(w) > 4 and w.isalpha() and w.isupper() and w not in KEEP_CAPS) else w
def strip_color(n):
    w = n.split()
    while len(w) > 1 and w[-1].lower() in COLOR_WORDS:
        rest = w[:-1]
        # never cut a name down to one ordinary word ('Ohio Premier' stays); an abbreviation is fine ('PDA Blue' -> 'PDA')
        if len(rest) == 1 and not rest[0].isupper():
            break
        w.pop()
    return ' '.join(w)

def club_name(names):
    """names: team names of one club. Trailing colour / second-team words are dropped, then identical -> that name;
    else the longest common word prefix (e.g. 'Sting Black'/'Sting Royal' -> 'Sting'); else the most common name."""
    names = [strip_color(n) for n in names]
    uniq = sorted(set(names), key=lambda n: (-names.count(n), len(n)))
    if len(uniq) == 1:
        out = uniq[0]
    else:
        words = [n.split() for n in uniq]
        pre = []
        for tup in zip(*words):
            if len(set(w.lower() for w in tup)) == 1:
                pre.append(tup[0])
            else:
                break
        out = ' '.join(pre) if pre and len(' '.join(pre)) >= 3 else uniq[0]
    return ' '.join(norm_caps(w) for w in out.split())

def group_label(raw):
    return re.sub(r'\s*\[cluster \d+\]', '', re.sub(r'^Separate group:\s*', '', raw)).strip()

def apply_display_rule(items, key_rank='model_rank'):
    """Provisional items that would land in 1-10 are listed after the 10th non-provisional item (relative order kept);
    fewer than 10 non-provisional -> after all of them. Sets display_rank (1..N) and moved."""
    items.sort(key=lambda c: c[key_rank])
    order, held, nonprov = [], [], 0
    for c in items:
        if c['prov'] and nonprov < 10:
            held.append(c)
        else:
            order.append(c)
            if not c['prov']:
                nonprov += 1
            if nonprov == 10 and held:
                order.extend(held); held = []; nonprov = 11
    order.extend(held)
    for i, c in enumerate(order, 1):
        c['display_rank'] = i
        c['moved'] = bool(c['prov'] and i > c[key_rank] and c[key_rank] <= 10)
    return order

club_ages = [a for a in META.get('clubAges', []) if a in AGES]
min_ages = int(META.get('clubMinAges', 2))
use_ages = []
for a in club_ages:
    teams = AGE_TEAMS[a]
    n_groups = len({t['region'] for t in teams if t['ranked']})
    if n_groups != 1:
        print('WARNING: %s has %d ranked groups; it is NOT included in the club ranking (add it after its groups merge).' % (a, n_groups))
        continue
    use_ages.append(a)
min_ages = min(min_ages, len(use_ages)) if use_ages else min_ages
clubs_out = {'ages': [{'key': a, 'label': AGE_LABEL[a]} for a in use_ages], 'minAges': min_ages, 'clubs': [], 'unranked': []}
if use_ages:
    per, names_by_club, any_team, skipped = {}, {}, {}, []
    for a in use_ages:
        cmap = load_club_map(a)
        rk = [t for t in AGE_TEAMS[a] if t['ranked']]
        pw = [t['power'] for t in rk]
        mu, sd = statistics.mean(pw), statistics.pstdev(pw)
        for t in AGE_TEAMS[a]:           # every team in the age, ranked or not (for missing-age reasons)
            row = cmap.get(t['id'])
            if row:
                any_team.setdefault(row['club_id'], {}).setdefault(a, []).append(t)
        for t in rk:
            row = cmap.get(t['id'])
            if not row:
                skipped.append((a, t['name'])); continue
            cid = row['club_id']
            e = {'team': t['name'], 'id': t['id'], 'rank': t['rank'], 'wdl': t['wdl'], 'power': t['power'],
                 'prov': t['prov'], 'z': (t['power'] - mu) / sd}
            per.setdefault(cid, {}).setdefault(a, []).append(e)
            names_by_club.setdefault(cid, []).append(t['name'])
    if skipped:
        print('WARNING: ranked teams with no club id (left out):', skipped)
    # other (not counted) age groups
    other = {}
    for oa in ('u13', 'u14', 'u15'):
        if oa in use_ages or oa not in AGE_TEAMS:
            continue
        cmap = load_club_map(oa)
        for t in AGE_TEAMS[oa]:
            row = cmap.get(t['id'])
            if not row: continue
            if oa == 'u15':
                if t['ranked']:
                    parts = []
                    if t.get('nat'): parts.append('National #%d' % t['rank'])
                    if t.get('cr'): parts.append('%s #%d' % (t['conf'], t['cr']))
                    label = ' \u00b7 '.join(parts)
                else:
                    label = 'Records only (%s)' % t['conf']
            else:
                label = ('Rank #%d' % t['rank']) if t['ranked'] else 'Records only'
            other.setdefault(row['club_id'], []).append({'age': oa, 'agelabel': AGE_LABEL[oa], 'team': t['name'], 'id': t['id'], 'label': label, 'wdl': t['wdl']})
    def reason(cid, a):
        ts = any_team.get(cid, {}).get(a, [])
        if not ts:
            return 'no team'
        if all((t['games'] or 0) == 0 for t in ts):
            return 'no games played yet'
        return 'not yet connected to the national group (%s)' % group_label(ts[0]['region'])
    ranked_c, unr = [], []
    for cid, byage in per.items():
        best = {a: min(v, key=lambda e: e['rank']) for a, v in byage.items()}
        c = {'cid': cid, 'name': club_name(names_by_club[cid]), 'ages': {}, 'missing': {}, 'other': other.get(cid, [])}
        for a, e in best.items():
            c['ages'][a] = {k: e[k] for k in ('team', 'id', 'rank', 'wdl', 'power', 'prov')}
        for a in use_ages:
            if a not in best:
                c['missing'][a] = reason(cid, a)
        c['n_ages'] = len(best)
        if c['n_ages'] >= min_ages:
            c['score'] = sum(e['z'] for e in best.values()) / len(best)
            c['prov'] = any(c['ages'][a]['prov'] for a in c['ages']) or bool(c['missing'])
            ranked_c.append(c)
        else:
            unr.append(c)
    ranked_c.sort(key=lambda c: (-c['score'], c['name']))
    for i, c in enumerate(ranked_c, 1):
        c['model_rank'] = i
    ranked_c = apply_display_rule(ranked_c)
    for c in ranked_c:
        c['rank'] = c['display_rank']; c['score'] = round(c['score'], 4); del c['display_rank']
    cur_snap['clubs'] = {c['cid']: {'rank': c['rank'], 'ranked': True} for c in ranked_c}
    pc = (prev or {}).get('clubs')
    if pc is not None:
        clubs_out['prev_date'] = prev.get('date')
        for c in ranked_c:
            pr = pc.get(c['cid'])
            c['mv'] = {'m': pr['rank'] - c['rank']} if pr and pr.get('ranked') and pr.get('rank') is not None else {'new': True}
    unr.sort(key=lambda c: c['name'])
    clubs_out['clubs'] = ranked_c
    clubs_out['unranked'] = unr
    print('clubs: %d ranked (%d with all ages, %d partial), %d not yet ranked, over %s' % (
        len(ranked_c), sum(1 for c in ranked_c if not c['missing']), sum(1 for c in ranked_c if c['missing']), len(unr), use_ages))
open(os.path.join(OUT, 'clubs.js'), 'w', encoding='utf-8').write(
    'window.ECNL_CLUBS = %s;\n' % json.dumps(clubs_out, separators=(',', ':'), ensure_ascii=False))

d = datetime.date.fromisoformat(SNAP)
META['snapshot'] = SNAP
META['label'] = 'Data through %s %d, %d' % (d.strftime('%b'), d.day, d.year)
_body = ',\n'.join('  %s: %s' % (json.dumps(k), json.dumps(v, ensure_ascii=False)) for k, v in META.items())
open(_mp, 'w', encoding='utf-8').write('window.ECNL_META = {\n%s\n};\n' % _body)
_clubs_snap = cur_snap.pop('clubs', {})
json.dump({'date': SNAP, 'ages': cur_snap, 'clubs': _clubs_snap}, open(os.path.join(HIST, SNAP + '.json'), 'w'), separators=(',', ':'))
print('wrote history/%s.json' % SNAP)

# Cache-busting: stamp every local CSS/JS link in index.html with a version so
# browsers and GitHub Pages fetch fresh files after each refresh.
import re as _re, time as _time
_ver = _time.strftime('%Y%m%d%H%M')
_ip = os.path.join(os.path.dirname(OUT), 'index.html')
_html = open(_ip, encoding='utf-8').read()
_html = _re.sub(r'((?:href|src)="(?:assets|data)/[^"?]+\.(?:css|js))(?:\?v=[^"]*)?"', r'\1?v=%s"' % _ver, _html)
open(_ip, 'w', encoding='utf-8').write(_html)
print('stamped index.html assets with v=%s' % _ver)
