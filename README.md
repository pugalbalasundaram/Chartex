<div align="center">

<img src="assets/banner.svg" alt="Chartex — Ask your data anything" width="100%"/>

**An AI data analysis studio that runs entirely in your browser.**
Drop a CSV → instant profile, insights, charts, cleaning tools and answers in plain English.

![JavaScript](https://img.shields.io/badge/JavaScript-vanilla-faf6ee?style=flat-square&labelColor=171410)
![No build step](https://img.shields.io/badge/build-none-ff5c1a?style=flat-square&labelColor=171410)
![Tests](https://img.shields.io/badge/tests-21%20passing-ff5c1a?style=flat-square&labelColor=171410)
![Gemini](https://img.shields.io/badge/Gemini-BYO%20key-ff8a50?style=flat-square&labelColor=171410)
![License](https://img.shields.io/badge/license-MIT-faf6ee?style=flat-square&labelColor=171410)

</div>

---

## The problem

Most people have data in CSVs and questions in their head — but the tools in between demand SQL, Python, or uploading sensitive files to a server. Chartex closes that gap: a complete analysis studio (profiling, statistics, charting, cleaning, natural-language Q&A, reporting) that runs **100% client-side**, demos instantly with built-in datasets, and only touches the network if you add your own Gemini key.

Chartex began as a Next.js + FastAPI + Pandas platform ("Charex — intelligent data analysis powered by Gemini"). This redesign completes the product as a self-contained web app: same vision, zero setup, works by opening one HTML file.

## Features

- **Instant demo** — three rich built-in datasets (Retail Sales 2026, Marketing Campaigns, People & Pay), seeded and deterministic, with realistic missing values and duplicates to clean
- **CSV upload** — drag & drop or file picker; real parser handling quoted fields, embedded commas/newlines, CRLF, BOM, and `,` `;` `\t` `|` delimiters
- **Data profiling** — inferred column types (number / date / category / boolean), missing %, unique counts, mean/median/range/outliers, top values, date spans, duplicate detection
- **Auto insights** — shape & completeness, quality issues, per-column stats, strongest correlation, category leader with share, monthly trend — all computed live, nothing hard-coded
- **Chart builder** — bar, line, donut, scatter, histogram; pick group/X, measure/Y and aggregation (sum/average/count/max/min); hand-built SVG in the dual-colour palette with animated bars
- **Ask your data** — natural-language questions answered from computed values with tables + charts: *"Top 5 region by revenue"*, *"Average salary by department"*, *"revenue trend over time"*, *"Correlation between spend and conversions"*, *"Any missing values?"* — plus smart suggestions generated from your columns
- **Gemini mode (optional)** — bring your own key in Settings; Gemini writes the answer from Chartex-computed statistics (schema + summaries + question only, never the full dataset), with labelled Demo fallback if unreachable
- **Cleaning studio** — drop duplicates, fill missing (median/mode), drop incomplete rows, trim whitespace, row filters (`> < ≥ ≤ = ≠ contains`), rename columns, before→after quality score, change log, reset, export cleaned CSV
- **Report & saved analyses** — one-click Markdown report (insights + column profiles + cleaning log), copy/download; save analyses to localStorage and reload them later
- **Design** — light editorial studio: warm paper / ink / vivid orange dual-colour system, Poppins everywhere, top pill navigation, typographic hero with a rotating 3D data orb (wireframe sphere, tilted orbit rings, orbiting data points, pointer parallax), flowing chart ribbons, KPI ribbon strip, insight timeline feed, organic rounded panels, moving animations with `prefers-reduced-motion` support, fully responsive (top nav → floating pill bottom nav)
- **Logo** — original geometric mark: an open **C** arc (the dataset, opened up) with an ascending orange peak inside (the insight), gradient-free, legible at favicon size; wordmark lockup in the header, footer and README banner

## Screenshots

| Dashboard | Ask your data |
|---|---|
| ![Dashboard](screenshots/dashboard.png) | ![Ask your data](screenshots/ask.png) |
| **Data & profiles** | **Chart builder** |
| ![Data](screenshots/data.png) | ![Charts](screenshots/charts.png) |
| **Cleaning studio** | **Settings / Gemini** |
| ![Cleaning](screenshots/cleaning.png) | ![Settings](screenshots/settings.png) |

## Architecture

```mermaid
flowchart TD
    U["👤 User<br/>CSV upload · sample data · questions"] --> APP["◎ Chartex App<br/>state + views + rendering"]
    APP --> CORE["⬢ Core Engine (pure JS)<br/>CSV parser · profiler · statistics"]
    CORE --> INS["✦ Insight Generator<br/>quality · correlation · leader · trend"]
    CORE --> QE["◉ Query Engine<br/>intent → aggregation → answer + chart spec"]
    CORE --> CL["⬡ Cleaning<br/>dedupe · fill · filter · rename · export"]
    QE --> DEMO["🛰️ Demo Mode<br/>local, offline, no key"]
    QE --> GEM["✨ Google Gemini<br/>bring your own key"]
    INS --> UI["💬 Studio UI<br/>KPIs · insights · table · ask thread"]
    DEMO --> UI
    GEM --> UI
    CORE --> CH["◫ SVG Charts<br/>bar · line · donut · scatter · histogram"]
    CH --> UI
    APP --> LS["▤ localStorage<br/>saved analyses · Gemini key"]
```

**How a question flows:** the query engine detects the measure, grouping column and aggregation in your question, runs the aggregation over the real rows, and returns an answer with a table and chart spec. In Demo Mode that answer is written locally from the computed numbers; with a Gemini key, Gemini rewrites it from the same statistics — the numbers never change, and the UI always labels which mode answered.

## Tech stack

| Layer | Choice |
|---|---|
| Language | Vanilla JavaScript (no framework, no build step) |
| Charts | Hand-built SVG (`js/charts.js`) |
| 3D hero | Canvas data-orb renderer — sphere points, orbit rings, orbiters (`js/hero3d.js`) |
| Core logic | Pure, DOM-free module (`js/core.js`) — unit-tested with `node --test` |
| AI | Google Gemini (optional, BYO key) + local rule-based query engine |
| Design | Poppins, paper `#faf6ee` / ink `#171410` / vivid orange `#ff5c1a` (strict dual-colour, tints only) |
| Storage | localStorage (saved analyses, key) — data never leaves the browser by default |

## Run it

```bash
# Option 1 — just open the file
open index.html            # macOS   (or double-click it)

# Option 2 — local server
python3 -m http.server 8000
# then visit http://localhost:8000
```

Try: **Ask your data → "Top 5 region by revenue"**, then **Cleaning → Drop duplicate rows → Export cleaned CSV**.

## Gemini key (optional)

1. Get a free key from [Google AI Studio](https://aistudio.google.com/apikey)
2. Open **Settings** in Chartex and paste it — it is stored only in your browser's localStorage, never in code
3. Ask a question; answers are labelled **Gemini**, with automatic labelled fallback to the Demo engine

## Tests

```bash
node --test   # 21 tests: CSV parsing, types, stats, correlation, profiling,
              # insights, query engine, cleaning, samples
```

## Project structure

```
Chartex/
├── index.html          # studio shell (top pill nav, orb hero, 7 views)
├── css/styles.css      # dual-colour design system, responsive
├── js/
│   ├── core.js         # pure engine: CSV, stats, insights, query, cleaning, samples
│   ├── charts.js       # SVG charts in palette
│   ├── hero3d.js       # rotating 3D data-orb canvas
│   └── app.js          # state, rendering, ask/Gemini, saved analyses
├── assets/             # logo, favicon, README banner (SVG)
├── screenshots/        # dashboard, data, charts, ask, cleaning, settings, mobile, tablet, full-app
└── tests/core.test.js  # node --test suite
```

## Data honesty

Sample datasets are synthetic, seeded and labelled "(sample)" — they exist so the studio demos instantly and cleaning tools have real issues to fix (missing ratings, duplicate rows). Every insight, chart and answer is computed from the active rows at runtime; nothing is pre-baked. Uploaded CSVs are parsed locally and never transmitted; Gemini mode sends only column schema, summary statistics and your question.

## Roadmap

- Excel (.xlsx) and JSON import
- Join two datasets; pivot-table builder
- Forecast view (moving average + seasonality) for date series
- Shareable analysis links (compressed state in URL)
- Optional FastAPI/Pandas backend mode for very large files (the original architecture)

## License

MIT © Pugal B
