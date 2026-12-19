# MLS Academy Power Rankings

Static site: `index.html` is self-contained (all rankings data and club crests are embedded), plus `favicon.svg` and an empty `.nojekyll`.

## Publish on GitHub Pages
1. Create a repository and commit these files to the repo root (`index.html`, `favicon.svg`, `.nojekyll`, `README.md`).
2. Repo **Settings → Pages → Build and deployment → Source: Deploy from a branch**, branch `main`, folder `/ (root)`.
3. The site appears at `https://<user>.github.io/<repo>/` within a minute or two.

## Weekly update
Replace `index.html` with the newly built one (and `favicon.svg` only if the mark changes), commit, push. Pages redeploys automatically.

Club crests are trademarks of their clubs; this site is independent and not affiliated with MLS.
