# Audio engine (`frontend/src/audio/engine.ts`)

`AudioEngine` plays the bassline and drums with Tone.js. It owns the synthesizers, the mixer and the Tone.js transport, and fetches basslines through the [API client](frontend-api-client.md). `App` creates a single engine and keeps it for the life of the page.

## Construction

```ts
new AudioEngine(fetcher = fetchBassline)
```

The fetcher can be replaced, which is how the tests supply basslines without a server.

## Sound

The audio nodes are created on the first `play()` and reused afterwards. Browsers only allow audio to start after a user gesture, so nothing is created before Play is pressed.

| Part | Tone.js node | Settings |
|---|---|---|
| Bass | `MonoSynth` | Triangle wave through a 24 dB/oct low-pass filter whose envelope sweeps up from 180 Hz, for a round, plucked tone |
| Ride | `MetalSynth` | 330 Hz, short decay, at −22 dB |
| Hi-hat | `NoiseSynth` | White noise through a 7 kHz high-pass filter, very short decay, at −18 dB |
| Kick | `MembraneSynth` | Pitched at C1 with a fast pitch drop, at −14 dB |

The bass goes through one `Volume` node and all the drums through another. Both feed the speakers.

## Mixer

- `setVolume(part, value)` sets the `bass` or `drums` volume, linear from 0 to 1, clamped. It's converted to decibels (`gainToDb`), with a floor so 0 doesn't become −∞.
- `setMute(part, muted)` mutes or unmutes a part.

The defaults are bass 0.8 and drums 0.6. Settings made before the first play are kept and applied when the nodes are created. Changes apply immediately, including during playback.

## Tempo

`setTempo(bpm)` changes the transport's tempo immediately, including during playback. `getTempo()` returns it. The engine starts at 120 BPM, and `play()` sets the tempo from its options.

## Playback

```ts
await engine.play({ presetId, key, tempo, choruses, loop, onEnd?, onError? })
```

1. Stops anything already playing.
2. Starts browser audio (`Tone.start()`) and creates the audio nodes if needed.
3. Fetches the bassline: all `choruses` at once, or a single chorus in loop mode.
4. Sets up the transport: tempo, swing 0.6 on eighth notes, position 0.
5. Schedules three kinds of `Tone.Part`, using the [scheduling helpers](frontend-schedule.md):
   - the count-in hi-hat clicks, in bar 0;
   - the one-bar drum pattern, looping from bar 1;
   - the bass notes, from bar 1.
6. Ends, depending on the mode:
   - **Fixed choruses:** the drums stop at the end time, and a one-off transport event then calls `stop()` and `onEnd()`.
   - **Loop forever:** the engine schedules a prefetch (below).
7. Starts the transport 0.1 s from now, which gives the audio thread time to prepare, and sets `playing` to true.

### Loop mode

Halfway through each chorus (`prefetchTime`), the engine:

1. disposes the previous chorus's bass part, so memory doesn't grow;
2. fetches one new chorus;
3. schedules it as the next chorus;
4. schedules the same step for that chorus.

Each chorus therefore gets a fresh line, fetched well before it's needed. If a fetch fails, `onError(err)` is called; `App` then stops playback and shows the error.

### Stopping and stale requests

`stop()` stops the transport, cancels all scheduled events, disposes every part and sets `playing` to false.

Every `play()` and `stop()` increments a **token**. Asynchronous work captures the token when it starts and does nothing if the token has changed by the time it finishes. This covers a bassline arriving after the user pressed Stop, a prefetch from an earlier play, and the end-of-song event. Pressing Stop while the first bassline is loading therefore never starts playback.
