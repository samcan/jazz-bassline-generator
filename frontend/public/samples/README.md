# Instrument samples

The app plays these with Tone.js. Every sample is here twice, as MP3 and as Ogg Vorbis (`.ogg`). The app loads the MP3s, or the Ogg Vorbis files if the browser decodes MP3 late or can't decode it; see [`docs/instrument-samples.md`](../../../docs/instrument-samples.md#file-formats). Sources and licenses (both CC0 1.0) are listed in [`THIRD_PARTY_LICENSES.md`](../../../THIRD_PARTY_LICENSES.md).

## `bass/`: Meatbass, pizzicato (velocity layer 3)

- 10 notes, one for every third semitone. The app shifts the notes in between by a semitone.
- Four takes of each note, in `rr1/` to `rr4/`, with the same file names. The app plays them in turn.
- Mono, 44.1 kHz.
- **Named by written pitch.** The bass sounds an octave lower than written, so `Eb2.mp3` sounds as Eb1 (about 39 Hz). `frontend/src/audio/samples.ts` maps each file down an octave.
- Trimmed to start at most 2 ms before the attack, and cut to 2.5 s with a 0.2 s fade-out.
- Evened out, so that every file is equally loud.

## `drums/`: Virtuosity Drums v0.925

- Stereo, 48 kHz. Each file is a blend of the library's five mics: overhead, mid, room, kick and snare.
- `rr1/` to `rr4/` are four recordings (takes) of every hit, with the same file names. The app picks one at random for each hit, never the same one twice in a row.
- `ride` plays the ride on each beat, and `ride-skip` (softer) plays the swung skip note.
- `hihat` is the pedal (foot) hi-hat on 2 and 4, also used for the count-in. The app also decodes `rr1/hihat.mp3` at startup to check this browser's MP3 timing.
- `kick` is the soft, feathered kick.
- `snare`, `high-tom`, `low-tom`, `crash` and `kick-accent` (a harder kick) are for the drum flourishes. The crash is cut to 8 s with a 3 s fade-out.
- Trimmed to start 2 ms before the attack, and evened out so that the four takes of a hit are equally loud.
- Which files were chosen, and the mic levels, ride fade and reverb settings, are in [`docs/instrument-samples.md`](../../../docs/instrument-samples.md).

## Regenerating

The files are produced from the original libraries, which aren't committed, by:

```bash
python scripts/prepare_samples.py --assets <folder with bass-meatbass/ and drums/>
```

It replaces every audio file here. Running it again on the same sources gives byte-identical files.
