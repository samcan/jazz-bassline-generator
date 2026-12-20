# Bassline generator (`backend/app/generator.py`)

Composes a walking bassline: one quarter note per beat, for any number of choruses of a preset, in any key.

## Entry point

```python
generate(preset, key, choruses=1, seed=None, ending=False) -> list[NoteEvent]
```

- Returns one `NoteEvent` per beat, in order: `chorus`, `bar` (0-based within the form), `beat` (0–3), `midi` pitch, and `duration_beats` (always 1).
- `seed` makes the output reproducible: the same preset, key, chorus count and seed always give the same line. Each chorus is different from the others.
- With `ending`, the line lands on the last chord's root instead of leading back to the top (see [Ending on the root](#ending-on-the-root)).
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

The chords are first flattened into **spans**: one span for each chord in each bar of each chorus, with its starting beat and length (1, 2 or 4 beats). Each span is planned towards the **target**: the note that starts the next span. Every chord starts on its root, except in the second bar of a boogie and sometimes when the chord [repeats](#starting-on-the-3rd-or-5th).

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

Beat 4 is always a step from the target, or its 5th. The 3rd, 5th and 7th are the chord's own, and a 6 chord uses its 6th as the 7th. So does a plain triad: `C` is played like `C6`. The 9th and 13th of an extended chord don't change the patterns, so `C13` is played like `C7`. The walk up is 1 2 b3 3 over every chord, so it plays `G A Bb B → C` over Gm7.

**The boogie** takes two bars, `F A C D | Eb D C A`. It's used only where one chord lasts two bars of the same chorus and then moves to the same root or up a 4th. There, it starts on about a quarter of the bars (`BOOGIE_RATE`).

**Choosing.** Each pattern has a weight, which sets how common it is. That's multiplied by a quality for the octaves it would use: lower the further the target is from `CENTER`, and much lower (`AWKWARD`) if the bar goes above `COMFORTABLE_HIGH` or an enclosure or double chromatic needs a leap of more than a 5th. One pattern is picked at random, then its octaves. The same pattern isn't used in two bars in a row if another fits.

#### Starting on the 3rd or 5th

When a chord repeats from the bar before, the new bar starts on its 3rd or 5th instead of the root about 20% of the time (`REPEATED_CHORD_START_RATE`, in `_next_targets`). The first bar of a chorus never does. These bars have their own patterns back to the root, and can use enclosures and double chromatics to any target:

| Pattern | Degrees | Over F7 |
|---|---|---|
| 5th up to the root | 5 6 b7 7 | `C D Eb E → F` |
| 3rd up to the root | 3 5 6 7 | `A C D E → F` |
| 3rd down to the root | 3 b3 2 b2 | `A Ab G Gb → F` |

#### Octave drop

A pattern that only rises can drop an octave after beat 1 and carry on: `C3 D2 Eb2 E2 → F2` (`_registers`). The note names keep rising while the line moves back down the neck. It does this whenever it would otherwise go above `COMFORTABLE_HIGH`, and about 10% of the time anyway for color (`OCTAVE_DROP_RATE`). It can't drop below the open E string. The boogie's first bar can drop too, and its second bar follows on from there.

### Two-beat spans (`_lead_in`)

The chord's root, then a note that leads to the next root:

| Second note | Weight | `C7 → F7` |
|---|---|---|
| Half step below the next root | 4 | `C E` |
| Scale step from it | 2 | `C G` |
| Half step above it | 1.5 | `C Gb` |
| The chord's own 3rd | 1.5 | `C E` |

A note that does two jobs gets both weights, so E is the favorite here. The second note is never the root again in another octave. If the next root is the same, there's nothing new to lead into, and the second note is the chord's 3rd or 5th. This covers a chord that repeats and one that only changes its type: `Bb6 Bb7` plays `Bb D Bb` or `Bb F Bb`, then leads on from the Bb7. The octaves are chosen with the same quality as four-beat bars.

### One-beat spans

Just the target. The next target goes in the nearest octave.

## Opening note and looping

The very first target, the **opening note**, is the first chord's root in the octave closest to MIDI 38 (D2). It depends only on the preset and key, not on the seed.

The last bar leads back to that exact note. In loop mode the app fetches one chorus at a time, each a new line, so this makes every chorus join smoothly to the next. If the opening note is too far away to reach in the last bar, the line leads to the same note in another octave.

## Ending on the root

With `ending=True`, the last bar of the last chorus finishes the tune. The choruses before it still lead back to the top.

**One chord in the last bar** (`_ending_bar`): the bar starts on the root, even if the chord repeats, and plays one of the patterns in the `ENDINGS` table:

| Pattern | Degrees | Over F7 |
|---|---|---|
| ending up | 1 3 5 1 | `F A C F`, ending an octave higher |
| ending down | 1 5 3 1 | `F C A F`, ending an octave lower |
| ending on the same root | 1 b7 5 1 | `F Eb C F` |

The three are equally likely, except that one that goes above `COMFORTABLE_HIGH` is rare, and one that leaves the range isn't used. At least one fits every root. The b7 comes from the chord's scale, so over Bb6 it's an A. There's no octave drop here.

**Two chords in the last bar:** beat 3 is the last chord's 5th and beat 4 its root, so `Gm7 F7` ends `C F`. Beat 2 leads into beat 3 as usual, but is never the same note. If both chords have the same root, beat 2 is the first chord's 3rd: `Bb6 Bb7` is `Bb D F Bb`. If the 5th is also the root of the chord before, which beat 1 has just played, beat 3 is a half step below the last root instead, and beat 2 is the 5th of the chord before: `C7 F7` is `C G E F` (`_ending_approach`, `_ending_first_half`, `_ending_second_half`).

## Rules the output follows

The generator tests check these on every preset, in several keys and seeds:

- Every note is within E1–G3.
- No interval is larger than an octave, and at least 75% of the motion is 5 semitones or less.
- Every four-beat bar is one of the named patterns, and its beat 4 is a step from the next note or its 5th, except at the end of a boogie.
- At least half of the bars whose root moves by a 4th or 5th use a walk.
- A boogie always covers exactly two bars of one chord, within one chorus.
- The same pattern is rarely used twice in a row.
- Every new chord starts on its root. A repeated chord starts on its 3rd or 5th 12–28% of the time.
- Beat 2 of a bar with two chords is a chord tone or a step from the next note. If both chords have the same root, it is the first chord's 3rd or 5th.
- The last note of the line leads to the opening note or, with `ending`, is the last chord's root, on beat 4.
- At least 95% of choruses span an octave or more, and at most 2% of notes are above D3. The first notes of eight bars in a row are never all high or all low.
- No note is repeated across a bar line. This follows from the structure: candidates that repeat a note back to back are dropped.
