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
2. **Write the span's notes**, starting on the current target, and place the next target in an octave. How depends on the span's length (below).
3. The next target becomes the current target, and the generator moves on to the next span.

### Four-beat spans (`_walk_bar`)

Beats 1–3 follow one of the walking patterns in `PATTERNS`, such as 1–2–3, 1–3–5 or 8–7–5, rising, falling or turning back. Patterns are written as scale positions, so the same pattern fits any chord quality; a pattern that needs a note the chord doesn't have is skipped. Two patterns pass through a chromatic note on beat 3, and only as part of a run in half steps (`F G Ab A | Bb`).

Beat 4 is an **approach note** into the next target: a half step below or above it, a scale step from it, or its 5th.

Every pattern that fits is combined with every octave of the next target and every approach note. Combinations that leave the range, leap more than an octave or repeat a note back to back are dropped. The rest are scored as a whole, and a lower cost is better:

| Cost | Why |
|---|---|
| `LEAP_COST` | Steps are free, and larger intervals cost more; an octave costs less than a 6th or 7th |
| `REVERSAL_COST` | Keeps the line going in one direction, including across the bar line |
| `UNRECOVERED_COST` | Discourages two large moves in a row in the same direction |
| `REPEAT_COST` | Discourages hearing a pitch twice in a bar |
| `SAME_PATTERN_COST` | Discourages using the same pattern as the previous four-beat bar |
| `WEAK_BEAT_3_COST` | Favors a chord tone on beat 3 |
| `REGISTER_COST` | Pulls the next target toward `CENTER` |

One combination is then picked at random, favoring low costs. `TEMPERATURE` sets how strongly: lower is more predictable, higher is more varied. All of these are constants at the top of the file, so they can be tuned by ear.

### Two-beat spans

The next target goes in the octave nearest the current one, with a gentle pull toward `CENTER` (`_place_target`). Beat 2 is an approach note into it (`_choose_approach`), picked with these weights, and never repeats beat 1:

| Approach | Weight |
|---|---|
| Half step below the target | 3.0 |
| Half step above the target | 2.0 |
| A scale tone of the current chord 1–2 semitones away | 1.25 each |
| The target's 5th, above or below (dominant approach) | 0.75 each |

If nothing qualifies, a chromatic neighbor is used.

### One-beat spans

Just the target.

The very first target is the first chord's root in the octave closest to MIDI 38 (D2).

## Rules the output follows

The generator tests check these on every preset, in several keys and seeds:

- Every note is within E1–G3.
- No interval is larger than an octave, and most motion (at least 75%) is 5 semitones or less.
- Beat 1 of every span is a chord tone, and it's the root most of the time.
- At least 35% of four-beat bars go steadily up or down, at most 10% repeat a pitch, and at least 85% have a chord tone on beat 3.
- On the blues, the line changes direction on at most 45% of its moves.
- A note outside the chord's scale on beat 3 is always a passing note in a rising half-step run.
- Every chorus starts on the root of the first chord.
- The last beat of each span approaches the next note: chromatically, by a scale step, or from its 5th.
- No note is repeated across a bar line. This follows from the structure: the last note of a bar is an approach note, which is never the same as the target that follows it.
