# Chart editing (`frontend/src/tune/`)

The logic behind editing a tune's chords on the chart. These are pure functions with no React or VexFlow, so they can be unit tested.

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
| `startHistory`, `change`, `undo` | A form with the ones before it, for the Undo button |

Every edit returns a new form and leaves the old one as it was. An edit that changes nothing returns the same object, and `change` then doesn't add an undo step.
