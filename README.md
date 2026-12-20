# Jazz Bassline Generator

## ▶ [Try the live demo](https://jazz-bassline-generator-ww0h.onrender.com/)

**<https://jazz-bassline-generator-ww0h.onrender.com/>**

There's nothing to install and no account to create:

1. Open the link above in your browser.
2. If you see "Waking up the API server…", wait about a minute. The demo's free server sleeps when nobody is using it.
3. Choose a tune and key, turn your sound on, and press the **Play** button (▶).

To run the app on your own computer instead, see [Setup](#setup).

## About

A web app that plays a walking bassline with swing drums, for practicing jazz improvisation. It uses recorded bass and drum samples, with synthesized fallbacks.

- **Backend:** Python + FastAPI. Builds a fresh walking line for each chorus from preset chord forms.
- **Frontend:** React + TypeScript (Vite). Plays the line in the browser with Tone.js (Web Audio), and draws the chord chart with VexFlow.

## Features

- Preset forms: Blues (12 bars) and Rhythm Changes (32 bars AABA)
- Any of the 12 keys
- Tempo from 60 to 300 BPM, adjustable while playing
- A fixed number of choruses (1–16), or loop forever with a new line every chorus
- A mixer with bass and drum volume and mute
- A one-bar hi-hat count-in
- A drum fill at the end of each chorus, and a final flourish when the tune ends
- Sampled bass and drums (CC0), falling back to synthesized sounds per instrument if the samples can't load
- A lead-sheet chord chart drawn with VexFlow:
  - rhythm slashes, with chord symbols spelled for the chosen key (F#7 in D, Gb7 in Db)
  - treble clef and key signature on every line, four bars per line (two on narrow screens)
  - rehearsal letters and double barlines between sections
  - the beat being played is highlighted in time with the audio, and the page scrolls to follow it
- Editing on the chart: start from a copy of a preset or a blank chart, type any chord the app knows, add and delete bars (1–64), and mark sections
- Your own tunes, saved in the browser with their chords, key, tempo and choruses: save, load, edit, rename and delete them

## Documentation

How each part of the app works is described in [`docs/`](docs/README.md): the music theory, presets and bassline generator, the HTTP API, the frontend's audio scheduling and engine, the UI, chart editing and saved tunes, the third-party notices, testing, static analysis, and tooling.

## Requirements

These are only for running the app on your own computer. The [live demo](https://jazz-bassline-generator-ww0h.onrender.com/) needs just a browser.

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
venv/bin/pytest                 # backend (theory, presets, generator, API), sample files, sample script
cd frontend && npm test         # frontend: scheduling, samples, instruments, engine, UI
cd frontend && npm run build    # type-check + production build
```

### Accessibility checks

**Run all the accessibility checks whenever you build**, alongside the tests above, and before opening a pull request:

```bash
cd frontend && npm test         # includes the contrast tests (src/style.test.ts), which fail if a color pair drops below WCAG AA
cd frontend && npm run a11y     # build, then axe-core, contrast and color blindness in headless Chromium; reports only
```

`npm run a11y` never fails, and isn't part of CI: it lists what it finds, and **the developer decides how to address each finding**. Fix it, accept it with a reason (for example, two buttons that look alike to someone with deuteranopia but have different labels), or raise an issue.

It builds the app, serves it with `vite preview`, starts the backend if it isn't already running on port 8000, and checks the page in seven states: stopped, playing with the drums muted, editing the chart with an unknown chord typed, naming a tune to save, with the third-party notices open, and with the messages for a sleeping API server and for one that never wakes. The report is printed and saved to `frontend/a11y-report.md`, which isn't committed. It has:

- **Violations and Needs review** from [axe-core](https://github.com/dequelabs/axe-core): contrast, labels, keyboard access, ARIA and the other WCAG rules axe covers.
- **Color blindness:** every text color axe measured, and the palette's text-on-gradient pairs that axe can't measure, simulated as seen with protanopia, deuteranopia, tritanopia and achromatopsia. Text that drops below WCAG AA is listed with its ratio before and after. Things told apart by color (Play vs Stop, a mute button on vs off, focus outlines, sliders and the chord chart's current-beat highlight against the panel) are listed with their color difference, and flagged below 10 (CIEDE2000), with the other cues that tell them apart.

**One-time setup.** `npm install` adds Playwright, but not a browser. The check runs in Playwright's **headless Chromium** (Chrome Headless Shell), which you download once:

```bash
cd frontend
npx playwright install --only-shell chromium   # headless Chromium only, about 300 MB on disk
sudo npx playwright install-deps chromium      # Ubuntu or WSL: the system libraries it needs (once per machine)
```

- `--only-shell` skips the full, windowed Chromium, which the check doesn't use. Plain `npx playwright install chromium` works too, but downloads both.
- The browser goes into Playwright's cache (`~/.cache/ms-playwright` on Linux, `~/Library/Caches/ms-playwright` on macOS, `%LOCALAPPDATA%\ms-playwright` on Windows), not into the project. Each Playwright version needs its own browser build, so after an update to the `playwright` package, run the install command again; the check tells you if it's missing.
- Without the system libraries, Chromium fails to start with an error such as `libnspr4.so: cannot open shared object file`. `install-deps` installs them with `apt`, so it needs `sudo`. macOS and Windows don't need this step.
- To remove the browser later: `npx playwright uninstall`.

It needs Node.js 22.18 or newer, which runs the TypeScript script directly. It can't check how readable a font is, or screen readers. Text over a gradient (the Play and Stop buttons, the title) is checked from the palette colors in `App.css`, in both `src/style.test.ts` and the color-blindness section.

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
- `GET /api/chart?preset_id=rhythm-bb&key=D` returns the chord chart for a key: `{preset_id, key, sections: [{label, start_bar}], bars: [[{symbol, beats}]]}`.
- `POST /api/bassline` takes `{"preset_id": "blues-f", "key": "F", "choruses": 2, "seed": 123}` and returns quarter-note events `{chorus, bar, beat, midi, duration_beats}`. `seed` is optional. The response includes the seed it used, so a line can be reproduced.

## Instrument samples

The app plays recorded samples from two CC0 (public domain) libraries. The credits and file list are in [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md).

- **Bass:** Meatbass by Karoryfer Lecolds. A plucked upright bass, with four recordings of every third semitone that the app plays in turn, and the same room reverb as the drums.
- **Drums:** Virtuosity Drums v0.925 by Versilian Studios LLC and Karoryfer Lecolds. Ride, softer ride for the skip note, pedal hi-hat and kick, plus snare, toms, crash and a harder kick for the flourishes, each a blend of five mics with four recordings that the app varies at random, with a room reverb. See [`docs/instrument-samples.md`](docs/instrument-samples.md).

Every sample is stored as MP3, and as Ogg Vorbis for browsers that decode MP3 late; the app checks at startup and picks one. The files are in `frontend/public/samples/` (about 5 MB), and that folder's [README](frontend/public/samples/README.md) describes them. The status line below the controls shows whether the samples loaded. If an instrument's samples fail to load, that instrument uses the synthesizer instead and the status line says so.

`scripts/prepare_samples.py` regenerates the folder from the original libraries. Put them in `assets/` (ignored by git) and run it from the repo root:

```bash
venv/bin/python scripts/prepare_samples.py
```

## How the line is built

- Each chord in a bar is a span.
- Beat 1 states the chord, and beat 4 leads into the next bar's first note.
- A chord lasting a whole bar plays a named pattern chosen for where the next root is, such as the walk up `F G Ab A → Bb`, the arpeggio `F A C Eb → F` or a two-bar boogie. Each pattern is a row in a table, with a weight for how common it is.
- A rising pattern can drop an octave after beat 1 and carry on rising, so the line doesn't run out of neck.
- With two chords in a bar, each plays its root, then a note that leads into the next root (most often a half step below it).
- In a loop, the last bar leads back to the opening note so it joins smoothly. After a fixed number of choruses, the line ends on the root of the last chord instead, such as `F A C F`.
- Notes stay between E1 and G3, and the line never repeats a note across a bar line.
