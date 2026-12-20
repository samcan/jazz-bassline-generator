# Instruments (`frontend/src/audio/instruments.ts`, `samples.ts`, `format.ts`)

The bass and drum voices the [audio engine](frontend-audio-engine.md) plays: recorded samples through `Tone.Sampler`, with synthesized fallbacks. Which recordings are used, and why, is in [Instrument samples](instrument-samples.md).

## Sample manifest (`samples.ts`)

Pure data and helpers, with no Tone.js, describing the files in `frontend/public/samples/` (served at `/samples/`).

| Export | What it is |
|---|---|
| `SAMPLE_BASE_URL` | `/samples/`, the `baseUrl` of every sampler |
| `noteName(midi)` | MIDI number to a note name with flats, e.g. 34 → `Bb1` |
| `BASS_LOW_MIDI`, `BASS_HIGH_MIDI` | 28 and 55: E1 to G3, the range the bassline generator uses |
| `BASS_SAMPLE_NOTES` | The sounding notes that were recorded: 10, every third semitone from Eb1 to Gb3 |
| `BASS_TAKES` | `[1, 2, 3, 4]`: the recordings of each note |
| `BASS_FILE_OCTAVE_OFFSET` | 1: the files are named by written pitch, an octave above how the bass sounds |
| `SampleFormat`, `SAMPLE_FORMATS` | `'mp3' \| 'ogg'`: every sample exists in both encodings |
| `bassSampleUrls(format, take)` | `Tone.Sampler` url map for one take: sounding note → file, e.g. `Eb1` → `bass/rr1/Eb2.mp3` |
| `DRUM_TAKES` | `[1, 2, 3, 4]`: the recordings of each hit |
| `DRUM_SAMPLES`, `DRUM_NOTES` | Each drum's file within its take's folder, without the extension, and the sampler note it's mapped to (ride `C4`, ride skip `D4`, hi-hat `E4`, kick `F4`, accented kick `G4`, snare `A4`, high tom `B4`, low tom `C5`, crash `D5`) |
| `drumSampleUrls(format, take)` | `Tone.Sampler` url map for one take of the kit, e.g. `C4` → `drums/rr1/ride.mp3` |
| `FORMAT_PROBE`, `PROBE_ONSET_MS` | The file decoded to check MP3 timing (`drums/rr1/hihat`), and where its attack should be (2 ms) |

Every note in the range is at most a semitone from a recorded one, and Tone.js shifts the nearest recording to play it.

## Sample format (`format.ts`)

`chooseFormat(decode?)` picks the format to load. An MP3 encoder adds about 25 ms of padding to the start of each file, which the browser should skip; one that didn't would play every note late. So `chooseFormat` decodes `drums/rr1/hihat.mp3` with the browser's decoder (`browserDecoder`, the one Tone.js uses) and measures its attack with `onsetMs()`, the first sample above 5% of the peak. It resolves to:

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

`loadSampledBass(output, format)` loads four samplers at once, one for each take of the notes. Each call to `play` uses the next one in turn, so a repeated note doesn't sound identical. A note is played with `triggerAttackRelease` for its duration, then fades over `BASS_RELEASE` (0.08 s) so notes end cleanly.

If any of the samplers fails, the others are disposed and the promise rejects, so the engine falls back to the synth bass.

### Sampled drums

`loadSampledDrums(output, format)` loads four samplers at once, one for each take of the kit, with each drum on its own note. If any of them fails, the others are disposed and the promise rejects, so the engine falls back to the synth drums.

- **Takes:** `takePicker()` picks one at random for each hit, never the same one twice in a row. Each drum, and the ride's skip note, has its own picker. The random source can be replaced, which is how the tests check it.

- **Ride:** a real ride is one cymbal, so each new stroke first releases any ride sample still ringing, in every take's sampler. It fades over `RIDE_CHOKE_RELEASE` (1.0 s) instead of stacking up into a wash. Skip notes (`skip: true`) use the softer `ride-skip` sample.
- **All the other drums** are one-shots at their velocity. The crash rings on for up to 8 s, even after playback stops.

### Synth fallbacks

`createSynthBass` and `createSynthDrums` build the original synthesizers, used when an instrument's samples don't load:

| Part | Tone.js node | Settings |
|---|---|---|
| Bass | `MonoSynth` | Triangle wave through a low-pass filter whose envelope sweeps up from 180 Hz, for a round, plucked tone |
| Ride | `MetalSynth` | 330 Hz, short decay, at −22 dB |
| Hi-hat | `NoiseSynth` | White noise through a high-pass filter, very short decay, at −18 dB |
| Kick | `MembraneSynth` | Pitched at C1 with a fast pitch drop, at −23 dB, to balance the kick's velocity, which is set for the soft samples |
| Accented kick | `MembraneSynth` | Like the kick, with a longer decay, at −14 dB |
| High and low tom | `MembraneSynth` | One synth at A2 and D2, with a smaller pitch drop, at −16 dB |
| Snare | `NoiseSynth` | White noise through a band-pass filter, short decay, at −14 dB |
| Crash | `NoiseSynth` | White noise through a high-pass filter, 2.5 s decay, at −20 dB |

### Room reverb

`ROOM_REVERB` is `{ decay: 2.4, preDelay: 0.02, wet: 0.3 }`. The engine gives the bass and the drums a `Tone.Reverb` each with these settings. How the numbers were matched to the approved preview is in [Instrument samples](instrument-samples.md#reverb-settings).
