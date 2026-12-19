# Testing

Both halves of the app have unit tests, and CI runs all of them on every pull request (see [Tooling and CI](tooling-and-ci.md)).

```bash
venv/bin/pytest                 # backend
cd frontend && npm test         # frontend (Vitest)
cd frontend && npm run build    # type-check + production build
```

The full check that must pass before a pull request also runs the linters and formatters. It's listed in `AGENTS.md`:

```bash
venv/bin/pytest
venv/bin/ruff check .
venv/bin/ruff format --check .
cd frontend && npm run lint && npm run format:check && npm test && npm run build
```

## Backend and scripts (pytest, `backend/tests/`, `scripts/tests/`)

`pytest.ini` puts `backend/` and `scripts/` on the Python path, so tests import `app.*` and `prepare_samples` directly.

| File | Covers |
|---|---|
| `test_smoke.py` | The `app` package imports |
| `test_theory.py` | Note-name parsing and enharmonics, pitch-class names, chord-symbol parsing (every quality and common aliases), invalid symbols, chord tones, the full notes of extended chords, scales (each contains its root and chord tones), transposition, validation errors; spelling chords for a key (examples, awkward spellings falling back to enharmonics, every pair of keys, flats in flat keys, invalid input) |
| `test_presets.py` | Every chord symbol parses, every bar has 4 beats, form lengths (12 and 32), unique ids and lookup, transposition of both forms to all 12 keys, invalid keys; rehearsal sections; the chart symbols in every key, with spelling examples; custom tunes, whose blanks carry on the last chord |
| `test_generator.py` | The line rules on every preset across several keys and seeds (range, leaps, chord tone on beat 1, approach notes, no repeat across bar lines); the owner's example bars, note for note; every one-chord bar being a named pattern that leads to the next note; the boogie; walks being the usual way to a 4th or 5th; every bar reaching every target on every chord quality; triads and extended chords using the patterns of the basic chords; starts on the 3rd or 5th; the owner's choices for the second note of a two-beat chord; the octave drop; range used by each chorus; the last bar leading back to the opening note; reproducibility with a seed; variety between choruses and seeds; invalid chorus counts |
| `test_api.py` | All five endpoints through FastAPI's `TestClient`: the health check and its `Cache-Control` header, response shape, other presets and keys, seeds that reproduce a line, the chord types, which list exactly the suffixes the parser accepts; the chart's sections and spelling in another key, custom tunes (the same line as a preset with the same chords, no transposing, 1 to 64 bars, invalid bars), 404 for an unknown preset, 422 for invalid or missing fields and parameters |
| `test_requirements.py` | `backend/requirements.txt` lists every package the app imports, and Uvicorn, but no development tools; the root `requirements.txt` includes it and doesn't repeat its packages; every package in both is pinned to an exact version |
| `test_sample_files.py` | The committed samples in `frontend/public/samples/`, in both MP3 and Ogg Vorbis: all four takes of the 10 bass notes and of the 4 drums are present, with the right channels and sample rate; bass notes are at most 2.5 s, end silent, are equally loud to within 0.5 dB and don't clip; each note and drum starts within 4 ms of the file's start, i.e. within 2 ms of the intended 2 ms; the takes of each drum are equally loud and don't clip; no other audio files are committed; the license texts sit next to the samples; `THIRD_PARTY_LICENSES.md` credits both libraries and lists every bass note and drum; no Windows `Zone.Identifier` files were copied |
| `scripts/tests/test_prepare_samples.py` | The sample preparation script, on small synthetic recordings in a temporary folder: finding the attack, trimming to 2 ms before it, cutting and fading the bass notes, measuring their loudness and evening it out, the MP3 and Ogg Vorbis settings, encoding that keeps channels, rate, length and timing, the fixed Ogg serial number and its checksums (checked against libogg), writing both formats of every file and license; the drum mic blend (gain and polarity, mono to the center, delays between mics kept, recordings that don't match or are missing refused, pedal noise ignored, takes equally loud with the balance between drums kept, no clipping); removing old audio files, refusing to write anything if a source is missing, and the chosen source files |

The generator's rule tests are parametrized over presets, keys and seeds, so pytest reports over a thousand test cases from a few dozen test functions.

## Frontend (Vitest, `frontend/**/*.test.*`)

Vitest finds test files anywhere in `frontend/` outside `node_modules/`: the app's tests in `src/`, and tests for the build plugin and the tooling in `plugins/` and `tooling/`. It runs them in a jsdom browser environment, configured in `vite.config.ts`. `src/setupTests.ts` adds the jest-dom matchers such as `toBeInTheDocument`, and a stand-in for `<dialog>`, which jsdom doesn't support. The stand-in behaves the way browsers do: `showModal()` opens the dialog and moves focus into it, Esc closes it, and closing returns focus. Components are tested with React Testing Library and `user-event`, finding elements by role and label the way a user would.

| File | Covers |
|---|---|
| `src/api.test.ts` | Request URLs, methods and snake_case bodies; seed omitted when not given; the bars of a custom tune sent instead of a preset; the chord types; `ApiError` with the server's detail, or the status text for non-JSON bodies; fetching the notices file from the base URL, and `ApiError` when it's missing; the chart request's encoded query parameters and its errors; recognizing the health reply, and not an HTML page. `fetch` is stubbed. |
| `src/serverWake.test.ts` | Waiting for a sleeping server, with fake timers and a fake health check: fast replies and 4xx errors passed straight on; 503, network and HTML replies repeated once the server is awake; a request the host holds; no notice for a brief problem or a request that is only slow; a second failure reported; one wait shared by several requests; the time between checks and their timeout; giving up, and trying again |
| `src/audio/schedule.test.ts` | MIDI to note names, transport times, chorus start bars, note scheduling with the count-in and chorus offsets, the drum and count-in patterns, prefetch and end times, the key list, the form position carried for the chart |
| `src/notation/chartLayout.test.ts` | Chords on beats (one, two and four per bar); lines of 4 bars, or 2 with every section starting a line; 4 or 2 bars per line by width; sharing a line's width among bars with different minimums; clef and key signature on each line, 4/4 only on the first; double barlines between sections and an end barline; rehearsal letters only on labeled sections; chord symbols on beats; beat ids and lines; splitting chord symbols; highlight cells for evenly and unevenly spaced slashes, kept inside the bar |
| `src/tune/symbols.test.ts` | Reading typed chord symbols: lower-case roots, ♭ and ♯, spaces, spellings kept as typed, and chords the app doesn't know |
| `src/tune/edit.test.ts` | Finding, writing and clearing chords, splitting and joining bars, blanks, edits that change nothing, moving between spots, whether a tune can play, and undo |
| `src/audio/samples.test.ts` | The sample manifest: a bass sample within a semitone of every note E1–G3, in four takes, note names with flats, written-pitch file names an octave up, the drum notes, the two formats and the MP3 probe file, and that every file it names exists in `public/samples/` in both formats, with no WAV or FLAC left |
| `src/audio/format.test.ts` | Measuring where decoded audio starts; choosing MP3 when the probe decodes on time or up to 3 ms late, and Ogg Vorbis, with the reason, when it's later or can't be decoded. The decoder is a fake. |
| `src/audio/instruments.test.ts` | `loadSampler` resolving, failing and timing out; the sampled bass (a sampler for each take, played in turn, all disposed if one fails); the sampled drums (one sampler per take, picking takes at random without repeating one, the ride damping the previous stroke in every take, the skip sample, all takes disposed if one fails); loading the Ogg Vorbis files when asked; the synth fallbacks; the ride fade and reverb settings |
| `src/audio/engine.test.ts` | Loading both instruments once in the chosen format, each through its reverb into its volume, and falling back to the synth per instrument; playback waiting for the samples; playback setup (fetch, tempo, swing, parts and their times); ending and `onEnd`; bass notes reaching the sampler or synth; loop mode fetching and scheduling each next chorus and reporting fetch errors, with only the first request sent through `sendFirst`; a custom tune's bars requested for every chorus; live tempo; volume and mute; stop; stopping while loading; nodes created once; the default tempo; reporting each beat's position through `Tone.Draw` at its audio time, as form positions in later choruses, clearing it on stop and at the end, and ignoring Draw calls after stop |
| `src/style.test.ts` | The page style in `App.css`, which jsdom doesn't apply: every text color meeting WCAG AA contrast against its background (labels, Play and Stop text on every part of their gradients, body, muted and form text, the chart on the current-beat highlight, the title and control borders), the fonts imported from npm rather than loaded from Google Fonts, the title in Fascinate Inline, Poiret One for labels and buttons with form values left unstroked, the notices body outlined when focused, the box drawn on `.panel` (not the controls) with a gold rule above the chord chart, less panel padding on small phones, rows of fields that wrap on narrow screens, with menus that shrink to fit, the mixer's shared grid that lines up the mute buttons, the server message covering the panel and moving only without a reduced-motion preference, and the wide-screen layout (two-column controls grid, mixer on the right, Play/Stop across the bottom) |
| `src/components/Controls.test.tsx` | Every control: presets and keys listed, choosing a tune resets the key, tempo, chorus clamping, loop disabling choruses, volumes, mutes, Play/Stop/Loading states |
| `src/components/WakeGate.test.tsx` | The message for a sleeping server: nothing shown while awake, the panel inert and the message announced while waking, Try again after giving up, and focus returning only when it should |
| `src/components/ThirdPartyNotices.test.tsx` | Opening the modal, the package list, the Instrument samples section after it (and none when there are no libraries), closing with × and with Esc, focus, the scrolling body reachable with Tab after the close button, the loading and error messages, downloading the file only once |
| `src/soundStatus.test.ts` | The status-line text for loading, both sampled (naming MP3 or Ogg Vorbis), and each fallback |
| `src/notation/renderChart.test.ts` | Against the VexFlow mock: one stave per bar with four stemless slashes; the SVG size; leaving the container's width to CSS; clef, key and time signatures; 4 bars per line filling the width, or 2 on a narrow chart; each bar's minimum width from its contents and every bar at least that wide; drawing smaller when a line doesn't fit, down to 80%, then a chart wider than its container; rehearsal letters and barlines; chord symbols on the right beats; a tagged highlight cell for each beat, from the top staff line to the bottom one, centered on its slash and drawn unfilled; clearing before re-rendering; building chord symbols with accidental and diminished glyphs |
| `src/components/ChordChart.test.tsx` | The loading message, rendering into the container, re-rendering only for a new chart; the highlight moving from beat to beat, clearing, scrolling only on a new line (with 4 or 2 bars per line) and again after a reflow, coming back after a re-render, and ignoring positions outside the chart |
| `src/App.test.tsx` | The sound status line, the reason for Ogg Vorbis logged, and Play waiting for the samples; an unexpected preload error being logged; title, the notices and source links in the footer and the ♪ between them, default tempo, presets loading and selection, playing with the current settings and stopping, mixer changes reaching the engine, stopping when the key changes, error messages for preset and playback failures; the chord chart inside the panel below the controls with the samples status line after it, loading it for the tune and key, fetching it again when either changes, and its error message; passing the engine's playing position to the chart; with a sleeping server, the message on page load, for a new key and after Play, music starting by itself, Try again, and no message for a prompt reply |
| `plugins/thirdPartyNotices.test.ts` | The notices plugin: package lookup, the license-file search and the dependency walk, using a fake `node_modules` in a temporary folder; reading the sample credits from `THIRD_PARTY_LICENSES.md`, and refusing a samples folder without a credit or `LICENSE`, or a credit without a folder; every committed samples folder being credited; and a real `vite build`, checking that `react`, `react-dom` and `tone` are listed with their license text, that build and test tools are not, and that both sample libraries are listed; the two font packages listed with the SIL Open Font License in the build, and as runtime dependencies in dev mode |
| `tooling/staticAnalysis.test.ts` | The static analysis setup itself: the lint and format scripts and their flags, the lint rules that must stay errors, the formatter style, and the CI steps. See [Frontend static analysis](frontend-static-analysis.md). |
| `tooling/robots.test.ts` | `public/robots.txt` disallows the whole site for every crawler |
| `tooling/a11yReport.test.ts` | The accessibility report: axe messages and selectors, the same rule and element merged across page states with the states it was seen in, the most serious rules first, the per-state counts, "None" when nothing is found; and `npm run a11y` building first, using dev dependencies only and staying out of CI |
| `tooling/colorblind.test.ts` | The color-blindness check: color parsing, WCAG contrast, the Machado simulation (greys unchanged, red to olive with protanopia, achromatopsia keeping luminance), CIEDE2000 against the Sharma, Wu & Dalal test data, reading the palette from `:root`, taking axe's color-contrast elements once with their states and AA minimum, and the report section listing text that drops below AA and look-alike pairs below the minimum difference |

### The Tone.js mock (`src/test/toneMock.ts`)

Tests that touch audio replace Tone.js with this module (`vi.mock('tone', () => import('../test/toneMock'))`). It provides just the parts the engine uses:

- a fake transport that records `start`, `stop`, `cancel` and `scheduleOnce` calls;
- `Volume` and `Reverb` nodes (the `Reverb` records its options and what it's connected to), and synths whose trigger methods are spies;
- `Sampler`, which records its options, connections and trigger calls, and loads, fails or hangs as a test chooses with `Sampler.outcome`;
- `Time`, which converts `bars:beats:sixteenths` to seconds at the mock transport's tempo;
- `getDraw()`, whose `schedule` runs the callback at once so tests can see it, and whose `cancel` is a spy;
- `Part`, which records its callback, events, loop settings and start/stop times.

Classes keep a list of their instances, so a test can find the bass part or a Volume node and call a part's callback directly to simulate the audio clock reaching an event. `resetToneMock()` clears everything between tests. No real audio is produced, and the tests can't judge how the result sounds.

`App` tests go further and pass in a simple fake engine object, so they only check what `App` asks the engine to do.

### The VexFlow mock (`src/test/vexflowMock.ts`)

`renderChart` tests replace VexFlow with this module. Its `Renderer`, `Stave`, `StaveNote`, `Voice`, `ChordSymbol` and `Formatter` record what they're given (sizes, positions, clefs, key and time signatures, barlines, section letters, chord symbols) and hand back real SVG elements. Its drawing context records the highlight rectangles and their fill. So a test can check the layout without drawing anything. `resetVexflowMock()` clears them between tests. Tests of the `ChordChart` component mock `renderChart` itself instead.
