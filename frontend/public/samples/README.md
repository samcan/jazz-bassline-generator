# Instrument samples

Recorded bass and drum samples for the app. Sources and licenses (both CC0 1.0) are listed in [`THIRD_PARTY_LICENSES.md`](../../../THIRD_PARTY_LICENSES.md).

## `bass/`: Black and Blue Basses, "darkblack" (`mf` dynamic)

- 28 notes, one for every semitone, so none are pitch-shifted.
- `release/` has a release noise (the finger lifting off the string) for each note, with the same file names. The app plays it as each note ends. Copied unchanged.
- Mono WAV, 24-bit, 44.1 kHz.
- **Named by written pitch.** The bass sounds an octave lower than written, so `E2.wav` is the open E string, which sounds as E1 (about 41 Hz). `frontend/src/audio/samples.ts` maps each file down an octave.
- Trimmed to start 2 ms before the attack, and cut to 2.5 s with a 0.2 s fade-out.

## `drums/`: Virtuosity Drums v0.925

- Stereo FLAC, 24-bit, 48 kHz.
- `ride.flac` plays the ride on each beat, and `ride-skip.flac` (softer) plays the swung skip note.
- `hihat.flac` is the pedal (foot) hi-hat on 2 and 4, also used for the count-in.
- `kick.flac` is the soft, feathered kick.
- Trimmed to start 2 ms before the attack.
- Which files were chosen, and the ride fade and reverb settings, are in [`docs/instrument-samples.md`](../../../docs/instrument-samples.md).

## Regenerating

The files are produced from the original libraries, which aren't committed, by:

```bash
python scripts/prepare_samples.py --assets <folder with bass/ and drums/>
```
