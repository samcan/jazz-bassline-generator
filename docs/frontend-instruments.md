# Instruments (`frontend/src/audio/instruments.ts`, `samples.ts`)

The bass and drum voices the [audio engine](frontend-audio-engine.md) plays: recorded samples through `Tone.Sampler`, with synthesized fallbacks. Which recordings are used, and why, is in [Instrument samples](instrument-samples.md).

## Sample manifest (`samples.ts`)

Pure data and helpers, with no Tone.js, describing the files in `frontend/public/samples/` (served at `/samples/`).

| Export | What it is |
|---|---|
| `SAMPLE_BASE_URL` | `/samples/`, the `baseUrl` of every sampler |
| `noteName(midi)` | MIDI number to a note name with flats, e.g. 34 → `Bb1` |
| `BASS_LOW_MIDI`, `BASS_HIGH_MIDI` | 28 and 55: E1 to G3, the range the bassline generator uses |
| `BASS_SAMPLE_NOTES` | Every sounding note in that range, 28 notes |
| `BASS_FILE_OCTAVE_OFFSET` | 1: the files are named by written pitch, an octave above how the bass sounds |
| `bassSampleUrls()` | `Tone.Sampler` url map for the notes: sounding note → file, e.g. `E1` → `bass/E2.wav` |
| `bassReleaseUrls()` | The same for the release noises, e.g. `E1` → `bass/release/E2.wav` |
| `DRUM_SAMPLES`, `DRUM_NOTES` | Each drum's file, and the sampler note it's mapped to (ride `C4`, ride skip `D4`, hi-hat `E4`, kick `F4`) |
| `drumSampleUrls()` | `Tone.Sampler` url map for the whole kit |

The bass has a sample for every semitone, so Tone.js never pitch-shifts a note.

## Voices (`instruments.ts`)

Each instrument is an object the engine calls without knowing what's behind it:

```ts
interface BassVoice { kind: 'samples' | 'synth'; play(note, duration, time, velocity); dispose() }
interface DrumKit   { kind: 'samples' | 'synth'; hit(drum, time, velocity, skip?); dispose() }
```

### Loading samples

`loadSampler(urls, { release?, timeoutMs? })` creates a `Tone.Sampler` and resolves once all its files have loaded. It rejects, and disposes the sampler, if a file fails to load or decode, or if loading takes longer than `LOAD_TIMEOUT_MS` (15 s).

### Sampled bass

`loadSampledBass(output)` loads two samplers at once:

- **Notes:** each note is played with `triggerAttackRelease` for its duration, then fades over `BASS_RELEASE` (0.08 s) so notes end cleanly.
- **Release noises:** the sound of the finger lifting off the string. When a note ends, its release noise starts, at gain `RELEASE_NOISE_GAIN` (0.3) whatever the note's velocity. The note's end time comes from `Tone.Time(duration).toSeconds()`.

If either sampler fails, the other is disposed and the promise rejects, so the engine falls back to the synth bass.

### Sampled drums

`loadSampledDrums(output)` loads the whole kit into one sampler, each drum on its own note.

- **Ride:** a real ride is one cymbal, so each new stroke first releases any ride sample still ringing. It fades over `RIDE_CHOKE_RELEASE` (1.0 s) instead of stacking up into a wash. Skip notes (`skip: true`) use the softer `ride-skip` sample.
- **Hi-hat and kick** are one-shots at their velocity.

### Synth fallbacks

`createSynthBass` and `createSynthDrums` build the original synthesizers, used when an instrument's samples don't load:

| Part | Tone.js node | Settings |
|---|---|---|
| Bass | `MonoSynth` | Triangle wave through a low-pass filter whose envelope sweeps up from 180 Hz, for a round, plucked tone |
| Ride | `MetalSynth` | 330 Hz, short decay, at −22 dB |
| Hi-hat | `NoiseSynth` | White noise through a high-pass filter, very short decay, at −18 dB |
| Kick | `MembraneSynth` | Pitched at C1 with a fast pitch drop, at −14 dB |

### Room reverb

`ROOM_REVERB` is `{ decay: 2.4, preDelay: 0.02, wet: 0.3 }`. The engine gives the bass and the drums a `Tone.Reverb` each with these settings. How the numbers were matched to the approved preview is in [Instrument samples](instrument-samples.md#reverb-settings).
