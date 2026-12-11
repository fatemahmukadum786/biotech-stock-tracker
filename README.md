# Biotech pitch tracker

A single-page tracker for a biotech watchlist: delayed prices and 52-week ranges, pins, per-stock research notes, clinical trial briefings with plain-language science, and hedge fund positions from SEC 13F filings (RTW, Commodore, Millennium).

- `index.html` — the page. It fetches everything in `data/`.
- `data/prices.json` — price snapshot (delayed, refreshed by Claude).
- `data/trials.json` — trial briefings per company.
- `data/holdings.csv` — 13F positions, Q3 vs Q2 2026, one row per fund and issuer.
- `data/signals.json` — takeover tells: 13D/13G filings (EDGAR) and a daily option-volume snapshot.

It is published as a Claude artifact. There, pins and notes save to your account (artifact `db` capability, collection `watch`, one document per ticker). Opened anywhere else, they save in the browser's localStorage.

Run locally: `python3 -m http.server` in this folder, then open http://localhost:8000.

Not investment advice.

## Publishing on GitHub Pages

The site is static (no build step). `.nojekyll` tells Pages to serve files as they are.

1. Settings → Pages → Build and deployment → Source: **Deploy from a branch**, Branch: **main**, folder **/ (root)** → Save.
2. After a minute the site is at `https://<user>.github.io/biotech-stock-tracker/`.

GitHub Pages for a private repository needs a paid plan (GitHub Pro or Team). Either way, the published site itself is public.
Public thoughts live in `data/thoughts.json` (newest first is not required; the page sorts by date). Use the "Write a thought" form on the Thoughts board to format an entry, then add it to that file on GitHub.
On the Pages site, pins and notes are saved in your browser only (localStorage); they are never written to the repo.
