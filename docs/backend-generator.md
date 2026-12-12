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
| `CENTER` | 40 (E2) | Where the line is gently pulled toward |
| `COMFORTABLE_HIGH` | 50 (D3) | Notes above this are allowed but discouraged |
| `MAX_LEAP` | 12 | No interval between consecutive notes is larger than an octave |

## How a line is built

The chords are first flattened into **spans**: one span for each chord in each bar of each chorus, with its starting beat and length (1, 2 or 4 beats). Each span is planned towards the **target**: the note that starts the next span. Beat 1 of every bar is the root, except in the second bar of a boogie.

`_compose` returns the line span by span, with the name of the pattern each four-beat bar uses, which is handy for finding out where an odd bar came from. `generate` turns it into note events.

### Four-beat spans (`_walk_bar`)

Every bar is a named pattern; no note is chosen on its own. Which patterns fit depends on how far the next root is from this one. The fixed ones are in the `PATTERNS` table, written as degrees of the chord:

| Next root | Pattern | Degrees | Example |
|---|---|---|---|
| Up a 4th | walk up | 1 2 b3 3 | `F G Ab A → Bb` |
| Up a 5th (or down a 4th) | walk up to the 5th | 1 2 3 #4 | `Bb C D E → F` |
| | walk down to the 5th | 1 b7 6 b6 | `F Eb D Db → C` |
| The same | arpeggio | 1 3 5 7 | `F A C Eb → F` |
| The same, or up a 4th | scalar | 1 2 3 5 | `F G A C → Bb` |
| | scale down | 1 b7 6 5 | `F Eb D C → Bb` |
| Anything else | triad | 1 3 5, then a half step from the target | `C E G A → Bb` |

Two more fit every movement. They choose beats 3 and 4 to close in on the target, and beat 2 is the chord tone that joins them most smoothly to beat 1 (`_connector`):

- **enclosure**: a step above the target, then a half step below it: `F Eb C A → Bb`;
- **double chromatic**: two half steps into the target, from below (`Ab A → Bb`) or above.

Beat 4 is always a step from the target, or its 5th. The 3rd, 5th and 7th are the chord's own, and a 6 chord uses its 6th as the 7th. The walk up is 1 2 b3 3 over every chord, so it plays `G A Bb B → C` over Gm7.

**The boogie** takes two bars, `F A C D | Eb D C A`. It's used only where one chord lasts two bars of the same chorus and then moves to the same root or up a 4th. There, it starts on about a quarter of the bars (`BOOGIE_RATE`).

**Choosing.** Each pattern has a weight, which sets how common it is. That's multiplied by a quality for the octaves it would use: lower the further the target is from `CENTER`, and much lower (`AWKWARD`) if the bar goes above `COMFORTABLE_HIGH` or an enclosure or double chromatic needs a leap of more than a 5th. One pattern is picked at random, then its octaves. The same pattern isn't used in two bars in a row if another fits.

### Two-beat spans (`_walk_half_bar`)

The second note is either a chord tone or a step from the next target. If it falls on beat 4, it must be a step from the next root. Every choice is combined with every octave of the next target and scored with the same leap, direction and register costs, plus one for the note itself:

| Second note | Cost |
|---|---|
| Chord tone a step from the target (`G B \| C`) | None |
| Any other chord tone | `CHORD_TONE_LEAP_COST` |
| Scale note a step from the target | `SCALE_NOTE_COST` |
| Half step from the target, outside the scale | `OUTSIDE_NOTE_COST` (high, because it hides the chord) |

### One-beat spans

Just the target. The next target goes in the nearest octave.

## Opening note and looping

The very first target, the **opening note**, is the first chord's root in the octave closest to MIDI 38 (D2). It depends only on the preset and key, not on the seed.

The last bar leads back to that exact note. In loop mode the app fetches one chorus at a time, each a new line, so this makes every chorus join smoothly to the next. If the opening note is too far away to reach in the last bar, the line leads to the same note in another octave.

## Rules the output follows

The generator tests check these on every preset, in several keys and seeds:

- Every note is within E1–G3.
- No interval is larger than an octave, and at least 75% of the motion is 5 semitones or less.
- Every four-beat bar is one of the named patterns, and its beat 4 is a step from the next note or its 5th, except at the end of a boogie.
- At least half of the bars whose root moves by a 4th or 5th use a walk.
- A boogie always covers exactly two bars of one chord, within one chorus.
- The same pattern is rarely used twice in a row.
- Beat 2 of a bar with two chords is a chord tone or a step from the next note.
- The last note of the line leads to the opening note.
- At least 95% of choruses span an octave or more, and at most 5% of notes are above D3.
- No note is repeated across a bar line. This follows from the structure: candidates that repeat a note back to back are dropped.
