# Audio scheduling (`frontend/src/audio/schedule.ts`)

Pure timing helpers with no audio and no Tone.js import, so every timing decision can be unit tested. The [audio engine](frontend-audio-engine.md) uses them to place notes and drum hits on the Tone.js transport.

## Transport times

Times are Tone.js "bars:quarters:sixteenths" strings, e.g. `"5:2:0"` for beat 3 of bar 5 (all 0-based).

| Constant or function | Meaning |
|---|---|
| `BEATS_PER_BAR` | 4 |
| `COUNT_IN_BARS` | 1: one bar of count-in before the bass starts |
| `transportTime(bar, beat, sixteenth = 0)` | Formats a transport time string |
| `chorusStartBar(chorus, formBars)` | First bar of a chorus on the transport: the count-in, plus `chorus × formBars` |
| `endTime(choruses, formBars)` | Where playback ends: the start of the chorus after the last one |
| `prefetchTime(chorus, formBars)` | Halfway through a chorus, rounded down to a bar. In loop mode, the next chorus is fetched here. |
| `loopBatch(formBars)` | How many choruses to fetch at a time in loop mode: one, or enough for `MIN_LOOP_BARS` (8) bars if the tune is shorter |

For example, with the 12-bar blues the count-in is bar 0, chorus 1 is bars 1–12, chorus 2 starts at bar 13, and two choruses end at `"25:0:0"`.

## Bass notes

`scheduleNotes(notes, formBars, chorusOffset = 0)` converts the backend's note events into `ScheduledNote`s:

| Field | Value |
|---|---|
| `time` | Transport time of the event's chorus, bar and beat |
| `note` | The pitch name, e.g. MIDI 41 → `F2` (`midiToNoteName`, using sharp names) |
| `duration` | `0:<duration_beats>:0`, a quarter note |
| `velocity` | 0.9 on beats 1 and 3, 0.8 on beats 2 and 4 (a slight accent) |
| `bar`, `beat` | The event's position within the form (not on the transport), for the chart highlight |

`chorusOffset` shifts the notes later by whole choruses. Loop mode fetches one chorus at a time, and each one arrives labeled as chorus 0, so the offset puts it in the right place.

## Drums

A `DrumBar` is one bar of drums: four beats, each a list of `BeatHit`s with a `drum`, a `velocity` and an `offset`, the fraction of the beat that has passed. The drums are `ride`, `hat`, `kick`, `kickAccent`, `snare`, `highTom`, `lowTom` and `crash`.

`GROOVE` is one bar of swing time:

| Beat | Ride | Hi-hat | Kick |
|---|---|---|---|
| 1 | 0.65 | | 0.7 |
| 2 | 0.75, plus a skip note at 0.5 | 0.7 | 0.7 |
| 3 | 0.65 | | 0.7 |
| 4 | 0.75, plus a skip note at 0.5 | 0.7 | 0.7 |

This is the classic "ding, ding-da, ding, ding-da" ride pattern, with the hi-hat on 2 and 4 and a "feathered" kick on every beat. The kick's velocity is as high as the others' because its recording is already a very soft hit. The skip notes fall 0.7 of the way through the beat (`SWING_OFFSET`).

The swing is written into the offsets, and the Tone.js transport's own swing setting is off. That setting moves everything that isn't on a beat, so it would bend the fills' triplets out of shape.

### Flourishes

`CHORUS_FILLS` are six fills for the last bar of a chorus, and `ENDINGS` are three last bars for the tune. All were [chosen by ear](instrument-samples.md#how-the-flourishes-were-chosen-december-2026). S is the snare, H the high tom, L the low tom, and `.` a rest; each beat is divided into triplets.

| Fill | Beat 1 | Beat 2 | Beat 3 | Beat 4 |
|---|---|---|---|---|
| 1, triplets down the kit | `S S S` | `H H H` | `L L L` | `S . L` |
| 2, swung eighths | `S . S` | `H . H` | `L . S` | `H . L` |
| 3, light comping, with the ride's groove | `. . S` | | `S . S` | `. . L` |
| 4, broken triplets | `S . S` | `. H H` | `S L .` | `H L L` |
| 5, snare build, getting louder | `S S S` | `S S S` | `S S S` | `S H L` |
| 6, call and answer | `S . S` | `. . H` | `S . S` | `L L L` |

| Ending | Beat 1 | Beat 2 | Beat 3 | Beat 4 |
|---|---|---|---|---|
| 1, triplets down the kit | `S S S` | `H H H` | `L L L` | crash and accented kick |
| 2, swung eighths | `S . S` | `H . H` | `L . L` | crash and accented kick |
| 3, snare build, getting louder | `S S S` | `S S S` | `S H L` | crash and accented kick |

The feathered kick and the hi-hat on 2 and 4 carry on under them all, except on the final hit. Forms shorter than `MIN_FILL_BARS` (4) get no chorus fills.

### Scheduling

`scheduleDrums(lastBar, formBars, chorusIndex)` returns a chorus of `DrumHit`s with transport times: `GROOVE` in every bar but the last, which is `lastBar`.

`countInPattern()` is a hi-hat click on every beat of the count-in, with the first click louder (0.9, then 0.7).

## Keys

`KEYS` lists the 12 keys offered in the UI, with flat names: C, D♭, D, E♭, E, F, G♭, G, A♭, A, B♭, B.
