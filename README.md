# ONE MORE FLOOR

ONE MORE FLOOR is a polished static browser game and launch website for a fast neon arcade roguelite. Players climb an endless procedural tower floor by floor, collect shards, dodge hazards, survive until the portal opens, and choose upgrades after each clear.

Primary planned URL:

- `https://javiersanchz.github.io/one-more-floor/`

Optional prepared custom domain:

- `https://one-more-floor.js.org/`

The JS.ORG domain is prepared in documentation and metadata, but it will only work after JS.ORG approves the subdomain and DNS is active. The deployable custom-domain file is currently stored as `CNAME.jsorg` instead of root `CNAME` because enabling root `CNAME` before JS.ORG approval makes GitHub Pages redirect the working project URL to an inactive domain.

## Play

Open `index.html` for the launch page, then choose:

- `play.html` for normal play
- `play.html?mode=normal` for normal play
- `play.html?mode=daily` for the date-based daily seed
- `play.html?mode=practice` for score-disabled practice

The project has no build step and uses no external libraries, CDNs, fonts, images, analytics, trackers, package managers, or web requests.

## Local run

From the project root:

```bash
python3 -m http.server 8000
```

Then open:

```text
http://localhost:8000/
```

You can also open `index.html` directly in a modern browser, but the local server better matches GitHub Pages behavior.

## Controls

- Move: WASD or arrow keys
- Dash: Space
- Pause: P
- Restart after game over: R
- Mobile: left virtual joystick and right dash button

## Game features

- Endless neon tower with compact 25-35 second arenas
- Procedural floor layouts, obstacles, shards, enemies, hazards, and portals
- Smarter Chaser enemies with lightweight navigation around obstacles
- Daily seed challenge based on the current local date
- Practice mode with score disabled
- Upgrade cards after each cleared floor
- Common, Rare, and Epic upgrade labels
- Milestone floors every 5 floors with stronger visuals and higher rewards
- Combo feedback, portal-open pulse, particles, screen shake, and synthesized WebAudio effects
- Best score, best floor, and settings saved with safe `localStorage` fallbacks
- Game-over run summary with shards collected, highest combo, floors cleared, chosen upgrades, mode, and seed

## Website structure

- `index.html` - futuristic landing page
- `play.html` - playable game page
- `style.css` - shared landing/game styles
- `game.js` - Canvas game logic
- `404.html` - themed GitHub Pages fallback
- `.nojekyll` - disables Jekyll processing
- `CNAME.jsorg` - prepared JS.ORG custom domain target; rename to `CNAME` only after approval
- `robots.txt` and `sitemap.xml` - crawler hints
- `preview.svg` - local social preview image
- `DEPLOY.md` - deployment guide

## Known limitations

- Daily mode is local-date based rather than server synchronized.
- The optional JS.ORG domain is not live until the JS.ORG pull request is approved. Keep `CNAME.jsorg` renamed as `CNAME` only once the subdomain is active.
- The game uses procedural Canvas shapes rather than sprite art.
- Very high floors are intentionally intense, though hazard placement and Chaser navigation are designed to stay fair.

## Future improvements

- Boss floors every 10 floors
- More rare upgrade synergies
- Colorblind-friendly palette options
- Seed sharing UI
- Run history and leaderboard-style local stats
