# Chart editing (`frontend/src/tune/`, `components/ChartSpots.tsx`, `ChartToolbar.tsx`, `BarTools.tsx`)

How a tune's chords, bars and sections are edited on the chart. The logic in `src/tune/` is pure functions with no React or VexFlow, so it can be unit tested.

## Using it

"Edit chart" turns editing on and stops any playback. Every bar then shows two outlined **spots**, for beats 1 and 3. Clicking or tapping one opens a text box there:

| Key | What it does |
|---|---|
| Enter | Writes the chord |
| Tab, Shift+Tab | Writes the chord and opens the next or previous spot |
| Esc | Closes the box without changing the chord |

- Leaving the box empty clears the chord, and the one before it carries on.
- Clicking elsewhere also writes the chord.
- For a chord the app doesn't know, a message appears beside the box and the old chord stays.
- "Undo" steps back through the edits, and "Done" or Play ends editing.

The bar of the last spot chosen is **selected**: it's shaded, and the tools above the chart work on it. They stay in view while the page scrolls.

- "Add before" and "Add after" add a blank bar and select it, up to 64 bars.
- "Delete bar" deletes it, unless it's the only one.
- "Section" holds the letter of the section that starts on the bar. Typing one starts a section there, and emptying it removes the letter.

"New tune" starts from a blank chart of 12 bars, in the current key.

**The custom tune.** Presets are never changed. The first edit of a preset makes a copy, in the key it's shown in, which appears in the Tune menu as "Custom". Changing its key changes only the key signature. There is one custom tune, kept until the page is reloaded; editing a preset again, or starting a new tune, asks before replacing it. If bar 1 has no chord on beat 1, Play is disabled and a note says why.

## Chord symbols (`tune/symbols.ts`)

`readSymbol(text, types)` turns what was typed into a chord symbol the API can read, or returns `null` if it isn't a chord the app knows. `types` is the list from [`GET /api/chord-types`](backend-api.md#get-apichord-types), so the frontend has no chord table of its own.

- The root can be in lower case: `bb7` is `Bb7`, and `b7` is `B7`.
- Spaces are ignored, and `♭` and `♯` are read as `b` and `#`.
- The rest is kept as typed, so the chart shows `C-7` if that's what was entered.

## The form (`tune/edit.ts`)

A `Form` is the part of a tune that can be edited and undone: its `bars` and `sections`, in the same shape as a [`Chart`](frontend-api-client.md#types). A chord can be written at a `Spot`: a bar and a beat, which is 0 or 2 (beats 1 and 3).

A chord whose symbol is `null` is a **blank**, where the chord before it carries on. Blanks on beat 3 aren't stored: the chord on beat 1 is just four beats long.

| Export | What it does |
|---|---|
| `chordAt(form, spot)` | The chord written at a spot, or `null` |
| `setChord(form, spot, symbol)` | Writes a chord, or clears it with `null`. Writing on beat 3 splits the bar into two chords, and clearing it joins them |
| `moveSpot(form, spot, steps)` | The spot a number of steps away, or `null` past either end |
| `isPlayable(form)` | Whether bar 1 has a chord on beat 1. Without one, nothing can carry on |
| `formOf(chart)` | The bars and sections of a chart |
| `blankForm()` | 12 blank bars without sections, to start a tune from |
| `addBar(form, index)` | Puts a blank bar before the one at `index`, up to `MAX_BARS` (64) |
| `deleteBar(form, index)` | Deletes a bar, unless it's the only one |
| `sectionAt(form, bar)`, `setSection(form, bar, text)` | The letter of the section that starts on a bar, and adding, changing or removing it. Letters are upper case, up to 3 characters |
| `startHistory`, `change`, `undo` | A form with the ones before it, for the Undo button |

Every edit returns a new form and leaves the old one as it was. An edit that changes nothing returns the same object, and `change` then doesn't add an undo step.

**Sections move with their bars.** A section starts on a bar, so adding or deleting a bar before it moves its letter along:

- A bar added just before a section's first bar belongs to the section before. At the very start of the tune, there is none, so the new bar takes the first letter.
- When a section's first bar is deleted, its letter moves to the section's next bar. When its only bar is deleted, the letter goes too.

## On the chart

- **`renderChart`** returns a `SpotRegion` for each spot: its position in pixels, from above the chord symbol to the bottom of the staff, and half a bar wide.
- **`ChartSpots`** lays a button over each region, labeled for screen readers, e.g. "Bar 2, beat 1: Cm7" or "Bar 2, beat 3: blank". The buttons are one stop for the Tab key. The arrow keys move between them (up and down go to the nearest spot on the next line), Enter opens the box, and Delete or Backspace clears the chord. When a box closes, focus returns to its spot. The box and the error message stay inside the chart's width.
- **`BarTools`** has the buttons for the selected bar and the Section box. A letter is written on Enter or when focus leaves the box, and Esc cancels it. At the limits, the buttons use `aria-disabled`, so they keep the focus.
- **`ChartToolbar`** has the New tune, Edit chart/Done and Undo buttons and a hint. Undo uses `aria-disabled` when there is nothing to undo, so it keeps the keyboard focus.
- **`App`** holds the custom tune (its key and edit history) and the selected spot, and passes its bars to the [audio engine](frontend-audio-engine.md#playback). The Edit button is disabled until the chart and the chord types have loaded.
