# Bassline generator (`backend/app/generator.py`)

Composes a walking bassline: one quarter note per beat, for any number of choruses of a preset, in any key.

## Entry point

```python
generate(preset, key, choruses=1, seed=None) -> list[NoteEvent]
```

- Returns one `NoteEvent` per beat, in order: `chorus`, `bar` (0-based within the form), `beat` (0–3), `midi` pitch, and `duration_beats` (always 1).
- `seed` makes the output reproducible: the same preset, key, chorus count and seed always give the same line. Each chorus is different from the others.
- `choruses < 1` raises `ValueError`.

## Range

| Constant | Value | Meaning |
|---|---|---|
| `LOW` | 28 (E1) | Lowest note: the open E string of a double bass |
| `HIGH` | 55 (G3) | Highest note |
| `CENTER` | 40 (E2) | Where the line is gently pulled back toward |
| `MAX_LEAP` | 12 | No interval between consecutive notes is larger than an octave |

## How a line is built

The chords are first flattened into **spans**: one span for each chord in each bar of each chorus, with its starting beat and length (1, 2 or 4 beats). The generator then walks through the spans, carrying the **target** note for the current span forward from the previous span.

For each span:

1. **Choose the next span's target pitch class** (`_choose_target_pc`). At the top of the form (bar 0, beat 0 of a chorus) it is always the root. Otherwise it's the root 75% of the time, the 3rd 15% and the 5th 10%. After the very last span, the line leads back to the first chord's root.
2. **Place the next target in an octave** (`_place_target`). The candidates are the nearest note with that pitch class at or below the current target, and the nearest above. Each is scored by its distance from the current target, plus 0.35 × its distance from `CENTER`, plus a little randomness, and the lowest score wins. This keeps the line moving smoothly without drifting to the edges of the range.
3. **Write the span's notes:**
   - **Beat 1** is the current target, a chord tone.
   - **The last beat** (for spans of 2 or more beats) is an **approach note** that leads into the next target (`_choose_approach`). The candidates are weighted:

     | Approach | Weight |
     |---|---|
     | Half step below the target | 3.0 |
     | Half step above the target | 2.0 |
     | A scale tone of the current chord 1–2 semitones away | 1.25 each |
     | The target's 5th, above or below (dominant approach) | 0.75 each |

     Candidates must be in range and within an octave of the current target. In a 2-beat span the approach may not repeat beat 1. If nothing qualifies, a chromatic neighbor is used.
   - **Beats in between** (only in 4-beat spans: beats 2 and 3) walk from the target toward the approach note through the chord's scale (`_fill_middle`). Each note moves at most 5 semitones and never repeats the previous note. Chord tones are favored (2×), small steps of 1–2 semitones are favored (1.5×), and notes close to an even path toward the approach note are favored. It makes up to 40 attempts; if none works, it steps chromatically toward the approach note.
   - A 1-beat span is just its target.
4. The next target becomes the current target, and the generator moves on to the next span.

The very first target is the first chord's root in the octave closest to MIDI 38 (D2).

## Rules the output follows

The generator tests check these on every preset, in several keys and seeds:

- Every note is within E1–G3.
- No interval is larger than an octave, and most motion (at least 75%) is 5 semitones or less.
- Beat 1 of every span is a chord tone, and it's the root most of the time.
- Every chorus starts on the root of the first chord.
- The last beat of each span approaches the next note: chromatically, by a scale step, or from its 5th.
- No note is repeated across a bar line. This follows from the structure: the last note of a bar is an approach note, which is never the same as the target that follows it.
