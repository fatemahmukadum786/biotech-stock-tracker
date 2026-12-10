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
