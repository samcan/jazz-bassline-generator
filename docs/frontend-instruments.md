# Instruments (`frontend/src/audio/instruments.ts`, `samples.ts`, `format.ts`)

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
| `SampleFormat`, `SAMPLE_FORMATS` | `'mp3' \| 'ogg'`: every sample exists in both encodings |
| `bassSampleUrls(format)` | `Tone.Sampler` url map for the notes: sounding note → file, e.g. `E1` → `bass/E2.mp3` |
| `bassReleaseUrls(format)` | The same for the release noises, e.g. `E1` → `bass/release/E2.mp3` |
| `DRUM_SAMPLES`, `DRUM_NOTES` | Each drum's file without the extension, and the sampler note it's mapped to (ride `C4`, ride skip `D4`, hi-hat `E4`, kick `F4`) |
| `drumSampleUrls(format)` | `Tone.Sampler` url map for the whole kit |
| `FORMAT_PROBE`, `PROBE_ONSET_MS` | The file decoded to check MP3 timing (`drums/hihat`), and where its attack should be (2 ms) |

The bass has a sample for every semitone, so Tone.js never pitch-shifts a note.

## Sample format (`format.ts`)

`chooseFormat(decode?)` picks the format to load. An MP3 encoder adds about 25 ms of padding to the start of each file, which the browser should skip; one that didn't would play every note late. So `chooseFormat` decodes `drums/hihat.mp3` with the browser's decoder (`browserDecoder`, the one Tone.js uses) and measures its attack with `onsetMs()`, the first sample above 5% of the peak. It resolves to:

- `{ format: 'mp3' }` if the attack is at most `MAX_ADDED_DELAY_MS` (3 ms) later than `PROBE_ONSET_MS`;
- `{ format: 'ogg', reason }` if it's later, or if the MP3 can't be decoded at all. `reason` says which, e.g. "this browser decodes MP3 25 ms late".

The decoder can be replaced, which is how the tests check it without audio. Why the files are encoded this way is in [Instrument samples](instrument-samples.md#file-formats).

## Voices (`instruments.ts`)

Each instrument is an object the engine calls without knowing what's behind it:

```ts
interface BassVoice { kind: 'samples' | 'synth'; play(note, duration, time, velocity); dispose() }
interface DrumKit   { kind: 'samples' | 'synth'; hit(drum, time, velocity, skip?); dispose() }
```

### Loading samples

`loadSampler(urls, { release?, timeoutMs? })` creates a `Tone.Sampler` and resolves once all its files have loaded. It rejects, and disposes the sampler, if a file fails to load or decode, or if loading takes longer than `LOAD_TIMEOUT_MS` (15 s).

### Sampled bass

`loadSampledBass(output, format)` loads two samplers at once:

- **Notes:** each note is played with `triggerAttackRelease` for its duration, then fades over `BASS_RELEASE` (0.08 s) so notes end cleanly.
- **Release noises:** the sound of the finger lifting off the string. When a note ends, its release noise starts, at gain `RELEASE_NOISE_GAIN` (0.3) whatever the note's velocity. The note's end time comes from `Tone.Time(duration).toSeconds()`.

If either sampler fails, the other is disposed and the promise rejects, so the engine falls back to the synth bass.

### Sampled drums

`loadSampledDrums(output, format)` loads the whole kit into one sampler, each drum on its own note.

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
