# Music theory (`backend/app/theory.py`)

The basic harmony the rest of the backend is built on: note names, chord symbols, the chord tones and scale of each chord, and transposition. Pitches are handled as **pitch classes**, integers 0–11 where C = 0, C♯/D♭ = 1, … B = 11. Octaves are chosen later, by the generator.

## Note names

- `note_to_pc(name)` converts a note name to a pitch class: `"Bb"` → 10, `"C#"` → 1. A name is a letter A–G with an optional `#` or `b`. Enharmonic spellings give the same result (`"Cb"` → 11, `"E#"` → 5). Anything else raises `ValueError`.
- `pc_to_name(pc, prefer_flats=True)` goes the other way, using flat names (`Db`, `Eb`, …) by default or sharp names (`C#`, `D#`, …) when `prefer_flats=False`. The input wraps modulo 12.

## Chords

`Chord` is a frozen dataclass with a `root` pitch class and a canonical `quality`. Creating a chord with an unknown quality or a root outside 0–11 raises `ValueError`.

| Property or method | Returns |
|---|---|
| `chord_tones` | Pitch classes of the root, 3rd, 5th and 7th (or 6th), in that order |
| `third`, `fifth` | The 2nd and 3rd chord tones |
| `scale` | Pitch classes of the chord's scale, starting on the root (used for passing tones) |
| `symbol(prefer_flats=True)` | A chord symbol such as `Bb7` |

### Qualities

`parse_chord(symbol)` splits a symbol such as `Bb7`, `Em7b5` or `C#dim7` into a root and a suffix. It maps the suffix to a canonical quality through `QUALITY_ALIASES`, and raises `ValueError` for an unknown suffix.

| Quality | Accepted suffixes | Chord tones (semitones) | Scale for passing tones |
|---|---|---|---|
| `maj7` | `maj7`, `M7`, `^7` | 0 4 7 11 | Ionian |
| `6` | `6` | 0 4 7 9 | Ionian |
| `7` | `7` | 0 4 7 10 | Mixolydian |
| `m7` | `m7`, `-7`, `min7` | 0 3 7 10 | Dorian |
| `m6` | `m6`, `-6` | 0 3 7 9 | Melodic minor |
| `m7b5` | `m7b5`, `-7b5`, `ø` | 0 3 6 10 | Locrian |
| `dim7` | `dim7`, `o7` | 0 3 6 9 | Whole-half diminished |
| `7b9` | `7b9` | 0 4 7 10 | Half-whole diminished |
| `7alt` | `7alt` | 0 4 8 10 | Altered |
| `sus7` | `7sus`, `7sus4`, `sus7` | 0 5 7 10 | Mixolydian |

Every scale contains the root and all of its chord's tones. A test checks this.

## Transposition

`transpose(chord, semitones)` returns a new chord with the root moved by `semitones`, wrapping modulo 12, and the same quality.
