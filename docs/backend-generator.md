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
| `COMFORTABLE_HIGH` | 50 (D3) | Notes above this are allowed but discouraged |
| `MAX_LEAP` | 12 | No interval between consecutive notes is larger than an octave |

## How a line is built

The chords are first flattened into **spans**: one span for each chord in each bar of each chorus, with its starting beat and length (1, 2 or 4 beats). The generator then walks through the spans, carrying the **target** note for the current span forward from the previous span.

For each span:

1. **Choose the next span's target pitch class** (`_choose_target_pc`). It depends on what came before:
   - **Top of the form** (bar 0, beat 0 of a chorus): always the root. After the very last span, the line leads back to the first chord's root.
   - **After a diminished chord** whose root is a half step below the next chord's 3rd or 5th: usually (`DIM_RESOLUTION_RATE`, 80%) that note. `Eb7 Edim7 | Bb6` gives Eb–E–F in the bass.
   - **A new chord** (`NEW_CHORD_TARGETS`): the root 90% of the time, the 3rd 6% and the 5th 4%.
   - **The same chord again** (`REPEATED_CHORD_TARGETS`): the root 50%, the 3rd and the 5th 25% each, so static chords develop.
2. **Write the span's notes**, starting on the current target, and place the next target in an octave. How depends on the span's length (below).
3. The next target becomes the current target, and the generator moves on to the next span.

### Four-beat spans (`_walk_bar`)

Beats 1–3 follow one of the walking patterns in `PATTERNS`, such as 1–2–3, 1–3–5 or 8–7–5, rising, falling or turning back. Patterns are written as scale positions, so the same pattern fits any chord quality; a pattern that needs a note the chord doesn't have is skipped. Two patterns pass through a chromatic note on beat 3, and only as part of a run in half steps (`F G Ab A | Bb`).

Beat 4 is an **approach note** into the next target: a half step below or above it, a scale step from it, or its 5th.

No approach note, in spans of any length, is the major 3rd of a minor or diminished chord (E natural over Cm7), because it contradicts the chord.

On a blues (a preset with `blues=True`), the patterns in `BLUE_PATTERNS` are available too. Beat 2 is a **blue note**, the chord's b3 or #4, and beat 3 always resolves it by a half step: `F Ab A`, `F B C`, `C B Bb`. Blue notes on beat 2 come only from these patterns. They are relative to each chord, so the b3 always leans on that chord's own 3rd or 2nd; over C7 it's Eb. `BLUE_NOTE_COST` sets how often they appear: about one four-beat bar in five at 0, less often if it's higher.

Every pattern that fits is combined with every octave of the next target and every approach note. Combinations that leave the range, leap more than an octave or repeat a note back to back are dropped. The rest are scored as a whole, and a lower cost is better:

| Cost | Why |
|---|---|
| `LEAP_COST` | Steps are free. 3rds and 4ths cost little, 5ths and octaves a bit more, and tritones, 6ths and 7ths the most |
| `LEAP_RECOVERY` | Takes some cost off when a leap of a 4th or more is followed by a step back the other way |
| `BLUE_NOTE_COST` | Sets how often blue-note patterns are used |
| `REVERSAL_COST` | Keeps the line going in one direction, including across the bar line |
| `UNRECOVERED_COST` | Discourages two large moves in a row in the same direction |
| `REPEAT_COST` | Discourages hearing a pitch twice in a bar |
| `SAME_PATTERN_COST` | Discourages using the same pattern as the previous four-beat bar |
| `WEAK_BEAT_3_COST` | Favors a chord tone on beat 3 |
| `REGISTER_COST` | Pulls the next target toward the [phrase contour](#phrases) |
| `HIGH_NOTE_COST` | Discourages notes above `COMFORTABLE_HIGH` |

One combination is then picked at random, favoring low costs. `TEMPERATURE` sets how strongly: lower is more predictable, higher is more varied. All of these are constants at the top of the file, so they can be tuned by ear.

### Two-beat spans (`_walk_half_bar`)

Beat 2 is either a chord tone or a step from the next target. Every choice is combined with every octave of the next target and scored with the same leap, direction and register costs, plus one for the note itself:

| Beat 2 | Cost |
|---|---|
| Chord tone a step from the target (`G B \| C`) | None |
| Any other chord tone | `CHORD_TONE_LEAP_COST` |
| Scale note a step from the target | `SCALE_NOTE_COST` |
| Half step from the target, outside the scale | `OUTSIDE_NOTE_COST` (high, because it hides the chord) |

### One-beat spans

Just the target. The next target goes in the nearest octave.

## Phrases

The line has a shape longer than one bar. Every four bars (`PHRASE_BARS`) it heads for a new point: a high one around B2 (`PHRASE_HIGH`), then a low one around Bb1 (`PHRASE_LOW`), and so on, each moved up or down a little at random (`_phrase_points`). `_contour` draws a straight line between the points, and `REGISTER_COST` pulls each new target toward it.

### Opening note and looping

The very first target, the **opening note**, is the first chord's root in the octave closest to MIDI 38 (D2). It depends only on the preset and key, not on the seed.

The last bar leads back to that exact note. In loop mode the app fetches one chorus at a time, each a new line, so this makes every chorus join smoothly to the next. If the opening note is too far away to reach in the last bar, the line leads to the same note in another octave; this needs a drop of more than 20 semitones over a minor or diminished chord, which the current presets never have.

## Rules the output follows

The generator tests check these on every preset, in several keys and seeds:

- Every note is within E1–G3.
- No interval is larger than an octave, and at least 75% of the motion is 5 semitones or less. At least 10% of moves are a 4th or more, and 3–10% are a 5th or more.
- Beat 1 of every span is a chord tone: the root on at least 85% of new chords, and on 35–65% of repeated chords.
- At least 35% of four-beat bars go steadily up or down, at most 10% repeat a pitch, and at least 85% have a chord tone on beat 3.
- The line changes direction on at most 45% of its moves.
- A note outside the chord's scale on beat 3 is always a passing note in a rising half-step run.
- On the blues, 10–30% of four-beat bars have a blue note on beat 2, always from a blue-note pattern and resolved by a half step. Rhythm Changes has none.
- Every chorus starts on the root of the first chord, and the last note of the line approaches the opening note.
- Every chorus spans at least an octave, the line rises and falls with the phrase contour, and at most 5% of notes are above D3.
- Beat 4 of a four-beat span approaches the next note: chromatically, by a scale step, or from its 5th.
- Beat 2 of a two-beat span is a chord tone or a step from the next note.
- There is never a major 3rd over a minor or diminished chord.
- A passing diminished chord resolves up a half step at least 70% of the time.
- No note is repeated across a bar line. This follows from the structure: candidates that repeat a note back to back are dropped.
