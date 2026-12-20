# AGENTS.md

Instructions for AI coding agents working on this repository. They come from the project owner. Follow them unless the owner says otherwise in the conversation.

## What the app is

A web app that plays walking jazz basslines with drums, so the user can improvise jazz solos over them.

- **Languages:** Python and React.
  - Backend: Python with FastAPI. It generates the basslines.
  - Frontend: React with TypeScript, built with Vite, run locally.
- **Audio:** played in the web browser with the Web Audio API, through Tone.js.
- **Instruments:** bass and drums.
- **Style:** walking bass in 4/4 swing.
- **Tunes:** preset jazz standards: a 12-bar blues and Rhythm Changes.
- **Controls:** tempo, key, number of choruses or loop forever, and a mixer (bass and drum volume and mute).
- **Default tempo** when the page loads: 120 BPM.

## Graphics

- Do not generate graphics: no image files of any kind (PNG, JPG, SVG assets, icons, logos, illustrations).
- Stylized CSS is fine.
- Google's Material Symbols icons are allowed on buttons, from the npm package `@material-symbols/svg-400`. Use them as provided; don't change or redraw them.
- Music notation is allowed, but only when it is generated with VexFlow.

## Planning a feature

- When asked to plan a new feature, ask questions first, and do not do anything until the owner says OK.
- Organize every plan into phases. Each phase has its own unit tests.

## Implementing

- At the end of each phase, run all of the tests. They must all pass before moving on to the next phase.
- Make a git commit at the end of each phase. It includes the phase's documentation updates.
- Start commit messages with the feature name. Follow this whenever creating a branch or adjusting a pull request:
  - If the pull request has only one commit: `[feature name]: [description]`, e.g. `Blues chords fix: …`.
  - If it has more than one commit: `[feature name] [phase]: [description]`, e.g. `Samples phase 2: …`.
- Do each feature on its own branch, created from `main`, with the branch name the owner gives.
- Put a small change in its own branch and pull request, created from `main`.
- Push, open a pull request or merge only when the owner asks.

## Tests and code quality

- Backend tests use pytest, starting with the bassline generator.
- Python code is linted with `ruff check` and formatted with `ruff format`.
- TypeScript code is linted with oxlint (type-aware, warnings fail) and formatted with oxfmt.
- GitHub Actions runs all tests on every pull request, so they can be confirmed to pass before merging.

The full check, which must pass at the end of each phase and before opening a pull request:

```bash
venv/bin/pytest
venv/bin/ruff check .
venv/bin/ruff format --check .
cd frontend && npm run lint && npm run format:check && npm test && npm run build   # oxlint, oxfmt, Vitest, then tsc -b and the Vite build
```

### Accessibility

- Run all the accessibility checks when building, at the end of each phase that changes the user interface and before opening a pull request: `npm test` (which includes the contrast tests in `src/style.test.ts`) and `npm run a11y` (axe-core, contrast and color blindness).
- `npm run a11y` only reports. Tell the owner what it finds; the owner decides how to address each finding. Don't change the design to fix a finding without asking.

## Documentation

- Describe each component of the app in its own Markdown document in `docs/`.
- Put documentation changes in the same commit as the code they describe, not in a separate docs commit at the end.

## Feature decisions

Decisions the owner made while planning features. Some are on branches that have not been merged into `main` yet.

### Sheet music (branch `sheet-music`, PR #3)

- Use VexFlow, a JavaScript notation library.
- Show a chord chart with slash notation, not written-out bass notes.
- Use treble clef with the key signature, four bars per line, and chord names spelled for the key.
- On narrow screens (a chart narrower than 480 px), reflow to two bars per line, so each section still starts a line.
- Each bar is at least as wide as VexFlow needs for its slashes and chord symbols, so nothing runs past a barline. If a line doesn't fit, draw the chart smaller, down to 80%, then let it scroll sideways. Phones narrower than 25 rem get less side padding in the panel.
- The chart is inside the controls panel, below the controls, on every screen size; the samples status line is below the panel.
- Highlight the beat being played and scroll to it automatically. The highlight is a filled rectangle around the current beat, spanning the top to the bottom of the staff.
- The chart is always visible.
- In a chord symbol, the root, its sharp or flat, and the `m` of a minor chord are full size on the baseline. The rest is a superscript, including the sharp or flat of an altered note and the ° and ø signs: E♭m⁶, C⁷♭⁹ with a small ♭ (branch `minor-chord-symbols`).

### Instrument samples (branch `samples`, PR #4)

- Use real recorded samples for both the bass and the drums.
- Bass samples are Meatbass, pizzicato at the third of four velocity layers (branch `meatbass-samples`, chosen by ear as preview "m5"). There is one for every third semitone, with four takes of each that the app plays in turn. The preparation script evens them out so that every note is equally loud.
- Bass files are named by written pitch: the bass sounds an octave lower than written, so `E2` is the open E string.
- Drum samples are a blend of all five Virtuosity Drums mics, with the overhead as the main sound (branch `drum-samples`, chosen by ear as preview "12"): mid −6 dB; room −12 dB with its polarity flipped; kick and snare −12 dB. Every mic comes from the same hit and nothing is time-aligned, compressed or equalized. There are four takes of each hit, picked at random but never the same one twice in a row.
- The kick plays at velocity 0.7 on every beat, up from 0.25 (branch `kick-velocity`, chosen by ear as preview "k5"). It is still the library's softest kick recording.
- Bass samples were WAV files and drum samples FLAC files; they are now MP3, see below.
- Commit the samples to the repository.
- Use the synthesizer only as a fallback, when samples fail to load. There is no switch between samples and synth.
- Credit the sample libraries in a third-party license file, `THIRD_PARTY_LICENSES.md`:
  - Virtuosity Drums v0.925 by Versilian Studios LLC and Karoryfer Lecolds, CC0.
  - Meatbass by Karoryfer Lecolds, CC0.
- The original sample libraries are kept in `assets/`, which is not committed.

### Sample formats (branch `convert-samples-mp3`, built on `samples`)

- `scripts/prepare_samples.py` encodes every sample the app uses as MP3 (variable bitrate, high quality), with an Ogg Vorbis copy of each as a fallback. No WAV or FLAC files are committed.
- The app loads the MP3s, and switches to Ogg Vorbis automatically if the browser decodes MP3 late (more than 3 ms) or can't decode it.

### Third-party notices (branch `licenses-modal`, issue #13)

- List the npm packages bundled into the app, including indirect ones, with their license notices. Build tools and test libraries are not listed.
- Build the list automatically at build time, not by hand.
- Show it in a modal that opens from a small "Third-party notices" link at the bottom of the page. The modal scrolls and closes with an X.
- Credit the instrument sample libraries in the modal too (branch `sample-credits`, issue #14): a separate "Instrument samples" section after the packages, with each library's name, authors, license and license text. Build it automatically from `THIRD_PARTY_LICENSES.md` and the `LICENSE` file in each samples folder, not by hand.

### Walking bassline (branch `walking-bass`)

- Aim for a classic, supportive style (Ray Brown, Paul Chambers): clear roots, strong chord tones, and smooth scale and chromatic runs.
- Fixed patterns only: every one-chord bar is a pattern the owner listed (walks, arpeggio, scalar, walk down, boogie) or ends with an enclosure or double chromatic. No free choice of notes. This replaced scored random lines, the 66% direction rule and the blues scale.
- Plan each bar backwards from the next root. Up a 4th: 1 2 b3 3. Up a 5th: 1 2 3 #4. Down a 4th: 1 b7 6 b6. Favor these when the chord changes.
- Octave drop: after beat 1, a rising line can carry on an octave lower, when it would run too high and now and then for color.
- On a repeated chord, mix all the stock patterns.
- Beat 1 is the root, except in the boogie's second bar, and sometimes the 3rd or 5th when the chord repeats.
- A two-beat chord plays its root, then leads into the next root: a half step below (the default), a scale step, a half step above, or the chord's 3rd. Best is a note that does two jobs. If the next chord has the same root, even with another chord type (`Bb6 Bb7`), use the chord's 3rd or 5th.
- Quarter notes only. Rhythmic embellishments (skip notes, ghost notes) could be a later feature.

### Ending on the root (branch `end-on-root`, issue #26)

- When Loop forever is off, the last bar of the last chorus lands on the last chord's root on beat 4, in built-in and custom tunes. Loop forever doesn't change, and there's no new control.
- If one chord fills the last bar, play one of three patterns, starting on the root: up the chord (`F A C F`), down the chord (`F C A F`), or down to the 5th and back (`F Eb C F`).
- If the last chord has only beats 3 and 4, beat 3 is its 5th. If that is also the root of the chord before, beat 3 is a half step below the last root, and beat 2 is the 5th of the chord before: `C7 F7` is `C G E F`.
- The last note lasts one beat, and the drums don't change. The drum flourish is a separate feature, below.

### Drum flourishes (branch `chorus-drum-flourish`, issue #48)

- The last bar of every chorus except the final one is a one-bar fill, picked at random from six fixed fills, never the same one twice in a row. Loop forever plays them too.
- The last bar of the final chorus is one of three endings, picked at random: a fill on beats 1 to 3, then crash and kick on beat 4 with the bass's last root. The crash rings on after the bar. Loop forever never plays an ending.
- No crash on beat 1 after a fill. Custom tunes shorter than 4 bars get no chorus fills, only the ending. There are no new controls.
- New samples: snare, high tom, low tom, crash and a harder kick for the final hit, at the "medium" loudness. The owner chose the fills, endings and loudness by ear.

### Server wake message (branch `server-wake-message`, issue #35)

- The API will be hosted on Render's free plan, which sleeps when idle. While it wakes, an overlay covers the controls and chart: "Waking up the API server…".
- Don't rely on what Render replies while waking, which isn't documented. Only the API's own reply, such as `{"status": "ok"}` from `GET /api/health`, counts as awake.
- The overlay also appears for Play or a new tune or key after the server went back to sleep, and the request is then repeated automatically. After about 90 seconds it offers "Try again".

### Custom chord progressions and saved tunes (issues #10 and #9)

Built as four features, each on its own branch and pull request: `chord-types`, `edit-chords`, `edit-bars` and `saved-tunes`. The full plan is in a comment on issue #10.

- Edit chords by clicking or tapping a beat on the chart and typing in a small box there. The chart is editable only after pressing "Edit chart", which stops playback. An unrecognized chord shows an error, and the old chord stays. One Undo button steps back through the edits.
- One chord per bar, or two of 2 beats each. Chords of 1 and 3 beats need bass patterns first (issue #41).
- New chord types: major and minor triads, `9`, `13`, `maj9`, `m9` and `m(maj7)`. The chart shows what was typed. Every chord carries its full set of notes, but the bass patterns still use the root, 3rd, 5th and 7th, with the 6th as a triad's fourth note.
- A blank spot means that the last chord carries on. New bars are blank.
- 1 to 64 bars. Section letters move with their bars, and can be added, changed and removed. Each section starts on a new line.
- Major keys only. Custom tunes never transpose: changing the key changes only the key signature. The built-in tunes still transpose.
- Tunes are saved in the browser's storage: chords, key, tempo and choruses or loop, but not the mixer. Built-in tunes are never overwritten. The app asks before deleting a tune or losing unsaved changes.

### Rhythm Changes chords (branch `rhythm-changes-chords`)

- The form is the one in *Jazz Theory* by Dr. Keith Kelly, Eric Rasmussen and Adam Roberts, in B♭:
  - A: `Bb6 Gm7 | Cm7 F7 | Bb6 G7 | Cm7 F7 | Bb6 Bb7 | Eb6 Ebm6 | Dm7 Gm7 | Cm7 F7`. The second and last A end with `Bb6` instead of `Cm7 F7`.
  - B: two bars each of `D7`, `G7`, `C7` and `F7`.
- Minor chords are written `Gm7`, not `G-7` as in the book.

### Visual style (branch `font-trial`)

- Art Deco style. The title is in Fascinate Inline; labels are in Poiret One, made readable (larger, less letter-spacing, a hairline stroke).
- The palette is Ivory & Ink: ink on ivory with antique gold and a lacquer-red Stop. Every text color meets WCAG AA contrast.
- On screens at least 60 rem wide, the controls panel is a horizontal box (controls on the left, mixer on the right, Play/Stop centered below them); narrower screens keep the single column.
- The mute buttons and volume sliders line up.
- The fonts are bundled from npm (`@fontsource`), not loaded from Google Fonts, and credited in the third-party notices.
- An automated accessibility check, `npm run a11y` (Playwright and axe-core, as dev dependencies), is run by hand and documented in the README. It checks axe-core's rules, contrast and color blindness. It only reports: it never fails, and it isn't part of CI. All accessibility checks are run at build, and the developer decides how to address the findings.

### Button icons (branch `button-icons`)

- Buttons show Material Symbols icons (outlined) instead of text, except the footer links. "Delete bar" is the `cancel` icon (an X in a circle).
- The Play/Stop button is narrow and centered, not as wide as the panel.
- The icons' license is in the third-party notices and in `THIRD_PARTY_LICENSES.md`.

## Conventions in use

These weren't given as instructions, but the project has followed them so far. Keep to them unless the owner says otherwise.

- Pull requests have been merged with the rebase method.
- The repository uses SHA-256 object IDs, so GitHub Actions needs `actions/checkout@v7` or newer.
