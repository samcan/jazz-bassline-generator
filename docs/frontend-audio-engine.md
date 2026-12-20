# Audio engine (`frontend/src/audio/engine.ts`)

`AudioEngine` plays the bassline and drums with Tone.js. It owns the [instruments](frontend-instruments.md) (recorded samples, with synth fallbacks), the reverbs, the mixer and the Tone.js transport, and fetches basslines through the [API client](frontend-api-client.md). `App` creates a single engine and keeps it for the life of the page.

## Construction

```ts
new AudioEngine(fetcher = fetchBassline, random = Math.random)
```

The fetcher can be replaced, which is how the tests supply basslines without a server. `random` picks the drum fills and endings.

## Sound

### Loading: `preload()`

`App` calls `preload()` as soon as the page loads, so the samples download while the user picks a tune. The first call builds the audio nodes and loads both instruments; later calls return the same promise, so everything is loaded once.

1. Creates a `Volume` node for the bass and one for the drums, both feeding the speakers.
2. Creates a `Tone.Reverb` for each, with the `ROOM_REVERB` settings, feeding its `Volume`. Each reverb comes before its volume, so muting an instrument mutes its reverb too.
3. Chooses the sample format with `chooseFormat()` (see [Instruments](frontend-instruments.md#sample-format-formatts)): MP3, or Ogg Vorbis if this browser decodes MP3 late.
4. Loads the sampled bass and the sampled drums in that format at the same time, each into its reverb.
5. If an instrument's samples fail to load, uses its synth instead, into the same reverb, and records the error.

It resolves to a `SoundStatus`, which never rejects for a sample failure. `formatReason` is there only when Ogg Vorbis was chosen:

```ts
{ bass: 'samples' | 'synth', drums: 'samples' | 'synth', format: 'mp3' | 'ogg', formatReason?: string, errors: string[] }
```

`App` shows it in the status line and disables Play until it arrives. `play()` also waits for it, so playback never starts before the instruments are ready.

The chain for each instrument is: sampler (or synth) → reverb → volume and mute → speakers.

## Mixer

- `setVolume(part, value)` sets the `bass` or `drums` volume, linear from 0 to 1, clamped. It's converted to decibels (`gainToDb`), with a floor so 0 doesn't become −∞.
- `setMute(part, muted)` mutes or unmutes a part.

The defaults are bass 0.8 and drums 0.6. Settings made before the first play are kept and applied when the nodes are created. Changes apply immediately, including during playback.

## Tempo

`setTempo(bpm)` changes the transport's tempo immediately, including during playback. `getTempo()` returns it. The engine starts at 120 BPM, and `play()` sets the tempo from its options.

## Playback

```ts
await engine.play({ presetId, bars?, key, tempo, choruses, loop, onEnd?, onError?, onPosition?, sendFirst? })
```

1. Stops anything already playing.
2. Starts browser audio (`Tone.start()`).
3. Fetches the bassline, and waits for `preload()` at the same time. It fetches all `choruses` at once, or a single chorus in loop mode (several for a [very short tune](#loop-mode)). For fixed choruses it also asks for an `ending`, so the last bar [lands on the root](backend-generator.md#ending-on-the-root); in loop mode every chorus leads back to the top. Changing the loop setting takes effect at the next play. The request goes through `sendFirst`, if given, which `App` uses to [wait for a sleeping server](server-wake.md).
4. Sets up the transport: tempo and position 0. The drums' swing is [written into their times](frontend-schedule.md#drums).
5. Schedules three kinds of `Tone.Part`, using the [scheduling helpers](frontend-schedule.md):
   - the count-in hi-hat clicks, in bar 0;
   - the drums, from bar 1: the groove, with a [flourish](#drum-flourishes) in each chorus's last bar;
   - the bass notes, from bar 1.
6. Ends, depending on the mode:
   - **Fixed choruses:** a one-off transport event at the end time calls `stop()` and `onEnd()`.
   - **Loop forever:** the engine schedules the next drums and a prefetch (below).
7. Starts the transport 0.1 s from now, which gives the audio thread time to prepare, and sets `playing` to true.

### Drum flourishes

Each chorus's last bar is one of the [six fills](frontend-schedule.md#flourishes), picked at random but never the same one twice in a row. With fixed choruses, the final chorus ends with one of the three endings instead, whose crash and kick land on beat 4 with the bass's last root. Playback still ends at the end of that bar, but the crash rings on, because `stop()` doesn't cut off hits already played. Loop forever never plays an ending. Tunes shorter than 4 bars get no chorus fills.

In loop mode, the drums of the next chorus (or batch of choruses, below) are scheduled halfway through the current one by a repeating transport event (`loopDrums`), and the previous chorus's are disposed. This is separate from fetching the notes, so the drums carry on if the server is slow.

### Loop mode

Halfway through each chorus (`prefetchTime`), the engine:

1. disposes the previous chorus's bass part, so memory doesn't grow;
2. fetches one new chorus;
3. schedules it as the next chorus;
4. schedules the same step for that chorus.

Each chorus therefore gets a fresh line, fetched well before it's needed. A custom tune can be as short as one bar, which would leave no time to fetch the next one, so a tune shorter than 8 bars is fetched several choruses at a time (`loopBatch`), and the steps above then work on that batch. If a fetch fails, `onError(err)` is called; `App` then stops playback and shows the error.

### Chart position

For the [chord chart](frontend-chord-chart.md#beat-highlight) highlight, each bass note's part callback also schedules `onPosition({ bar, beat })` with `Tone.getDraw()`. Tone.js runs part callbacks a little ahead of time; Draw runs the call on the animation frame nearest the moment the beat is actually heard, so the highlight stays in time with the audio. `bar` and `beat` are positions within the form, so every chorus highlights the same bars again. There's no position during the count-in.

### Stopping and stale requests

`stop()` stops the transport, cancels all scheduled events and pending Draw calls, disposes every part, calls `onPosition(null)` and sets `playing` to false.

Every `play()` and `stop()` increments a **token**. Asynchronous work captures the token when it starts and does nothing if the token has changed by the time it finishes. This covers a Draw call that fires after Stop, a bassline arriving after the user pressed Stop, a prefetch from an earlier play, and the end-of-song event. Pressing Stop while the first bassline is loading therefore never starts playback.
