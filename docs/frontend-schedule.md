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

A `DrumHit` has a `time` (within one bar), a `drum` (`ride`, `hat` or `kick`) and a `velocity`.

`drumPattern()` is one bar of swing time, which the engine loops:

| Beat | Ride | Hi-hat | Kick |
|---|---|---|---|
| 1 | 0.65 | | 0.7 |
| 2 | 0.75, plus a skip note on the "and" at 0.5 | 0.7 | 0.7 |
| 3 | 0.65 | | 0.7 |
| 4 | 0.75, plus a skip note on the "and" at 0.5 | 0.7 | 0.7 |

This is the classic "ding, ding-da, ding, ding-da" ride pattern, with the hi-hat on 2 and 4 and a "feathered" kick on every beat. The kick's velocity is as high as the others' because its recording is already a very soft hit. The skip notes are written on the straight eighth (`x:1:2`, `x:3:2`); the transport's swing setting delays them into the swung position.

`countInPattern()` is a hi-hat click on every beat of the count-in, with the first click louder (0.9, then 0.7).

## Keys

`KEYS` lists the 12 keys offered in the UI, with flat names: C, D♭, D, E♭, E, F, G♭, G, A♭, A, B♭, B.
