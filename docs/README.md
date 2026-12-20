# Documentation

This folder describes how the Jazz Bassline Generator works, one document per component. For setup, running the app and the basic commands, see the [main README](../README.md).

## Architecture

The app has two parts that run locally:

- **Backend** (`backend/app/`): a Python FastAPI server. It knows the chord forms and composes the walking bassline. It produces notes only; it makes no sound.
- **Frontend** (`frontend/src/`): a React + TypeScript single-page app built with Vite. It shows the controls, fetches basslines from the backend, and plays them with swing drums in the browser using Tone.js (Web Audio), with recorded bass and drum samples from `frontend/public/samples/`. It also shows the tune's chord chart, drawn with VexFlow. A Vite plugin (`frontend/plugins/`) also writes the license notices of the bundled npm packages and of the sample libraries to a static file, which the page shows in a modal.

In development, the Vite dev server (port 5173) proxies every `/api` request to the backend (port 8000), so the frontend always calls relative URLs such as `/api/presets`.

## Components

| Document | Source | What it covers |
|---|---|---|
| [Music theory](backend-theory.md) | `backend/app/theory.py` | Note names, chord symbols, chord tones, scales, transposition, spelling for a key |
| [Presets](backend-presets.md) | `backend/app/presets.py` | The built-in chord forms, their sections, and how they're transposed |
| [Bassline generator](backend-generator.md) | `backend/app/generator.py` | The walking-bass algorithm and the rules it follows |
| [HTTP API](backend-api.md) | `backend/app/main.py`, `models.py` | Endpoints, request and response schemas, errors |
| [Frontend API client](frontend-api-client.md) | `frontend/src/api.ts` | Typed `fetch` wrappers for the backend and the notices file, and error handling |
| [Waking the server](server-wake.md) | `frontend/src/serverWake.ts` | Noticing that the API server is asleep, waiting for it, and repeating the request |
| [Audio scheduling](frontend-schedule.md) | `frontend/src/audio/schedule.ts` | Pure timing helpers: note conversion, drum patterns, transport positions |
| [Chord chart](frontend-chord-chart.md) | `frontend/src/notation/`, `components/ChordChart.tsx` | The lead-sheet chord chart: layout, drawing with VexFlow, the component |
| [Chart editing](frontend-chart-editing.md) | `frontend/src/tune/`, `components/ChartSpots.tsx`, `ChartToolbar.tsx`, `BarTools.tsx` | Editing a tune on the chart: typed chord symbols, the text box, bars and sections, undo |
| [Saved tunes](frontend-saved-tunes.md) | `frontend/src/tune/storage.ts`, `components/TuneTools.tsx`, `NameDialog.tsx` | Keeping the user's tunes in the browser's storage: saving, loading, renaming, deleting |
| [Instruments](frontend-instruments.md) | `frontend/src/audio/instruments.ts`, `samples.ts`, `format.ts` | Sampled bass and drums, their synth fallbacks, the sample file manifest, and choosing MP3 or Ogg Vorbis |
| [Audio engine](frontend-audio-engine.md) | `frontend/src/audio/engine.ts` | Tone.js playback: loading the instruments, reverb, mixer, fixed and looping playback |
| [User interface](frontend-ui.md) | `App.tsx`, `soundStatus.ts`, `components/Controls.tsx`, `components/WakeGate.tsx`, `components/IconButton.tsx`, `components/icons.ts`, `App.css` | Page state, controls, the sleeping-server message, icons and tooltips, sound status line, chord chart panel, footer, Art Deco styling |
| [Instrument samples](instrument-samples.md) | `frontend/public/samples/`, `scripts/prepare_samples.py` | Which recordings are used, how they're prepared and encoded, the sound settings, and how they were chosen |
| [Third-party notices](third-party-notices.md) | `frontend/plugins/thirdPartyNotices.ts`, `components/ThirdPartyNotices.tsx` | The license list of npm packages and sample libraries, built at build time, and the modal that shows it |
| [Testing](testing.md) | `backend/tests/`, `frontend/**/*.test.*` | What the test suites cover and how they're built |
| [Frontend static analysis](frontend-static-analysis.md) | `frontend/.oxlintrc.json`, `.oxfmtrc.json`, `tsconfig*.json` | oxlint, oxfmt and type checking: rules, commands, common fixes |
| [Tooling and CI](tooling-and-ci.md) | `pyproject.toml`, `.github/workflows/ci.yml`, … | Linters, formatters, build, GitHub Actions |
| [Deployment plan](deployment.md) | Render (hosting) | The live demo's addresses, and the plan for finishing it: hosting, phases, what to check |

## What happens when you press Play

1. **Controls → App.** The Play button calls `App`'s `onPlay`, which passes the selected tune, key, tempo, chorus count and loop setting to `AudioEngine.play()`.
2. **Engine → API client.** The engine starts the browser's audio (`Tone.start()`) and calls `fetchBassline()`. The instruments were already loading since the page opened (`preload()`); the engine waits for them as well. It asks for every chorus at once, or for just one chorus in loop mode. If the server is asleep, the page says so and [waits for it](server-wake.md).
3. **API client → backend.** `POST /api/bassline` with the preset id, or the bars of the user's own tune, the key and the number of choruses.
4. **Backend.** The API looks up the preset, transposes its chords to the requested key (a tune of the user's own is played as written), and runs the generator with a random seed. It returns one quarter-note event per beat: chorus, bar, beat and MIDI pitch.
5. **Engine scheduling.** The scheduling helpers turn each event into a Tone.js transport time and note name. The engine schedules a one-bar hi-hat count-in, swing drums with a fill at the end of each chorus and a final flourish at the end of the tune, and the bass notes. Then it starts the transport.
6. **During playback.** Tempo, volume and mute changes go straight to the engine and take effect immediately. In loop mode, halfway through each chorus the engine fetches and schedules the next one, so every chorus has a fresh line.
7. **The end.** With a fixed chorus count, the engine stops itself after the last chorus and tells `App`, which switches the button back to Play.
