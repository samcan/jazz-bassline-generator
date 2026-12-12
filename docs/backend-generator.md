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

The chords are first flattened into **spans**: one span for each chord in each bar of each chorus, with its starting beat and length (1, 2 or 4 beats). The generator then walks through the spans, carrying the **target** note for the current span forward from the previous span.

For each span:

1. **Choose the next span's target pitch class** (`_choose_target_pc`). A span that starts on beat 1 always starts on the **root**. A chord that starts in the middle of a bar starts on the root 90% of the time, the 3rd 6% and the 5th 4% (`MID_BAR_TARGETS`).
2. **Write the span's notes**, starting on the current target, and place the next target in an octave. How depends on the span's length (below).
3. The next target becomes the current target, and the generator moves on to the next span.

### Four-beat spans (`_walk_bar`)

- **Beat 1** is the root.
- **Beats 2 and 3** (`_openings`) are one of:
  - an **arpeggio**: two different chord tones other than the root, in either order and in any octave within an octave of the root. The 3rd and 5th can go below the root, as in `C E G A | Bb` with the E and G below the C. Using the 7th (or the 6th of a 6 chord) is allowed but costs a little (`SEVENTH_COST`);
  - a **scale walk**: the next two notes of a scale, going up or down from the root. The scale is the chord's own, which is Mixolydian for a dominant 7th. On a blues (a preset with `blues=True`), it can also be the chord's blues scale (`F Ab Bb` or `F Eb C` over F7). Over a chord with a major 3rd, the walk can also pass through the b3 on beat 3, if beat 4 carries on to the 3rd: `C D D# E | F`.

    A walk can jump an octave after beat 1 and carry on in its direction: in `C3 D2 D#2 E2 | F2`, the line still rises. `OCTAVE_SHIFT_COST` sets how often.
- **Beat 4** (`_approaches`) is a step above or below the next bar's root: a chromatic half step, or a whole step in the chord's scale. Beat 3 must be at most a major 3rd from it (`MAX_INTO_BEAT_4`), so the line moves into it smoothly.

Beat 4 is never the major 3rd of a minor or diminished chord (E natural over Cm7), because it contradicts the chord. The same goes for two-beat spans.

Every opening is combined with every octave of the next root and every beat 4. Combinations that leave the range, leap more than an octave or repeat a note back to back are dropped. The rest are scored as a whole, and a lower cost is better:

| Cost | Why |
|---|---|
| `LEAP_COST` | Steps are free. 3rds and 4ths cost little, 5ths, 6ths and octaves more, and tritones and 7ths the most |
| `LEAP_RECOVERY` | Takes some cost off when a leap of a 4th or more is followed by a step back the other way |
| `OCTAVE_SHIFT_COST` | Replaces the leap cost when a scale walk jumps an octave after beat 1 |
| `SCALE_WALK_COST`, `SEVENTH_COST` | Set the balance between scale walks, plain arpeggios and arpeggios with the 7th |
| `REVERSAL_COST` | Keeps the line going in one direction, including across the bar line |
| `UNRECOVERED_COST` | Discourages two large moves in a row in the same direction |
| `REPEAT_COST` | Discourages hearing a pitch twice in a bar |
| `SAME_SHAPE_COST` | Discourages repeating the exact shape of the previous bar's beats 1–3 |
| `REGISTER_COST` | Pulls the next target toward `CENTER` |
| `HIGH_NOTE_COST` | Discourages notes above `COMFORTABLE_HIGH` |

One combination is then picked at random, favoring low costs. `TEMPERATURE` sets how strongly: lower is more predictable, higher is more varied. All of these are constants at the top of the file, so they can be tuned by ear.

### Direction

Once a movement is established, the next bar usually keeps it. Each bar has a direction, up or down: from beat 2 to beat 3 in a four-beat bar, and from the first note of each chord to the second in a bar with two chords. At each bar line the direction is kept 66% of the time (`KEEP_DIRECTION_RATE`) and reversed otherwise, and only lines that move that way are considered. If none fit, as at the ends of the range, any direction is allowed, so in practice a little under 66% of bars keep the direction.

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
- No interval is larger than an octave, and at least 75% of the motion is 5 semitones or less. At least 10% of moves are a 4th or more, and 3–14% are a 5th or more.
- Beat 1 of every bar is the root, and a chord that starts mid-bar starts on a chord tone.
- In a four-beat bar, beats 2 and 3 are an arpeggio or a scale walk. The blues scale is used on the blues only.
- Beat 4 of every bar is a half or whole step from the next note.
- Beat 2 of a bar with two chords is a chord tone or a step from the next note.
- There is never a major 3rd over a minor or diminished chord.
- A bar keeps the previous bar's direction 58–72% of the time.
- The line changes direction on at most 45% of its moves.
- The last note of the line is a step from the opening note.
- Every chorus spans at least an octave, and at most 8% of notes are above D3.
- No note is repeated across a bar line. This follows from the structure: candidates that repeat a note back to back are dropped.
