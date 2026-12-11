# User interface (`frontend/src/App.tsx`, `soundStatus.ts`, `components/Controls.tsx`, `components/HeaderFontSwitcher.tsx`, `headerFonts.ts`, `App.css`)

A single page: a title, one panel of controls, an error message area, and a footer with a "Third-party notices" link. `main.tsx` mounts `App` into `#root` in `index.html`, inside React's `StrictMode`.

## `App`: page state and wiring

`App` holds all of the page's state and connects the controls to the [audio engine](frontend-audio-engine.md). It creates one `AudioEngine` when it first renders. Tests can pass their own through the `engine` prop.

**State:**

| State | Initial value |
|---|---|
| Tune | The first preset, once presets load |
| Key | `F`, then the selected tune's default key |
| Tempo | 120 BPM |
| Choruses | 3 |
| Loop forever | Off |
| Bass / drum volume | 80 / 60 (out of 100) |
| Bass / drums muted | No |

It also tracks whether the engine is `playing`, whether a play request is `loading`, and the current `error` message.

**Behavior:**

- **On load**, it fetches the presets and selects the first, with its default key. If that fails, it shows "Couldn't load tunes. Is the backend running?" with the reason.
- **On load**, it also calls `engine.preload()` so the instrument samples start downloading. Until they're ready, the Play button shows its loading state and the status line below the controls says "Loading sounds…".
- **The status line** (`role="status"`, labelled "Sounds") then says "Sampled bass & drums (MP3)" (or "(Ogg Vorbis)"), or names the instrument that fell back to the synth, e.g. "Couldn't load drum samples — using synth drums", and turns to the warning style. The text comes from `soundStatusText()` in `src/soundStatus.ts`. The errors behind a fallback are logged to the console with `console.warn`, and the reason for using Ogg Vorbis, if it was, with `console.info`. If `preload()` itself fails unexpectedly, the error is logged with `console.error`.
- **Tempo, volume and mute** changes go straight to the engine, so they're heard immediately, even while playing.
- **Changing the tune or key while playing** stops playback, because the current line no longer fits.
- **Play** clears any error, shows the loading state, and calls `engine.play()` with the current settings. Errors from the first fetch, or from a later chorus in loop mode, stop playback and are shown.
- **The end:** when a fixed number of choruses finishes, the engine calls back and the button returns to Play.
- **Unmounting** the page stops the engine.

**Layout:** `App` renders the title, `Controls` and the error inside `<main>`, then a `<footer>` after it holding the `ThirdPartyNotices` component.

## `Controls`: the form

A controlled component. It shows the state it's given and reports every change through `onChange(patch)` with only the fields that changed. It holds no state of its own.

| Control | Details |
|---|---|
| **Tune** | Select, showing each preset's name and bar count. Choosing a tune also resets the key to that tune's default key. |
| **Key** | Select with all 12 keys (flat names) |
| **Tempo** | Range slider, 60–300 BPM in steps of 1, with the current value shown beside the label |
| **Choruses** | Number input, rounded and clamped to 1–16. Disabled while looping or playing. |
| **Loop forever** | Checkbox. Disabled while playing. |
| **Mixer** | A volume slider (0–100) and a mute toggle button for each of bass and drums. The mute buttons use `aria-pressed`. |
| **Play / Stop** | One large button. It shows Stop while playing. Otherwise it shows Play, or "Loading…" and disabled while a play request is in progress. Play is also disabled until a tune is selected. |

Every input has an accessible label (`aria-label` or a `<label>`), which the tests also use to find the controls.

## Header font trial

A trial for picking the page title's font, on branch `font-trial`. A small "Header font" dropdown above the title (`components/HeaderFontSwitcher.tsx`) lists the choices in `headerFonts.ts`: Original (the page's serif), Limelight, Fascinate Inline, Notable, Plaster and Megrim. `App` keeps the choice in state and sets it as the title's `font-family`; only the title changes, at its usual size.

`index.html` loads the five fonts from Google Fonts with `display=swap`, so the title shows in the serif until a font arrives, and stays in it without an internet connection. The switcher is meant to be removed once a font is chosen.

## Footer: third-party notices

The footer holds a small "Third-party notices" link (`components/ThirdPartyNotices.tsx`). It opens a modal that lists the open-source npm packages bundled into the app, and then the instrument sample libraries, with their license texts. How the list is built and how the modal behaves are described in [Third-party notices](third-party-notices.md).

## Styling (`App.css`)

The page is styled with CSS only; it uses no images or icon files.

- **Theme:** a dark, warm "jazz club" palette defined as CSS variables on `:root`: near-black brown background (`--bg`), a slightly lighter panel (`--panel`), cream text (`--text`), muted tan secondary text (`--muted`), gold accent (`--accent`) and a brick-red stop color (`--stop`). The body has a subtle radial gradient.
- **Type:** the title and tagline use a serif font stack (Iowan Old Style, Palatino, Georgia), unless the header font trial picks another font for the title. The controls use the system UI font.
- **Layout:** a centered column at most 34 rem wide. The controls sit in one rounded panel with a soft shadow, in a vertical flex layout. Tune and Key, and Choruses and Loop, share rows.
- **States:** gold focus outlines; disabled controls are dimmed with a not-allowed cursor. The mute button turns red when on. The Play button is gold and darkens on hover, Stop is red, and both shrink slightly when pressed. Errors appear in a red-bordered box below the panel.
- **Footer and modal:** the notices link is small, muted and underlined, and turns gold on hover. The modal uses the panel color, a dimmed backdrop and the serif font for its heading, and for the gold "Instrument samples" heading. Its body scrolls under a fixed header with the × close button, which is a text character.
