# ECNL Girls Power Rankings site

Static site (no build step, no framework). Works on GitHub Pages and by opening `index.html` locally.

## Deploy to GitHub Pages
1. Put these files at the root of a repo (or in `/docs`): `index.html`, `assets/`, `data/`, `tools/`, `README.md`.
2. Repo Settings > Pages > Deploy from a branch > choose the branch and `/ (root)` (or `/docs`).
3. The site appears at `https://<user>.github.io/<repo>/`. Links like `.../#u17` open a specific age group.

## Refresh the data / Weekly refresh
1. Replace the CSVs in a folder laid out as `<src>/u13|u14|u15|u16|u17|u19/{rankings.csv,matches.csv}` (u19 = U18/19).
2. Run `python3 tools/build_data.py <src> <YYYY-MM-DD data date>`. It writes `data/u*.js`, updates `data/meta.js`, and writes a snapshot `data/history/<date>.json`. It automatically picks up the most recent earlier snapshot in `data/history/` (or use `--prev <file>`).
3. Commit the data files AND the new `data/history/<date>.json`.

Movement arrows (up/down/no change/NEW next to the rank) appear automatically once a previous snapshot exists; they compare with the previous refresh, whatever its date. Moves are computed per list (view) on display ranks (so the provisional rule is included). A team that was not ranked in that list before shows NEW (e.g. Midwest teams when they join the U15 National Ranking). With no earlier snapshot nothing is shown. Keep every snapshot file in `data/history/`.

## U15 views and editable text
- U15 shows pills: "National Ranking" (the largest ranked group; today the 56-team San Diego-linked group) plus one list per conference (`conference` column). URLs: `#u15`, `#u15/midwest`, `#u15/northwest`, etc.
- Pill order and default view are set in `data/meta.js`: `u15NationalPosition` (`"last"` or `"first"`) and `u15DefaultView` (a view slug such as `"mid-atlantic"`, or `"national"`). `#u15` with no view opens the default; `#u15/national` always works. **When the U15 groups merge after spring National Events, set `u15NationalPosition` to `"first"` and `u15DefaultView` to `"national"`.**
- All display text is in `data/meta.js`: `nationalLabel`, `nationalNote`, `confNote`, `confNotInNational`, `recordsNote`. Edit them there; `build_data.py` keeps your edits and only refreshes `snapshot` and `label`.
- When spring games merge the U15 groups into one ranked group, the National Ranking view automatically shows the whole group; set `nationalNote` to `""` to remove the note.
- Conference lists order by power; their "Conf. rank" is within the conference. Records-only conferences show W-D-L, games and goals for/against with no rank.

## Other display text
- Team-name suffix cleanup (e.g. "ECNL G2011/12"): `clean()`/`SUFFIX` in `tools/build_data.py`.
- Rows with `ranked = no` in rankings.csv appear under "Records only" (non-U15 ages). Provisional teams are ranked with a "P" badge but held outside the top 10 of their group (display rule only).
