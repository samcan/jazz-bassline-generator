# Instrument samples

The app plays these with Tone.js. Every sample is here twice, as MP3 and as Ogg Vorbis (`.ogg`). The app loads the MP3s, or the Ogg Vorbis files if the browser decodes MP3 late or can't decode it; see [`docs/instrument-samples.md`](../../../docs/instrument-samples.md#file-formats). Sources and licenses (both CC0 1.0) are listed in [`THIRD_PARTY_LICENSES.md`](../../../THIRD_PARTY_LICENSES.md).

## `bass/`: Black and Blue Basses, "darkblack" (`mf` dynamic)

- 28 notes, one for every semitone, so none are pitch-shifted.
- `release/` has a release noise (the finger lifting off the string) for each note, with the same file names. The app plays it as each note ends. Not trimmed.
- Mono, 44.1 kHz.
- **Named by written pitch.** The bass sounds an octave lower than written, so `E2.mp3` is the open E string, which sounds as E1 (about 41 Hz). `frontend/src/audio/samples.ts` maps each file down an octave.
- Trimmed to start 2 ms before the attack, and cut to 2.5 s with a 0.2 s fade-out.

## `drums/`: Virtuosity Drums v0.925

- Stereo, 48 kHz.
- `ride` plays the ride on each beat, and `ride-skip` (softer) plays the swung skip note.
- `hihat` is the pedal (foot) hi-hat on 2 and 4, also used for the count-in. The app also decodes `hihat.mp3` at startup to check this browser's MP3 timing.
- `kick` is the soft, feathered kick.
- Trimmed to start 2 ms before the attack.
- Which files were chosen, and the ride fade and reverb settings, are in [`docs/instrument-samples.md`](../../../docs/instrument-samples.md).

## Regenerating

The files are produced from the original libraries, which aren't committed, by:

```bash
python scripts/prepare_samples.py --assets <folder with bass/ and drums/>
```

It replaces every audio file here. Running it again on the same sources gives byte-identical files.
