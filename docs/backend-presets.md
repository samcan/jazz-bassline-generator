# Presets (`backend/app/presets.py`)

The built-in chord forms ("tunes") the user can play over.

## Data model

A `Preset` is a frozen dataclass:

| Field | Meaning |
|---|---|
| `id` | Stable identifier used by the API, e.g. `blues-f` |
| `name` | Display name, e.g. `Blues` |
| `default_key` | The key the chords are written in |
| `bars` | One entry per bar. Each bar is a tuple of `(chord symbol, beats)` pairs adding up to 4 beats (4/4 time). |
| `sections` | Rehearsal sections as `(label, first bar)` pairs, bars counted from 0. The default is one unlabeled section, `(("", 0),)`. |
| `bars_count` | Property: the number of bars in the form |

Bars are written with the helper `_bars()`, which takes one string per bar, like a lead sheet: `"Cm7 F7"` is two chords of two beats each, and `"F7"` is one chord for the whole bar. A bar must hold 1, 2 or 4 chords so the beats divide evenly; otherwise `_bars()` raises `ValueError`. In the source, the charts are laid out four bars per line (`# fmt: off` keeps the formatter from reflowing them).

## Built-in forms

**Blues** (`blues-f`, 12 bars, written in F):

| | | | |
|---|---|---|---|
| F7 | F7 | F7 | F7 |
| B♭7 | B♭7 | F7 | F7 |
| C7 | B♭7 | F7 | F7 |

**Rhythm Changes** (`rhythm-bb`, 32 bars AABA, written in B♭):

- **A (first time):** B♭6 Gm7 · Cm7 F7 · B♭6 G7 · Cm7 F7 · B♭6 B♭7 · E♭6 E♭m6 · Dm7 Gm7 · Cm7 F7
- **A (second and last time):** the same, except the last bar is B♭6, to close the section
- **B (bridge):** D7 · D7 · G7 · G7 · C7 · C7 · F7 · F7

The chords are from *Jazz Theory* by Dr. Keith Kelly, Eric Rasmussen and Adam Roberts. The book writes minor chords with a minus sign (G-7); this preset writes them as Gm7.

The form is A1, A2, B, A2. Its sections are labeled A, A, B, A and start at bars 0, 8, 16 and 24. The blues has one unlabeled section.

## Functions

- `list_presets()` returns all presets in display order (Blues, then Rhythm Changes).
- `get_preset(preset_id)` returns one preset, or raises `KeyError` for an unknown id.
- `chords_in_key(preset, key)` parses every chord symbol and transposes it from the preset's default key to `key`. It returns a list of bars, each a list of `(Chord, beats)`. An invalid key raises `ValueError`.
- `chart_in_key(preset, key)` returns the chord symbols for the chord chart, transposed to `key` and spelled for it with [`spell_chord`](backend-theory.md#spelling-for-a-key). It returns a list of bars, each a list of `(symbol, beats)`. An invalid key raises `ValueError`.
- `custom_preset(bars, key)` makes a preset from the chords of a custom tune, for the generator. The chords are taken as entered in `key`, so nothing is transposed. Each bar is a list of `(symbol, beats)`, and a symbol of `None` is a blank: the chord before it carries on, and within a bar the two are joined into one longer chord. A blank at the very start raises `ValueError`.

## Adding a preset

1. Define a new `Preset` with `_bars(...)`, using any chord suffix from the [quality table](backend-theory.md#qualities).
2. Add it to the tuple that builds `PRESETS`.

It then appears in `GET /api/presets` and in the Tune menu automatically. The preset tests check every preset: all symbols parse, every bar has 4 beats, ids are unique, and it transposes to all 12 keys.
