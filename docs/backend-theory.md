# Music theory (`backend/app/theory.py`)

The basic harmony the rest of the backend is built on: note names, chord symbols, the chord tones and scale of each chord, and transposition. Pitches are handled as **pitch classes**, integers 0–11 where C = 0, C♯/D♭ = 1, … B = 11. Octaves are chosen later, by the generator.

## Note names

- `note_to_pc(name)` converts a note name to a pitch class: `"Bb"` → 10, `"C#"` → 1. A name is a letter A–G with an optional `#` or `b`. Enharmonic spellings give the same result (`"Cb"` → 11, `"E#"` → 5). Anything else raises `ValueError`.
- `pc_to_name(pc, prefer_flats=True)` goes the other way, using flat names (`Db`, `Eb`, …) by default or sharp names (`C#`, `D#`, …) when `prefer_flats=False`. The input wraps modulo 12.

## Chords

`Chord` is a frozen dataclass with a `root` pitch class and a canonical `quality`. Creating a chord with an unknown quality or a root outside 0–11 raises `ValueError`.

| Property or method | Returns |
|---|---|
| `notes` | Pitch classes of every note of the chord: root, 3rd, 5th and 7th (or 6th), then any extensions. `C13` is C E G B♭ D A, and `C` is C E G |
| `chord_tones` | The four notes the bass patterns are built on: the first four of `notes`. A triad has only three, so its 6th is added as the fourth: C E G A for `C` |
| `third`, `fifth` | The 2nd and 3rd chord tones |
| `scale` | Pitch classes of the chord's scale, starting on the root (used for passing tones) |
| `symbol(prefer_flats=True)` | A chord symbol such as `Bb7` |

### Qualities

`parse_chord(symbol)` splits a symbol such as `Bb7`, `Em7b5` or `C#dim7` into a root and a suffix. It maps the suffix to a canonical quality through `QUALITY_ALIASES`, and raises `ValueError` for an unknown suffix.

| Quality | Accepted suffixes | Notes (semitones) | Scale for passing tones |
|---|---|---|---|
| `maj` | none, `maj`, `M` | 0 4 7 | Ionian |
| `m` | `m`, `min`, `-` | 0 3 7 | Melodic minor |
| `maj7` | `maj7`, `M7`, `^7` | 0 4 7 11 | Ionian |
| `6` | `6` | 0 4 7 9 | Ionian |
| `7` | `7` | 0 4 7 10 | Mixolydian |
| `m7` | `m7`, `-7`, `min7` | 0 3 7 10 | Dorian |
| `m6` | `m6`, `-6` | 0 3 7 9 | Melodic minor |
| `m(maj7)` | `m(maj7)`, `mMaj7`, `mmaj7`, `mM7`, `minmaj7`, `-maj7` | 0 3 7 11 | Melodic minor |
| `m7b5` | `m7b5`, `-7b5`, `ø` | 0 3 6 10 | Locrian |
| `dim7` | `dim7`, `o7` | 0 3 6 9 | Whole-half diminished |
| `maj9` | `maj9`, `M9`, `^9` | 0 4 7 11 2 | Ionian |
| `9` | `9` | 0 4 7 10 2 | Mixolydian |
| `13` | `13` | 0 4 7 10 2 9 | Mixolydian |
| `m9` | `m9`, `min9`, `-9` | 0 3 7 10 2 | Dorian |
| `7b9` | `7b9` | 0 4 7 10 1 | Half-whole diminished |
| `7alt` | `7alt` | 0 4 8 10 1 3 6 | Altered |
| `sus7` | `7sus`, `7sus4`, `sus7` | 0 5 7 10 | Mixolydian |

Extensions (9ths, 11ths and 13ths) are written an octave down, since these are pitch classes. The bass doesn't use them on purpose, but its passing notes often land on them.

Every scale contains the root and all of its chord's notes. A test checks this.

## Transposition

`transpose(chord, semitones)` returns a new chord with the root moved by `semitones`, wrapping modulo 12, and the same quality.

## Spelling for a key

Pitch classes lose a note's spelling, which a chord chart needs: in D, the chord built on the raised 4th is F♯7, not G♭7. Two functions transpose a name from one key to another and keep its letter:

- `spell_note(name, from_key, to_key)` moves the note's letter as far as the key's letter moved, then adds the one accidental (`#` or `b`) that gives the right pitch: `B` in F becomes `F#` in C. If that would need a double accidental, or gives `Cb`, `Fb`, `E#` or `B#`, it uses the plain enharmonic instead: flat names in C and the flat keys (`FLAT_KEYS`), sharp names otherwise.
- `spell_chord(symbol, from_key, to_key)` does the same for a chord's root and keeps its suffix: `Bdim7` in F becomes `F#dim7` in C, and `D7` in B♭ becomes `F#7` in D. An invalid symbol or quality raises `ValueError`.

Only the [chord chart](backend-presets.md#functions) uses these spellings. The generator works with pitch classes.
