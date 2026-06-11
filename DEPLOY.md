# Deploying ONE MORE FLOOR

This project is a fully static website. It can be published from the repository root on GitHub Pages without a build step.

Target repository:

```text
javiersanchz/one-more-floor
```

Primary GitHub Pages URL:

```text
https://javiersanchz.github.io/one-more-floor/
```

Optional prepared JS.ORG domain:

```text
https://one-more-floor.js.org/
```

Do not claim the JS.ORG domain is live until JS.ORG approves the subdomain and DNS is active.

Important current choice: the project keeps `CNAME.jsorg` instead of a root `CNAME` file so the primary GitHub Pages URL stays functional before JS.ORG approval. During testing, a root `CNAME` caused GitHub Pages to redirect `https://javiersanchz.github.io/one-more-floor/` to the inactive JS.ORG domain.

## Local QA before deploy

Run:

```bash
python3 -m http.server 8000
```

Open:

```text
http://localhost:8000/
```

Check:

- Landing page loads at `/`
- Normal play loads at `/play.html`
- Normal mode loads at `/play.html?mode=normal`
- Daily mode loads at `/play.html?mode=daily`
- Practice mode loads at `/play.html?mode=practice`
- Live metadata uses `https://javiersanchz.github.io/one-more-floor/`
- `preview.png` loads and is used by Open Graph/Twitter tags
- `404.html` uses relative links
- No console errors
- Mobile viewport shows compact HUD and touch controls
- Fullscreen button, pause, restart, upgrades, localStorage settings, and Daily copy result still work

## GitHub Pages setup

Use the `main` branch and publish from the repository root.

If the repository does not exist yet and GitHub CLI is authenticated:

```bash
git init
git branch -M main
git add .
git commit -m "Launch ONE MORE FLOOR website"
gh repo create javiersanchz/one-more-floor --public --source=. --remote=origin --push
```

If the repository already exists:

```bash
git remote add origin https://github.com/javiersanchz/one-more-floor.git
git branch -M main
git add .
git commit -m "Launch ONE MORE FLOOR website"
git push -u origin main
```

Then enable Pages from the root of `main`:

```bash
gh api \
  --method POST \
  repos/javiersanchz/one-more-floor/pages \
  -f source='{"branch":"main","path":"/"}'
```

If that API call reports that Pages already exists, update it instead:

```bash
gh api \
  --method PUT \
  repos/javiersanchz/one-more-floor/pages \
  -f source='{"branch":"main","path":"/"}'
```

If GitHub CLI is not authenticated, run this manually:

```bash
gh auth login
```

Then rerun the repository and Pages commands.

## JS.ORG custom domain preparation

This project includes:

```text
CNAME.jsorg
```

with exactly:

```text
one-more-floor.js.org
```

After JS.ORG approval, rename it:

```bash
mv CNAME.jsorg CNAME
git add CNAME CNAME.jsorg
git commit -m "Enable JS.ORG custom domain"
git push
```

JS.ORG requires a pull request to the `js-org/js.org` repository to request the subdomain. Do not submit that pull request unless you explicitly decide to do it later.

Until JS.ORG approval is merged and DNS is active, use:

```text
https://javiersanchz.github.io/one-more-floor/
```

Important tradeoff: a root `CNAME` file prepares GitHub Pages for the custom domain, but it can redirect the working GitHub Pages project URL to the custom domain before JS.ORG is live. Keep `CNAME.jsorg` as the prepared file until the JS.ORG process is complete.

## Static hosting alternatives

The site also works on Netlify, Cloudflare Pages, Vercel, itch.io HTML5 uploads, or any static file host. Keep `index.html`, `play.html`, `style.css`, and `game.js` at the published root.
