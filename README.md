# Jazz Bassline Generator

A local web app that plays a synthesized walking bassline with swing drums, for practicing jazz improvisation.

- **Backend:** Python + FastAPI. Builds a fresh walking line for each chorus from preset chord forms.
- **Frontend:** React + TypeScript (Vite). Plays the line in the browser with Tone.js (Web Audio).

## Features

- Preset forms: Jazz Blues (12 bars) and Rhythm Changes (32 bars AABA)
- Any of the 12 keys
- Tempo from 60 to 300 BPM, adjustable while playing
- A fixed number of choruses (1–16), or loop forever with a new line every chorus
- A mixer with bass and drum volume and mute
- A one-bar hi-hat count-in

## Documentation

How each part of the app works is described in [`docs/`](docs/README.md): the music theory, presets and bassline generator, the HTTP API, the frontend's audio scheduling and engine, the UI, the third-party notices, testing, static analysis, and tooling.

## Requirements

- Python 3.11+
- Node.js 20+

## Setup

```bash
# Backend
python -m venv venv
venv/bin/pip install -r requirements.txt

# Frontend
cd frontend
npm install
```

## Run

Use two terminals, both started from the repo root:

```bash
# 1. API on http://localhost:8000
venv/bin/uvicorn app.main:app --reload --app-dir backend

# 2. Web app on http://localhost:5173 (proxies /api to the backend)
cd frontend && npm run dev
```

Open http://localhost:5173, choose a tune and key, and press **Play**.

## Tests

```bash
venv/bin/pytest                 # backend: theory, presets, generator, API
cd frontend && npm test         # frontend: scheduling, API client, engine, UI
cd frontend && npm run build    # type-check + production build
```

## Linting and formatting

Python code is linted and formatted with [Ruff](https://docs.astral.sh/ruff/). Its settings are in `pyproject.toml`: Ruff's default lint rules plus bugbear (`B`) and pyupgrade (`UP`). CI fails on any lint error or unformatted file.

```bash
venv/bin/ruff check .            # lint
venv/bin/ruff check --fix .      # lint and apply safe fixes
venv/bin/ruff format .           # format
venv/bin/ruff format --check .   # check formatting only
```

TypeScript and React code is linted with [oxlint](https://oxc.rs/docs/guide/usage/linter) and formatted with [oxfmt](https://oxc.rs/docs/guide/usage/formatter). Lint runs type-aware rules and fails on warnings too. CI fails on any lint problem or unformatted file. See [docs/frontend-static-analysis.md](docs/frontend-static-analysis.md).

```bash
cd frontend
npm run lint           # lint (type-aware, warnings fail)
npm run format         # format
npm run format:check   # check formatting only
```

## API

- `GET /api/presets` returns the available forms.
- `POST /api/bassline` takes `{"preset_id": "blues-f", "key": "F", "choruses": 2, "seed": 123}` and returns quarter-note events `{chorus, bar, beat, midi, duration_beats}`. `seed` is optional. The response includes the seed it used, so a line can be reproduced.

## How the line is built

- Each chord in a bar is a span.
- Beat 1 of a span is a chord tone, usually the root.
- The last beat approaches the next chord's target note: chromatically, by a scale step, or from its 5th.
- Beats in between walk through chord and scale tones.
- Notes stay between E1 and G3, and the line never repeats a note across a bar line.
