# WAREE information — notes for Claude Code

Thai water-news hub: React 19 + Vite + TypeScript, deployed as a static site to GitHub Pages at https://wareeiformation.com (custom domain; `yakukami.github.io/waree-information/` redirects there).

## Commands
- `npm install` then `npm run dev` (or `npm run dev:live` to fetch real news first)
- `npm run build` (runs `tsc -b`), `npm run lint` (oxlint)
- `npm run fetch-news` writes `public/news.json` from the RSS feeds in `scripts/news-config.json`

## Layout
- `src/App.tsx`, `src/App.css`: homepage. `src/data/liveNews.ts` loads `news.json` and fills the sections; `src/data/homepage.ts` holds placeholders.
- `src/components/RiskMap.tsx` + `riskMapScene.ts`: 3D province map drawn with WebGL (three.js, lazy-loaded) with numbered pins from `public/risk-points.json` overlaid as DOM. Rotation copies hamsterhub.co's map: OrbitControls, orthographic camera, drag spins and tilts (0.15–0.85 rad), no damping/wheel zoom/pan, two fingers rotate on touch screens. Province shapes are `src/data/thai-provinces.json`, built by `scripts/build-province-map.mjs` from geoBoundaries THA ADM1 (OpenStreetMap, ODbL; the map credit is in the footer and must stay); rivers from Natural Earth 10m river centerlines (public domain) plus Nan, Wang, Kok, Pa Sak, Tha Chin, Bang Pakong and Tapi from OpenStreetMap (Overpass query in the script header), clipped to the land.
- `src/components/PollPanel.tsx`, `src/lib/pollRotation.ts`: one poll per person, changing every 10 minutes (per-person seeded order, pick kept for the whole slot).
- `src/lib/community.ts`: login + polls. Uses Supabase when `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are set, otherwise a demo mode stored in localStorage. `src/lib/auth.tsx` is the auth context; `src/components/MemberPanel.tsx` is the login popover.
- `supabase/schema.sql`: tables, RLS, `create_poll()` and `poll_results()`. Voters are never readable by others.
- `.github/workflows/fetch-news.yml`: hourly fetch + commit `news.json` + deploy to Pages (reads repo variables `SUPABASE_URL`, `SUPABASE_ANON_KEY`).

## Rules from the owner
- Do not change the existing visual style. New UI reuses existing classes and tokens (`side-note`, `section-heading`, `section-overline`, black buttons, `--ink`, `--accent`). Above the risk map the page was checked pixel-identical to the owner's version.
- Mobile rules live in the `max-width: 680px` blocks at the end of `App.css`; phone-portrait header is in the `orientation: portrait` block.
- Every point in `risk-points.json` must cite a source (`source` + `sourceUrl`) and its `detail` may only state what that source reports; points without a source are removed. Coordinates are approximate areas, not sampling sites. Mark any test data `"example": true` and never present it as real.
- Hub shows headline, short summary, source and a link to the original article.

## Not done yet
- Supabase project `waree` (ref `fnqecxwbkqcxuicnxlcn`) is live with `schema.sql` applied and email confirmation off; `.env.local` points to it. Repo variables `SUPABASE_URL` / `SUPABASE_ANON_KEY` are set; Auth Site URL is `https://wareeiformation.com/` (redirect URLs: that, the old github.io address, and `http://localhost:5199/`).
- Domain `wareeiformation.com` (note: no second "n") is registered at Cloudflare Registrar; DNS there is DNS-only (grey cloud) A/AAAA records to GitHub Pages plus `www` CNAME to `yakukami.github.io`. Builds use `BASE_PATH: /` because the site is served from the domain root.
- Google sign-in works (OAuth client "WAREE information (Supabase)" in the owner's Google Cloud project `faipa`, so Google's consent screen shows faipa's branding). Facebook sign-in is coded but hidden (`ready: false` in `MemberPanel.tsx`) until the Facebook provider is set up in Supabase.
- Risk points come from news reports; official monitoring data (e.g. Pollution Control Department) is not wired in yet.
- No automated tests in the repo yet; flows were checked with Playwright outside it.
