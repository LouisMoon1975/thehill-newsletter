# The Hemline Herald (trial)

Daily phone newsletter, kept in this repo beside The Hill. Nothing here is published yet.

- `scripts/collect.py`: RSS and Federal Register, keeps only articles whose link opens. Output: `data/collect/YYYY-MM-DD.json`.
- `scripts/fetch_prices.py`: daily closes from Yahoo Finance. Output: `site/data/prices.json`.
- `data/collect_log.md`: one block per day with kept/dropped counts, for the source trial.
- `site/`: the phone page. To be published through Cloudflare Pages, not GitHub Pages (it sits outside `docs/`).

`.github/workflows/hemline-collect.yml` runs both scripts at 04:40 ICT. The Hill routine runs at 05:53 ICT and only touches `docs/`.
