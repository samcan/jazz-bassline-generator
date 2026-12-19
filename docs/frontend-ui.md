# User interface (`frontend/src/App.tsx`, `soundStatus.ts`, `components/Controls.tsx`, `components/WakeGate.tsx`, `App.css`)

A single page: a title, one panel of controls, an error message area, the chord chart, and a footer with "Third-party notices" and "Source" links. `main.tsx` mounts `App` into `#root` in `index.html`, inside React's `StrictMode`.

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

It also tracks whether the engine is `playing`, whether a play request is `loading`, the current `error` message, the `chart` for the selected tune and key, and the playing `position`.

**Behavior:**

- **On load**, it fetches the presets and selects the first, with its default key. If that fails, it shows "Couldn't load the tunes. Reload the page to try again." with the reason.
- **On load**, it also calls `engine.preload()` so the instrument samples start downloading. Until they're ready, the Play button shows its loading state and the status line below the controls says "Loading sounds…".
- **The status line** (`role="status"`, labelled "Sounds") then says "Sampled bass & drums (MP3)" (or "(Ogg Vorbis)"), or names the instrument that fell back to the synth, e.g. "Couldn't load drum samples — using synth drums", and turns to the warning style. The text comes from `soundStatusText()` in `src/soundStatus.ts`. The errors behind a fallback are logged to the console with `console.warn`, and the reason for using Ogg Vorbis, if it was, with `console.info`. If `preload()` itself fails unexpectedly, the error is logged with `console.error`.
- **The chord chart** is fetched with `fetchChart()` whenever the tune or key changes, and passed to [`ChordChart`](frontend-chord-chart.md). A reply for a tune or key that has since changed is ignored. If it fails, the error says "Couldn't load the chord chart" with the reason.
- **The user's own tunes** are described in [Chart editing](frontend-chart-editing.md) and [Saved tunes](frontend-saved-tunes.md). Their charts are built in the browser rather than fetched.
- **While playing**, the engine reports each beat as it's heard (`onPosition`), and `App` passes it to the chart, which highlights it. Stop, the end of the song, or changing the tune or key clears it.
- **Tempo, volume and mute** changes go straight to the engine, so they're heard immediately, even while playing.
- **Changing the tune or key while playing** stops playback, because the current line no longer fits.
- **Play** clears any error, shows the loading state, and calls `engine.play()` with the current settings. Errors from the first fetch, or from a later chorus in loop mode, stop playback and are shown.
- **If the API server is asleep** when the app loads the tunes, loads a chart or starts playing, a message covers the panel until it's awake, and then the request is repeated, so music starts without pressing Play again. `App` sends these requests through [`ServerWake`](server-wake.md); tests can pass their own through the `wake` prop. Later choruses in loop mode aren't covered.
- **The end:** when a fixed number of choruses finishes, the engine calls back and the button returns to Play.
- **Unmounting** the page stops the engine.

**Layout:** inside `<main>`, `App` renders the title, one panel (`.panel`) holding `Controls`, the error and, below them, the `ChordChart`, and then the samples status line below the panel. On wide screens the controls lay out horizontally, and the chart still spans the panel below them. A `<footer>` after `<main>` holds the `ThirdPartyNotices` component.

## `WakeGate`: the server message

`WakeGate` draws the panel (`.panel`) around the controls, the error and the chart. While the server's [status](server-wake.md#serverwake) isn't `awake`, it covers them:

- **`waking`:** "Waking up the API server… This can take about a minute.", with three diamonds that light up in turn. They stay still for visitors who prefer reduced motion.
- **`failed`:** "The API server didn't respond. It may be busy, or you may be offline.", with a "Try again" button.

The covered contents are `inert`, so they can't be clicked, reached with Tab or read out. The message is in a `role="status"` region (labelled "API server") that is always on the page, so screen readers announce it when its text changes. When the cover goes away, focus returns to the control that had it, unless the visitor has moved it elsewhere.

## `Controls`: the form

A controlled component. It shows the state it's given and reports every change through `onChange(patch)` with only the fields that changed. It holds no state of its own.

| Control | Details |
|---|---|
| **Tune** | Select, showing each preset's name and bar count. Choosing one also resets the key to that tune's default key. The user's own tunes follow in a "My tunes" group. |
| **Key** | Select with all 12 keys (flat names) |
| **Tempo** | Range slider, 60–300 BPM in steps of 1, with the current value shown beside the label |
| **Choruses** | Number input, rounded and clamped to 1–16. Disabled while looping or playing. |
| **Loop forever** | Checkbox. Disabled while playing. |
| **Mixer** | A volume slider (0–100) and a mute toggle button for each of bass and drums. The mute buttons use `aria-pressed`. |
| **Play / Stop** | One button, centered below the other controls. It shows Stop (a square) while playing. Otherwise it shows Play (a triangle), or a turning arc named "Loading…" and disabled while a play request is in progress. Play is also disabled until a tune is selected, and while the tune can't play (`blocked`), with the reason below the button. |

Every input has an accessible label (`aria-label` or a `<label>`), which the tests also use to find the controls.

## Footer: third-party notices and source

The footer holds a small "Third-party notices" link (`components/ThirdPartyNotices.tsx`). It opens a modal that lists the open-source npm packages bundled into the app, and then the instrument sample libraries, with their license texts. How the list is built and how the modal behaves are described in [Third-party notices](third-party-notices.md).

Next to it, after a small music note character, ♪ (hidden from screen readers), a "Source" link opens the app's GitHub repository in a new tab. Its accessible name says that it opens a new tab.

## Icons

The buttons show an icon from Google's [Material Symbols](https://fonts.google.com/icons) (outlined) instead of text. The footer links stay as text.

- The icons come from the npm package `@material-symbols/svg-400`, a runtime dependency, and are used exactly as provided. `components/icons.ts` imports the SVG files as text (`?raw`), so only the icons in that list are in the bundle. CSS sets their size and gives them the button's text color.
- **`IconButton`** draws a button with an icon. Its `label` is the button's name for screen readers (`aria-label`), and a tooltip shown on hover and on keyboard focus. Esc hides the tooltip. Touch screens don't show it.
- A mute button shows a speaker, crossed out while muted. Its name doesn't change; `aria-pressed` gives the state.
- The loading icon turns only if the visitor hasn't asked for reduced motion.
- **To add an icon**, import its file in `icons.ts` and add it to `ICONS`.
- **License:** Apache 2.0. The package is listed with its license text in the [third-party notices](third-party-notices.md), and credited in `THIRD_PARTY_LICENSES.md`.

## Styling (`App.css`)

The page is styled with CSS only; its only images are the [icons on the buttons](#icons), which come from npm. The look is Art Deco, in a light palette called Ivory & Ink, like a printed 1930s club program.

- **Palette:** CSS variables on `:root`, and every color in `App.css` comes from one of them:

  | Variable | Color | Used for |
  |---|---|---|
  | `--bg`, `--bg-glow` | ivory `#f4ecd8`, `#fffaf0` | Page background, with a lighter glow at the top; form fields |
  | `--panel`, `--edge` | `#ebe0c6`, `#8c7a55` | The panel (controls and chord chart) and modal; borders of inputs and buttons |
  | `--text`, `--muted` | ink `#1a1a1a`, `#6b5e48` | Text and form values; tagline, status line, footer links |
  | `--accent`, `--accent-light`, `--accent-dark` | antique gold `#7a5719`, `#84601e`, `#5a4012` | Labels, sliders, focus outlines, rules and diamonds; the metallic gradient (`--metal`) of the title and Play |
  | `--on-accent` | ivory | The icon on Play and on a mute button that is on |
  | `--stop`, `--stop-light`, `--on-stop` | lacquer red `#9e2a2b`, `#a8393a`, ivory | Stop and mute-on buttons and their text; error borders |
  | `--beat-highlight` | light gold `#bea981` | The beat being played in the chord chart |
  | `--error-text`, `--error-bg` | | Error messages |
  | `--shadow`, `--modal-shadow`, `--backdrop` | | Panel and modal shadows; the dimmed backdrop behind the modal |

  `color-scheme: light` makes built-in controls such as the checkbox and scrollbars match.
- **Contrast:** every text color meets WCAG AA against its background: 4.5:1 for labels and icons, including the lightest part of the Play and Stop gradients, and 3:1 for the large title and the borders of inputs and buttons. `style.test.ts` checks each pair. The top of the gold gradient (`--accent-light`) is dark enough that the Play icon also meets AA when simulated with deuteranopia (4.66:1), and with the other types `npm run a11y` checks.
- **Type:**
  - The title is Fascinate Inline in metallic gradient type, between two double rules with a small diamond on each.
  - Labels, the mixer legend, the checkbox label, the status line, the tagline and the modal headings use Poiret One (`--deco-font`), a 1920s geometric font, in capitals with letter-spacing. Poiret One has only one, thin weight, so it is set a little larger than body text (labels 0.95 rem, tagline 1.05 rem) and a hairline `-webkit-text-stroke` in the text color thickens its strokes.
  - Form values use the system UI font, without the stroke. The rest of the page uses a serif stack (Iowan Old Style, Palatino, Georgia).
  - Both fonts are bundled from npm (`@fontsource/fascinate-inline` and `@fontsource/poiret-one`, imported in `main.tsx`), so the app makes no font requests to other sites and works offline. Each font is split by character set and the browser downloads only the parts a page uses (about 26 kB for the Latin parts of both). They're under the SIL Open Font License and appear in the third-party notices like any other bundled package.
- **Art Deco details:** a faint sunburst of rays fans down from the top of the page (`body::before`, a repeating conic gradient that fades out). The panel has a double border in dark gold with a thin outer line. The panel, mixer, inputs, buttons, error box and modal have cut (beveled) corners, using CSS `corner-shape: bevel`; browsers without it show rounded corners. A short rule with a diamond (◆, a text character) sits above the footer link.
- **Layout:** a centered column at most 34 rem wide. On screens narrower than 25 rem (400 px), the panel's side padding drops from 1.75 rem to 1 rem, to give the controls and chart more room. One panel (`.panel`) holds the controls, any error and, below them, the chord chart; the samples status line sits just below the panel. The controls are a vertical flex layout. Tune and Key, and Choruses and Loop, share rows. Each field starts at its natural width and shares out the rest; on a narrow phone, a field that doesn't fit wraps onto the line below (Key goes under Tune at 360 px), and a menu shrinks to the line rather than sticking out of the panel. The mixer is a two-column grid that both channels share (CSS subgrid), so the volume sliders are the same length and the mute buttons the same width.
- **Wide screens** (at least 60 rem, 960 px at the default font size): the page widens to 56 rem and the controls become a horizontal box, a two-column grid. Tune and Key, Tempo, and Choruses and Loop are on the left; the mixer fills the right column; Play/Stop is centered below them. Narrower screens keep the single column.
- **Chord chart:** inside the panel, below the controls, under a thin gold rule, on every screen size. VexFlow draws it in black on the panel color. It has four bars per line, or two when the panel is narrower than 480 px. Each bar is at least as wide as its slashes and chord symbols need; on a phone, if a line still doesn't fit, the chart is drawn smaller, down to 80%, and then scrolls sideways. The beat being played is filled light gold (`--beat-highlight`) behind its slash; the black slash and chord symbol stay readable on it.
- **States:** gold focus outlines; disabled controls are dimmed with a not-allowed cursor. A mute button turns red when on. Play is filled with the gold gradient and darkens on hover; Stop has a red gradient; both shrink slightly when pressed. Errors appear in a red-bordered box below the panel.
- **Server message:** a see-through veil in the panel color covers the panel, with an ivory box in a double gold border on it. The box sticks near the top of the screen while a tall panel scrolls.
- **Footer and modal:** the notices and source links are small, muted and underlined, and turn gold on hover. The modal uses the panel color, a double gold border and a dimmed backdrop; its headings are in Poiret One capitals. Its body scrolls under a fixed header with the × close button, which is a text character; the body can be focused with the keyboard and shows a gold outline when it is.
