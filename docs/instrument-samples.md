# Instrument samples and sound settings

Which recorded samples the app plays, and the settings that shape their sound. Licenses and credits are in [`THIRD_PARTY_LICENSES.md`](../THIRD_PARTY_LICENSES.md). The format of the committed files is described in [`frontend/public/samples/README.md`](../frontend/public/samples/README.md).

The committed samples are made from the original libraries in `assets/` (not committed) by `scripts/prepare_samples.py`.

## Bass

Chosen setup: preview "d8" (see [How the bass was chosen](#how-the-bass-was-chosen-december-2026)).

Black and Blue Basses (Karoryfer Samples): the "darkblack" bass, regular articulation, `mf` dynamic, round-robin 1. There is one file for every semitone of the walking range, so Tone.js never pitch-shifts a note. Each note also has a recorded release noise, the sound of the finger lifting off the string, which plays as the note ends.

| What | Value |
|---|---|
| Notes | 28, written `E2` to `G4`. The bass sounds an octave lower, so that's E1 (the open E string) to G3, MIDI 28–55, the range the bassline generator uses. |
| Source files | `assets/bass/Samples/darkblack/reg/darkblack_<note>_mf_rr1.wav`, with `<note>` in lower case and spelled with flats, e.g. `darkblack_bb2_mf_rr1.wav` |
| Files in the app | `frontend/public/samples/bass/<Note>.mp3` and `.ogg`, e.g. `Bb2.mp3`, named by written pitch (see [File formats](#file-formats)) |
| Trimming | each file starts 2 ms before the attack (the originals have 17–26 ms of silence first) |
| Length | cut to 2.5 s, fading out over the last 0.2 s (`BASS_MAX_SECONDS`, `BASS_FADE_SECONDS` in `scripts/prepare_samples.py`). The originals are 5 s, but the app's longest note is one beat at 60 BPM, 1 s. |
| Release noises | `assets/bass/Samples/darkblack/rel/darkblack_<note>_rel_rr1.wav` → `frontend/public/samples/bass/release/<Note>.mp3` and `.ogg`, same 28 notes, not trimmed (0.8–1.5 s each) |
| Total size | 0.7 MB as MP3 (notes and release noises), and 1.1 MB as Ogg Vorbis |

| Setting | Value | Where |
|---|---|---|
| Release at the end of each note | 0.08 s | `BASS_RELEASE`, `frontend/src/audio/instruments.ts` |
| Release noise | played at gain 0.3 (whatever the note's velocity) at the moment each note ends, i.e. when its release starts | `RELEASE_NOISE_GAIN`, same file |
| Room reverb on the bass channel | `Tone.Reverb({ decay: 2.4, preDelay: 0.02, wet: 0.3 })`, the same as the drums | `ROOM_REVERB`, same file |

The signal chain is: bass note sampler and release-noise sampler (or the synth fallback) → reverb → bass volume and mute → speakers. If either set of bass files fails to load, the bass falls back to the synth.

## Drums: chosen setup ("r2-3e")

Virtuosity Drums v0.925, "mid" microphone position. Source files are in `assets/drums/Samples/<folder>/`.

| Role | File in the app | Source file | Plays |
|---|---|---|---|
| Ride | `drums/ride.mp3`, `.ogg` | `ride/mid_ride_ride_vl2_rr1.flac` | every beat |
| Ride skip note | `drums/ride-skip.mp3`, `.ogg` | `ride/mid_ride_ride_vl1_rr1.flac` | the swung "da" after beats 2 and 4 |
| Hi-hat | `drums/hihat.mp3`, `.ogg` | `hh/mid_hh_pedal_vl2_rr1.flac` | foot "chick" on 2 and 4, and every beat of the count-in |
| Kick | `drums/kick.mp3`, `.ogg` | `kick/mid_kick_snoff_vl1_rr1.flac` | feathered on every beat (snare wires off) |

`vl` is the velocity layer (1 is the softest) and `rr` is the round-robin take. The app uses one take of each. Each file is trimmed to start 2 ms before the attack. The hi-hat had 46 ms of near-silence before the hit; the others had 5–7 ms.

| Setting | Value | Where |
|---|---|---|
| Ride fade when the next ride stroke starts | 1.0 s | `RIDE_CHOKE_RELEASE`, `frontend/src/audio/instruments.ts` |
| Room reverb on the drum channel | `Tone.Reverb({ decay: 2.4, preDelay: 0.02, wet: 0.3 })` | `ROOM_REVERB`, same file |
| Hit velocities (sampler gain) | ride 0.65 on 1 and 3, 0.75 on 2 and 4; skip 0.5; hi-hat 0.7; kick 0.25 | `drumPattern`, `frontend/src/audio/schedule.ts` |
| Swing | 0.6 on eighth notes | `SWING`, `frontend/src/audio/engine.ts` |

The signal chain is: drum sampler (or synth fallback) → reverb → drum volume and mute → speakers.

### Reverb settings

The bass and the drums each have their own `Tone.Reverb`, both made from `ROOM_REVERB`, so they sound like they're in one room. Each reverb sits before its channel's volume, so muting an instrument also mutes its reverb.

The reverb in the approved preview was a burst of noise fading by 60 dB over 1.6 s (a 0.232 s time constant), starting after 20 ms, and mixed 14 dB below the dry drums.

`Tone.Reverb` works differently, so its settings are not the same numbers:

- **Decay 2.4 s.** Tone's `decay` is the full length of the fade, and its curve has a time constant of ln(decay + 1) / ln(200). 2.4 s gives the same 0.232 s time constant as the preview.
- **Pre-delay 0.02 s,** as in the preview.
- **Wet 0.3.** The browser scales a reverb's level on its own (the Web Audio `ConvolverNode` normalizes it), and Tone blends dry and wet with an equal-power crossfade. Simulating both, a wet value of 0.3 puts the reverb 14 dB below the dry signal, as in the preview. It is 0.28 when the audio runs at 44.1 kHz instead of 48 kHz, which is close enough to keep 0.3. The dry signal is about 1 dB quieter than without reverb.

These numbers come from a simulation, not from the browser itself, so check them by ear in the app.

## File formats

Every sample is committed twice, as MP3 and as Ogg Vorbis. `scripts/prepare_samples.py` makes both from the trimmed audio, keeping each source's channels and sample rate (bass mono 44.1 kHz, drums stereo 48 kHz).

| Format | soundfile settings | All samples | Used when |
|---|---|---|---|
| MP3 | `format="MP3"`, `subtype="MPEG_LAYER_III"`, `bitrate_mode="VARIABLE"`, `compression_level=0.2` | 1.1 MB | normally |
| Ogg Vorbis | `format="OGG"`, `subtype="VORBIS"`, `compression_level=0.3` | 1.7 MB | the browser decodes MP3 late, or can't decode it |

The settings are `ENCODINGS` in `scripts/prepare_samples.py`. With the license files, the samples folder is 2.8 MB. The WAV and FLAC files used before took about 16 MB.

### Why there's a fallback

An MP3 encoder adds about 25 ms of padding to the start of every file. Our MP3s carry a LAME header that tells the decoder how much padding to skip, but a browser that ignored it would play every note about 25 ms late, undoing the trimming. Ogg Vorbis doesn't have this problem, but older Safari versions can't decode it, so it is the fallback rather than the default.

When the page loads, `frontend/src/audio/format.ts` decodes `drums/hihat.mp3` with the browser's decoder (the same one Tone.js uses) and measures where its attack is (the first sample above 5% of the peak). The file is trimmed so the attack is 2 ms in. If the decoded attack is more than 3 ms later than that, or the MP3 can't be decoded, the app loads the `.ogg` files instead. The status line says which format is in use ("Sampled bass & drums (MP3)" or "(Ogg Vorbis)"), and the reason for using Ogg Vorbis is logged to the browser console. If the chosen files then fail to load, the instruments fall back to the synth as before.

### Repeatable files

libsndfile gives every Ogg file a random stream serial number, so each run of the script would produce different `.ogg` bytes and a large, pointless git diff. The script sets a fixed serial number (`OGG_SERIAL`) on every page and recomputes the page checksums, so running it again on the same sources gives byte-identical files. The MP3s are identical between runs anyway.

### Timing after encoding

Decoded with libsndfile, every MP3 has its attack at 2.0 ms, as intended. The Ogg Vorbis files are at 1.95–2.11 ms, except `bass/Eb4.ogg` at 3.3 ms; lossy encoding smears the very start of a sound slightly. The committed-file tests (`backend/tests/test_sample_files.py`) allow up to 4 ms, i.e. at most 2 ms later than intended, far below what anyone can hear.

### How the format was chosen (December 2026)

The owner asked for MP3. We encoded every sample at several settings, decoded it again, and rendered the groove (r2-3e drums, d8 bass, room reverb) from the results:

| Preview | Format | All samples | Difference from the original |
|---|---|---|---|
| c-lossless | WAV and FLAC (before) | 16.3 MB | — |
| c-mp3-cbr320 | MP3, 320 kbps constant | 5.1 MB | −47 dB |
| **c-mp3-vbr-high** (chosen) | MP3, variable, `compression_level` 0.2 | 1.1 MB | −43 dB |
| **c-vorbis-q** (fallback) | Ogg Vorbis, `compression_level` 0.3 | 1.7 MB | −34 dB |
| c-mp3-cbr128 | MP3, 128 kbps constant | 1.5 MB | −26 dB |

The last column is the level of the difference from the original, relative to the music (lower is closer). It is only a rough guide; the choice was made by ear. Variable-bitrate MP3 comes out smallest because the bass is mono and mostly low frequencies.

A test page decoded bass and drum samples in each format with the browser's `decodeAudioData` and measured the added delay. The owner ran it in Microsoft Edge and Firefox, and MP3 was on time in both.

## Drums: alternative setup ("r2-3c")

The owner also liked this one. It is kept here in case we switch.

- **Same four files** as the chosen setup.
- **No ride fade:** each ride stroke rings out fully instead of being cut off by the next one. In code, that means not calling `sampler.triggerRelease(rideNotes, time)` in `loadSampledDrums`.
- **No reverb.**

## Reverb on the bass

Added as the owner asked, with the same settings as the drums. Reverb can make low notes sound muddy. To check, we made two previews of the full groove: one with reverb on the drums only, and one with it on both instruments. If the bass sounds muddy in the app, give the bass its own, lower `wet` value instead of `ROOM_REVERB`'s.

## How the drums were chosen (December 2026)

The owner wanted to change the ride, hi-hat and kick. The setup before was: ride `vl3` with a `vl2` skip note, closed hi-hat `mid_hh_closed_vl2_rr2`, kick `mid_kick_snoff_vl2_rr2`, a 0.4 s ride fade and no reverb.

We made preview WAVs with a Python script that copies the engine's settings: 120 BPM, swing 0.6, the same hit velocities and ride fade, and a 12-bar walk on the bass samples. The owner compared:

| Preview | Ride / skip | Hi-hat | Kick | Ride fade | Reverb |
|---|---|---|---|---|---|
| 1 current | ride vl3 / vl2 | closed vl2 | vl2 | 0.4 s | no |
| 2 flatride | flat ride vl3 / vl2 | pedal vl2 | vl1 | 0.4 s | no |
| 3 softer-ride | ride vl2 / vl1 | pedal vl2 | vl1 | 0.4 s | no |
| 4 same-ride-new-hat-kick | ride vl3 / vl2 | pedal vl2 | vl1 | 0.4 s | no |
| 5 flatride-no-kick | flat ride vl3 / vl2 | pedal vl2 | none | 0.4 s | no |
| r2-3a | ride vl2 / vl1 | pedal vl2 | vl1 | 0.4 s | no |
| r2-3b | ride vl2 / vl1 | pedal vl2 | vl1 | 1.0 s | no |
| **r2-3c** (alternative) | ride vl2 / vl1 | pedal vl2 | vl1 | none | no |
| r2-3d | ride vl2 / vl1 | pedal vl2 | vl1 | 0.4 s | yes |
| **r2-3e** (chosen) | ride vl2 / vl1 | pedal vl2 | vl1 | 1.0 s | yes |
| r2-4a | ride vl3 / vl2 | pedal vl2 | vl1 | 0.4 s | no |
| r2-4b | ride vl3 / vl2 | pedal vl2 | vl1 | 1.0 s | yes |

Things we learned along the way:

- **Grooves 3 and 4 came out on top** in the first round. Groove 3 sounded cut off. Part of that was the preview files ending only 3 s after the last stroke, while the soft `vl1` skip note rings for about 8 s. The longer ride fade and the reverb fixed the rest.
- **The pedal hi-hat files have 20–55 ms of near-silence before the hit.** Without trimming, the hi-hat would sound late. The ride and kick files have 7–10 ms.
- **Other choices in the library:**
  - A flat ride (`flatride/`): drier and brighter, with a shorter ring.
  - A ride bell.
  - Open, half-open and closed hi-hats.
  - A kick with the snare wires on (`snon`), which adds a faint snare buzz.
  - Up to 4 round-robin takes per layer. Rotating through them would make repeated hits sound less identical.

## How the bass was chosen (December 2026)

The owner wanted a different bass sound. Before, the app used the "babyblue" upright bass from the same library: `f` dynamic, round-robin 1, ten notes (every third semitone, with Tone.js pitch-shifting the notes in between).

The previews were 8 bars of the same walking line, alone and with the r2-3e drums, both through the room reverb. Each preview's bass was matched in loudness to the old one so that only the tone differed.

| Preview | Bass | Dynamic | Samples | Other |
|---|---|---|---|---|
| b1 | babyblue (before) | `f` | every 3rd semitone | |
| b2 | babyblue | `ff` | every 3rd semitone | |
| b3 | babyblue | `f` | every semitone | |
| b4 | babyblue | `f` | every 3rd semitone | rotating through the 4 takes |
| b5 | babyblue | `ff` | every 3rd semitone | rotating through the 8 takes |
| b6 | babyblue | `ff` on 1 and 3, `f` on 2 and 4 | every 3rd semitone | |
| d1 | darkblack | `f` | every 3rd semitone | |
| d2 | darkblack | `mf` | every 3rd semitone | |
| d3 | darkblack | `mp` | every 3rd semitone | |
| d4 | darkblack | `f` | every 3rd semitone | rotating through the 4 takes |
| d5 | darkblack | `f` on 1 and 3, `mf` on 2 and 4 | every 3rd semitone | |
| d6 | darkblack | `mf` | every 3rd semitone | release noise |
| d7 | darkblack | staccato | every 3rd semitone | |
| **d8** (chosen) | darkblack | `mf` | **every semitone** | release noise |
| d9 | darkblack | `mf` | every semitone | |

What the libraries have:

- **babyblue:** one articulation (`reg`) at two dynamics, `f` (4 takes) and `ff` (8 takes, brighter).
- **darkblack:** regular notes at four dynamics (`p`, `mp`, `mf`, `f`), staccato (`stac`), ghost notes (`ghost`, at `f` and `p`), `btb` (possibly a Bartók snap pizzicato, going by the name), release noises (`rel`), and some extras (`btb_extra`). Each has 4 takes. darkblack's `mf` is warmer and rounder than its `f`, and its average level is about the same as babyblue's `f`, so the bass volume didn't need changing.
