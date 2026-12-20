# Third-party licenses

This project includes audio samples from two third-party sample libraries. It also includes icons from Google, credited [at the end](#material-symbols). Both sample libraries are released under the [Creative Commons CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) public-domain dedication. The full license text is included next to the samples.

The app's third-party notices are built from this file: each library section below needs its `**Authors:**` and `**License:**` lines, with the License line naming the samples folder's `LICENSE` file. See [`docs/third-party-notices.md`](docs/third-party-notices.md#sample-libraries).

## Virtuosity Drums v0.925

- **Authors:** Versilian Studios LLC and Karoryfer Lecolds
- **License:** CC0 1.0 Universal (`frontend/public/samples/drums/LICENSE`)
- **Files used:** four recordings of each hit (round-robin takes 1 to 4, or four neighboring velocity layers for the snare and toms), from five microphone positions: overhead (`oh`), mid (`mid`), room (`room`), kick (`kickmic`) and snare (`snaremic`). The five recordings of each hit were mixed into one file, which was trimmed to start 2 ms before the attack, adjusted in volume, and encoded as MP3 and as Ogg Vorbis. The crash was also cut to 8 s with a 3 s fade-out.

In this table, `<take>` is 1 to 4 and `<mic>` is each of the five microphone positions.

| File in this project | Original files |
|---|---|
| `frontend/public/samples/drums/rr<take>/ride.mp3`, `.ogg` | `<mic>/ride/<mic>_ride_ride_vl2_rr<take>.flac` |
| `frontend/public/samples/drums/rr<take>/ride-skip.mp3`, `.ogg` | `<mic>/ride/<mic>_ride_ride_vl1_rr<take>.flac` |
| `frontend/public/samples/drums/rr<take>/hihat.mp3`, `.ogg` | `<mic>/hh/<mic>_hh_pedal_vl2_rr<take>.flac` |
| `frontend/public/samples/drums/rr<take>/kick.mp3`, `.ogg` | `<mic>/kick/<mic>_kick_snoff_vl1_rr<take>.flac` |
| `frontend/public/samples/drums/rr<take>/kick-accent.mp3`, `.ogg` | `<mic>/kick/<mic>_kick_snoff_vl3_rr<take>.flac` |
| `frontend/public/samples/drums/rr<take>/snare.mp3`, `.ogg` | `<mic>/snare/<mic>_snare_center_vl17.flac` to `vl20` |
| `frontend/public/samples/drums/rr<take>/high-tom.mp3`, `.ogg` | `<mic>/htom/<mic>_htom_center_vl5.flac` to `vl8` |
| `frontend/public/samples/drums/rr<take>/low-tom.mp3`, `.ogg` | `<mic>/ltom/<mic>_ltom_center_vl6.flac` to `vl9` |
| `frontend/public/samples/drums/rr<take>/crash.mp3`, `.ogg` | `<mic>/crash/<mic>_crash_crash_vl2_rr<take>.flac` |

## Meatbass

- **Author:** Karoryfer Lecolds
- **License:** CC0 1.0 Universal (`frontend/public/samples/bass/LICENSE`)
- **Source:** [github.com/sfzinstruments/karoryfer.meatbass](https://github.com/sfzinstruments/karoryfer.meatbass), copyright 2016 Karoryfer Lecolds
- **Files used:** pizzicato, velocity layer 3 of 4, all four round-robin takes, ten notes. Each file was renamed, trimmed to start at most 2 ms before the attack (removing 0–3 ms), cut to 2.5 s with a 0.2 s fade-out at the end, changed in volume (by −5.6 to +3.9 dB) so that all the notes are equally loud, and encoded as MP3 and as Ogg Vorbis. Nothing else was changed.

| File in this project | Original file |
|---|---|
| `frontend/public/samples/bass/rr1/Eb2.mp3`, `.ogg` | `pizz/eb1_vl3_rr1.wav` |
| `frontend/public/samples/bass/rr1/Gb2.mp3`, `.ogg` | `pizz/gb1_vl3_rr1.wav` |
| `frontend/public/samples/bass/rr1/A2.mp3`, `.ogg` | `pizz/a1_vl3_rr1.wav` |
| `frontend/public/samples/bass/rr1/C3.mp3`, `.ogg` | `pizz/c2_vl3_rr1.wav` |
| `frontend/public/samples/bass/rr1/Eb3.mp3`, `.ogg` | `pizz/eb2_vl3_rr1.wav` |
| `frontend/public/samples/bass/rr1/Gb3.mp3`, `.ogg` | `pizz/gb2_vl3_rr1.wav` |
| `frontend/public/samples/bass/rr1/A3.mp3`, `.ogg` | `pizz/a2_vl3_rr1.wav` |
| `frontend/public/samples/bass/rr1/C4.mp3`, `.ogg` | `pizz/c3_vl3_rr1.wav` |
| `frontend/public/samples/bass/rr1/Eb4.mp3`, `.ogg` | `pizz/eb3_vl3_rr1.wav` |
| `frontend/public/samples/bass/rr1/Gb4.mp3`, `.ogg` | `pizz/gb3_vl3_rr1.wav` |
| `frontend/public/samples/bass/rr2/Eb2.mp3`, `.ogg` | `pizz/eb1_vl3_rr2.wav` |
| `frontend/public/samples/bass/rr2/Gb2.mp3`, `.ogg` | `pizz/gb1_vl3_rr2.wav` |
| `frontend/public/samples/bass/rr2/A2.mp3`, `.ogg` | `pizz/a1_vl3_rr2.wav` |
| `frontend/public/samples/bass/rr2/C3.mp3`, `.ogg` | `pizz/c2_vl3_rr2.wav` |
| `frontend/public/samples/bass/rr2/Eb3.mp3`, `.ogg` | `pizz/eb2_vl3_rr2.wav` |
| `frontend/public/samples/bass/rr2/Gb3.mp3`, `.ogg` | `pizz/gb2_vl3_rr2.wav` |
| `frontend/public/samples/bass/rr2/A3.mp3`, `.ogg` | `pizz/a2_vl3_rr2.wav` |
| `frontend/public/samples/bass/rr2/C4.mp3`, `.ogg` | `pizz/c3_vl3_rr2.wav` |
| `frontend/public/samples/bass/rr2/Eb4.mp3`, `.ogg` | `pizz/eb3_vl3_rr2.wav` |
| `frontend/public/samples/bass/rr2/Gb4.mp3`, `.ogg` | `pizz/gb3_vl3_rr2.wav` |
| `frontend/public/samples/bass/rr3/Eb2.mp3`, `.ogg` | `pizz/eb1_vl3_rr3.wav` |
| `frontend/public/samples/bass/rr3/Gb2.mp3`, `.ogg` | `pizz/gb1_vl3_rr3.wav` |
| `frontend/public/samples/bass/rr3/A2.mp3`, `.ogg` | `pizz/a1_vl3_rr3.wav` |
| `frontend/public/samples/bass/rr3/C3.mp3`, `.ogg` | `pizz/c2_vl3_rr3.wav` |
| `frontend/public/samples/bass/rr3/Eb3.mp3`, `.ogg` | `pizz/eb2_vl3_rr3.wav` |
| `frontend/public/samples/bass/rr3/Gb3.mp3`, `.ogg` | `pizz/gb2_vl3_rr3.wav` |
| `frontend/public/samples/bass/rr3/A3.mp3`, `.ogg` | `pizz/a2_vl3_rr3.wav` |
| `frontend/public/samples/bass/rr3/C4.mp3`, `.ogg` | `pizz/c3_vl3_rr3.wav` |
| `frontend/public/samples/bass/rr3/Eb4.mp3`, `.ogg` | `pizz/eb3_vl3_rr3.wav` |
| `frontend/public/samples/bass/rr3/Gb4.mp3`, `.ogg` | `pizz/gb3_vl3_rr3.wav` |
| `frontend/public/samples/bass/rr4/Eb2.mp3`, `.ogg` | `pizz/eb1_vl3_rr4.wav` |
| `frontend/public/samples/bass/rr4/Gb2.mp3`, `.ogg` | `pizz/gb1_vl3_rr4.wav` |
| `frontend/public/samples/bass/rr4/A2.mp3`, `.ogg` | `pizz/a1_vl3_rr4.wav` |
| `frontend/public/samples/bass/rr4/C3.mp3`, `.ogg` | `pizz/c2_vl3_rr4.wav` |
| `frontend/public/samples/bass/rr4/Eb3.mp3`, `.ogg` | `pizz/eb2_vl3_rr4.wav` |
| `frontend/public/samples/bass/rr4/Gb3.mp3`, `.ogg` | `pizz/gb2_vl3_rr4.wav` |
| `frontend/public/samples/bass/rr4/A3.mp3`, `.ogg` | `pizz/a2_vl3_rr4.wav` |
| `frontend/public/samples/bass/rr4/C4.mp3`, `.ogg` | `pizz/c3_vl3_rr4.wav` |
| `frontend/public/samples/bass/rr4/Eb4.mp3`, `.ogg` | `pizz/eb3_vl3_rr4.wav` |
| `frontend/public/samples/bass/rr4/Gb4.mp3`, `.ogg` | `pizz/gb3_vl3_rr4.wav` |

The files in this project are produced by `scripts/prepare_samples.py`. MP3 and Ogg Vorbis are lossy formats, so the files are close to the originals but not identical to them.

## Material Symbols

- **Author:** Google
- **License:** Apache License 2.0 ([text](https://www.apache.org/licenses/LICENSE-2.0)). The full text is in the package's `LICENSE` file and in the app's third-party notices.
- **Source:** [fonts.google.com/icons](https://fonts.google.com/icons), through the npm package [`@material-symbols/svg-400`](https://github.com/marella/material-symbols)
- **Files used:** the outlined icons listed in `frontend/src/components/icons.ts`. The files aren't changed. The app sets their size and color with CSS.
