# 🍪 Biotech Bites

**Live site:** https://fatemahmukadum786.github.io/biotech-stock-tracker/

A biotech watchlist in bite-size pieces: prices, the science behind each drug, FDA dates, what specialist hedge funds are doing, and signs a company could be bought.

## What's on the site

**Stocks.** One card per stock with the latest price, daily change, market cap and 52-week range. Cards also show PDUFA dates, takeover flags and each fund's position (shares, calls or puts). Click a card to open:
- **Trials and science:** each drug in plain language, the latest readout, next catalysts, FDA decisions and ClinicalTrials.gov links.
- **Fund holders:** RTW, Commodore and Millennium positions from 13F filings, Q3 vs Q2 2026.
- **Takeover tells:** Schedule 13D/13G filings and an options-activity snapshot.
- **Thoughts:** published takes on that stock.
- **My notes (private):** your own research notes. See [Privacy](#privacy).

You can pin stocks to keep them first, filter by sector or by "With takeover tells", add a ticker, and search by stock, drug or fund.

**Funds.** Each fund's 13F holdings, filterable by new, added, cut, exited, or puts and calls. Also on this page:
- **Takeover tells:** a table across the watchlist covering 13D stakes, specialist 5%+ holders, RTW/Commodore buying in names under $10B, and unusual option volume.
- **Specialist moves:** RTW's and Commodore's biggest new or added positions across everything they hold.

**Catalysts.** Trial readouts, filings and PDUFA dates by quarter, with PDUFA dates highlighted. You can filter to one stock or to PDUFA dates only.

**Thoughts.** Public, read-only takes on the watchlist, newest first, each tagged bullish, bearish or watching.

## Posting a thought

1. On the site, open **Thoughts**, then **Write a thought**.
2. Pick the stock and a stance, then write a headline and your take. A blank line starts a new paragraph.
3. Click **Prepare to publish**, then **Copy entry**.
4. Click **Open thoughts.json on GitHub**. Paste the entry inside the `[ ]`, add a comma between entries, and commit.
5. The site updates in about a minute.

Each entry in `data/thoughts.json` looks like this:

```json
{
  "ticker": "VRDN",
  "date": "2026-12-11",
  "stance": "bull",
  "title": "Headline",
  "body": "First paragraph.\n\nSecond paragraph."
}
```

`stance` is `bull`, `bear` or `watch`. Order doesn't matter, because the site sorts entries by date.

## Privacy

- **Notes and pins are private.** On this website they are saved only in your own browser (localStorage). They are never written to the repo, and visitors can't see them. Clearing your browser data erases them, and they don't move between devices.
- In the Claude artifact version of the tracker, notes and pins are saved to your Claude account instead.
- **Thoughts are public.** Anything in `data/thoughts.json` is visible to anyone.

## Files

| File | What it holds |
|---|---|
| `index.html` | The whole site: layout, styles and code. No build step. |
| `data/prices.json` | Price snapshot, sector and blurb per stock (delayed). |
| `data/trials.json` | Trial briefings, science summaries, catalysts and FDA decisions (`regulatory`). |
| `data/holdings.csv` | 13F positions for RTW, Commodore and Millennium, Q3 vs Q2 2026. |
| `data/signals.json` | 13D/13G filings from SEC EDGAR and an option-volume snapshot. |
| `data/thoughts.json` | Published thoughts. |
| `.nojekyll` | Tells GitHub Pages to serve the files as they are. |

## Data sources and limits

- **Prices:** delayed snapshots, not live quotes.
- **13F:** SEC EDGAR. 13F filings show positions at quarter end and are filed up to 45 days later. For options they report the shares underlying the contracts, without strikes or expiries.
- **13D/13G:** SEC EDGAR full-text search.
- **Option volume:** optioncharts.io, a one-day snapshot per stock.
- **Labels:** items marked "estimate" on the site are inferences, not stated by the source.

Not investment advice.

## Running locally

Run `python3 -m http.server` in this folder, then open http://localhost:8000.

## Publishing

GitHub Pages deploys from the root of `main`, so every push updates the live site within a minute or two.
