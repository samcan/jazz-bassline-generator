# Instrument samples and sound settings

Which recorded samples the app plays, and the settings that shape their sound. Licenses and credits are in [`THIRD_PARTY_LICENSES.md`](../THIRD_PARTY_LICENSES.md). The format of the committed files is described in [`frontend/public/samples/README.md`](../frontend/public/samples/README.md).

The committed samples are made from the original libraries in `assets/` (not committed) by `scripts/prepare_samples.py`.

## Bass

Chosen setup: preview "m5" (see [How the Meatbass setup was chosen](#how-the-meatbass-setup-was-chosen-december-2026)).

Meatbass (Karoryfer Lecolds): an upright bass played pizzicato, at the third of its four velocity layers. Each note has four recordings, called takes, and the app plays them in turn, so a note that comes back soon doesn't sound identical.

| What | Value |
|---|---|
| Notes | 10, every third semitone from Eb1 to Gb3 as they sound (MIDI 27–54). `Tone.Sampler` plays the notes in between by shifting the nearest recording by one semitone, which covers the generator's range, E1 to G3 (MIDI 28–55). |
| Takes | 4 of each note (`rr1` to `rr4`), 40 recordings in all |
| Source files | `assets/bass-meatbass/pizz/<note>_vl3_rr<take>.wav`. The library labels notes by how they sound, in lower case with flats, e.g. `eb1_vl3_rr1.wav`. |
| Files in the app | `frontend/public/samples/bass/rr<take>/<Note>.mp3` and `.ogg`, named by written pitch, an octave above how they sound: `eb1` becomes `Eb2` (see [File formats](#file-formats)) |
| Trimming | each file starts at most 2 ms before the attack (the originals have almost no silence first; 0–3 ms was removed) |
| Length | cut to 2.5 s, fading out over the last 0.2 s (`BASS_MAX_SECONDS`, `BASS_FADE_SECONDS` in `scripts/prepare_samples.py`). The app's longest note is one beat at 60 BPM, 1 s. |
| Total size | 0.6 MB as MP3, and 0.8 MB as Ogg Vorbis |

| Setting | Value | Where |
|---|---|---|
| Release at the end of each note | 0.08 s | `BASS_RELEASE`, `frontend/src/audio/instruments.ts` |
| Room reverb on the bass channel | `Tone.Reverb({ decay: 2.4, preDelay: 0.02, wet: 0.3 })`, the same as the drums | `ROOM_REVERB`, same file |

#### Evening out the bass notes

The library records some notes louder than others: in this layer, C2 was about 7 dB louder than Gb2, and the loudest and quietest of the 40 recordings were 9.5 dB apart. The owner asked for the notes to be evened out after the m5 preview, so `scripts/prepare_samples.py` gives each recording its own gain, from −5.6 to +3.9 dB. Only the volume changes, not the tone, so the four takes still sound different.

- **Measurement** (`level_db`): the RMS level of the first 0.5 s, one beat at 120 BPM, with the K-weighting of ITU-R BS.1770. The weighting counts very low and treble frequencies roughly as the ear hears them; a plain RMS level would rate low notes as louder than they sound.
- **Target** (`BASS_LEVEL_DB`): −19.5 dB. That is close to the recordings' average, −19.3 dB, so the bass keeps its balance with the drums, and no file clips (the highest peak is 0.95 of full scale).
- **Result:** after encoding, all the files are within 0.1 dB of the target, in both formats.

The signal chain is: four bass samplers, one for each take (or the synth fallback) → reverb → bass volume and mute → speakers. If any of the bass files fails to load, the bass falls back to the synth.

## Drums

Chosen setup: preview "12" (see [How the mic blend was chosen](#how-the-mic-blend-was-chosen-december-2026)).

Virtuosity Drums v0.925. Each file is a blend of the library's five mics, so the drums sound like one kit in a room. There are four recordings (takes) of each hit, in `drums/rr1/` to `drums/rr4/`.

| Role | File in each take's folder | Source files | Plays |
|---|---|---|---|
| Ride | `ride.mp3`, `.ogg` | `ride/<mic>_ride_ride_vl2_rr<take>.flac` | every beat |
| Ride skip note | `ride-skip.mp3`, `.ogg` | `ride/<mic>_ride_ride_vl1_rr<take>.flac` | the swung "da" after beats 2 and 4 |
| Hi-hat | `hihat.mp3`, `.ogg` | `hh/<mic>_hh_pedal_vl2_rr<take>.flac` | foot "chick" on 2 and 4, and every beat of the count-in |
| Kick | `kick.mp3`, `.ogg` | `kick/<mic>_kick_snoff_vl1_rr<take>.flac` | feathered on every beat (snare wires off) |
| Accented kick | `kick-accent.mp3`, `.ogg` | `kick/<mic>_kick_snoff_vl3_rr<take>.flac` | with the final crash |
| Snare | `snare.mp3`, `.ogg` | `snare/<mic>_snare_center_vl17.flac` to `vl20` | flourishes |
| High tom | `high-tom.mp3`, `.ogg` | `htom/<mic>_htom_center_vl5.flac` to `vl8` | flourishes |
| Low tom | `low-tom.mp3`, `.ogg` | `ltom/<mic>_ltom_center_vl6.flac` to `vl9` | flourishes |
| Crash | `crash.mp3`, `.ogg` | `crash/<mic>_crash_crash_vl2_rr<take>.flac` | the last beat of the tune |

Source files are in `assets/drums/Samples/<mic>/`. `vl` is the velocity layer (1 is the softest) and `rr` is the round-robin take.

The library has one snare and tom recording at each of many velocity layers, with no round-robin takes, so four neighboring layers, made equally loud, are takes 1 to 4 (`DRUM_FIRST_LAYER`). The crash recordings ring for 11 to 13 s; they are cut to 8 s, fading out over the last 3 s, to limit the download (`DRUM_LENGTHS`).

The app picks each drum's take at random, but never the same one twice in a row. Playing them in turn would repeat exactly every bar, since the ride plays four beats a bar.

| Setting | Value | Where |
|---|---|---|
| Ride fade when the next ride stroke starts | 1.0 s | `RIDE_CHOKE_RELEASE`, `frontend/src/audio/instruments.ts` |
| Room reverb on the drum channel | `Tone.Reverb({ decay: 2.4, preDelay: 0.02, wet: 0.3 })` | `ROOM_REVERB`, same file |
| Hit velocities (sampler gain) | ride 0.65 on 1 and 3, 0.75 on 2 and 4; skip 0.5; hi-hat 0.7; kick 0.7; the flourishes have [their own](frontend-schedule.md#flourishes) | `GROOVE`, `CHORUS_FILLS` and `ENDINGS`, `frontend/src/audio/schedule.ts` |
| Swing | the skip note falls 0.7 of the way through the beat (the same as Tone.js's swing setting at 0.6) | `SWING_OFFSET`, `frontend/src/audio/schedule.ts` |

The signal chain is: four drum samplers, one for each take (or the synth fallback) → reverb → drum volume and mute → speakers.

### The mic blend

`scripts/prepare_samples.py` blends the five mics (`DRUM_MICS`, `blend_drums`), so changing a level means running it again. The overhead is the main sound, and the other mics are added under it:

| Mic | Folder | Level | Polarity |
|---|---|---|---|
| Overhead | `oh` | 0 dB | as recorded |
| Mid | `mid` | −6 dB | as recorded |
| Room | `room` | −12 dB | flipped |
| Kick | `kickmic` | −12 dB | as recorded |
| Snare | `snaremic` | −12 dB | as recorded |

- **Same hit:** each file is mixed from the five recordings of one hit: same velocity layer, same take. The snare and kick mics are mono and go to the center.
- **Timing:** nothing is time-aligned. The room mic's delay is part of the sense of space. The finished blend is trimmed, not the separate mics.
- **Polarity:** added as recorded, the room mic thins the kick by about 1 dB between 150 and 600 Hz. Flipped, it adds about 1.7 dB there.
- **Attack:** found at 20% of the peak (`DRUM_ONSET_THRESHOLD`), not 5%. Take 4 of the hi-hat has pedal noise about 25 ms before the hit, which would otherwise make it play late. The 2 ms before the attack fade in.
- **Takes:** all four takes of each hit, set to their average loudness. The balance between the drums stays as recorded.
- **Volume:** every drum then gets the same gain, +9.8 dB (`DRUM_GAIN_DB`). That makes the groove 12 dB louder than the single mic used before, which measured about 28 dB below the bass. The highest peak is 0.53 of full scale.
- There is no compression or EQ.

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
| MP3 | `format="MP3"`, `subtype="MPEG_LAYER_III"`, `bitrate_mode="VARIABLE"`, `compression_level=0.2` | 3.7 MB | normally |
| Ogg Vorbis | `format="OGG"`, `subtype="VORBIS"`, `compression_level=0.3` | 4.4 MB | the browser decodes MP3 late, or can't decode it |

The settings are `ENCODINGS` in `scripts/prepare_samples.py`. With the license files, the samples folder is about 8 MB, most of it drums. It was 5.0 MB before the sounds for the flourishes were added. With one take of each drum it was 2.3 MB. The WAV and FLAC files used before took about 16 MB.

### Why there's a fallback

An MP3 encoder adds about 25 ms of padding to the start of every file. Our MP3s carry a LAME header that tells the decoder how much padding to skip, but a browser that ignored it would play every note about 25 ms late, undoing the trimming. Ogg Vorbis doesn't have this problem, but older Safari versions can't decode it, so it is the fallback rather than the default.

When the page loads, `frontend/src/audio/format.ts` decodes `drums/rr1/hihat.mp3` with the browser's decoder (the same one Tone.js uses) and measures where its attack is (the first sample above 5% of the peak). The file is trimmed so the attack is at most 2 ms in. If the decoded attack is more than 3 ms later than that, or the MP3 can't be decoded, the app loads the `.ogg` files instead. The status line says which format is in use ("Sampled bass & drums (MP3)" or "(Ogg Vorbis)"), and the reason for using Ogg Vorbis is logged to the browser console. If the chosen files then fail to load, the instruments fall back to the synth as before.

### Repeatable files

libsndfile gives every Ogg file a random stream serial number, so each run of the script would produce different `.ogg` bytes and a large, pointless git diff. The script sets a fixed serial number (`OGG_SERIAL`) on every page and recomputes the page checksums, so running it again on the same sources gives byte-identical files. The MP3s are identical between runs anyway.

### Timing after encoding

Decoded with libsndfile, every drum MP3 has its attack at 2.0 ms, as intended. The bass recordings have almost no silence before the attack, so theirs is 0–2 ms in. The Ogg Vorbis files match to within a fraction of a millisecond; lossy encoding smears the very start of a sound slightly. The committed-file tests (`backend/tests/test_sample_files.py`) allow up to 4 ms, i.e. at most 2 ms later than intended, far below what anyone can hear.

### How the format was chosen (December 2026)

The owner asked for MP3. We encoded every sample at several settings, decoded it again, and rendered the groove (r2-3e drums, the d8 bass used at the time, room reverb) from the results:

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

- **The "mid" mic alone,** one take of each hit (see the next section for the files).
- **No ride fade:** each ride stroke rings out fully instead of being cut off by the next one. In code, that means not calling `take.triggerRelease(rideNotes, time)` in `loadSampledDrums`.
- **No reverb.**

## Reverb on the bass

Added as the owner asked, with the same settings as the drums. Reverb can make low notes sound muddy. To check, we made two previews of the full groove: one with reverb on the drums only, and one with it on both instruments. If the bass sounds muddy in the app, give the bass its own, lower `wet` value instead of `ROOM_REVERB`'s.

## How the mic blend was chosen (December 2026)

The owner wanted the drums to sound like one instrument in a room, not a set of close-miked pieces: all the mics blended, the overhead as the main sound, the same hit from every mic, polarity checked, and little or no processing. The starting levels were the owner's.

The previews were 12 bars of blues in F at 120 BPM with the Meatbass bass, and the drums alone, through an approximation of the room reverb. The takes were picked at random, as in the app.

| Preview | Drums |
|---|---|
| 0 | before: the "mid" mic, one take |
| 1 | overhead |
| 2 | 1 + mid at −6 dB |
| 3 | 2 + room at −12 dB |
| 4 | 3 + kick mic at −12 dB |
| 5 | 4 + snare mic at −12 dB |
| 6 | 5 with the room mic's polarity flipped, as loud as 0 |
| 7, 8 | 6 with the kick mic at −18 or −6 dB |
| 9, 10 | 6 with half the added reverb, or none |
| 11 | 6 with the drums 6 dB louder |
| **12** (chosen) | 6 with the drums 12 dB louder |

The groove has no snare hits, so the snare mic adds only a little bleed there. The [flourishes](#how-the-flourishes-were-chosen-december-2026) do have them.

## How the kick velocity was chosen (December 2026)

With the mics blended, the kick at its old velocity of 0.25 was about 19 dB quieter than the drums as a whole. The owner compared these previews, made the same way as the ones above, with the chosen blend and the full reverb:

| Preview | Kick recording | Velocity | Kick level compared with before |
|---|---|---|---|
| k0 | none | | |
| k1 | `vl1` | 0.15 | −4 dB |
| k2 | `vl1` | 0.25 (before) | 0 dB |
| k3 | `vl1` | 0.35 | +3 dB |
| k4 | `vl1` | 0.5 | +6 dB |
| **k5** (chosen) | `vl1` | 0.7 | +9 dB |
| k6 | `vl1` | 1.0 | +12 dB |
| k7 | `vl2`, a harder hit | 0.25 | +11 dB |
| k8 | `vl2` | 0.5 | +17 dB |

Velocity changes only the volume, so the kick keeps the tone of a soft hit. The synth fallback's kick is turned down by the same 9 dB, so it sounds as it did before.

## How the flourishes were chosen (December 2026)

The owner wanted a fill at the end of each chorus and a bigger ending at the end of the tune. The previews were blues in F at 120 BPM, made the same way as the ones above. The patterns are in [Audio scheduling](frontend-schedule.md).

| Preview | What it played |
|---|---|
| chorus-fill-1 to 6 | six one-bar fills; the owner kept **all** of them |
| ending-1 to 3 | three endings, each with a crash on beat 4; the owner kept **all** of them |
| loudness-1-soft | snare `vl9`–`12`, high tom `vl2`–`5`, low tom `vl4`–`7`, crash `vl1`, accented kick `vl2` |
| **loudness-2-medium** (chosen) | snare `vl17`–`20`, high tom `vl5`–`8`, low tom `vl6`–`9`, crash `vl2`, accented kick `vl3` |
| loudness-3-strong | snare `vl23`–`26`, high and low toms `vl9`–`12`, crash `vl3`, accented kick `vl3` |

The groove's kick is too soft to hear under the crash, so the final hit has its own, harder recording.

## How the drum hits were chosen (December 2026)

These previews used the "mid" mic alone. The hits chosen here (r2-3e) are still the ones in the blend.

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
  - Up to 4 round-robin takes per layer. The app now uses all four.

## How the Meatbass setup was chosen (December 2026)

The owner wanted to try Meatbass in place of the darkblack bass (d8, below). The previews were 12 bars of blues in F at 120 BPM, alone and with the r2-3e drums, through an approximation of the room reverb. Each was matched in loudness to d8, so that only the tone differed.

| Preview | Velocity layer | Takes |
|---|---|---|
| 0-current | the darkblack bass (d8) | 1 |
| m1 | 1 (softest) | 1 |
| m2 | 2 | 1 |
| m3 | 3 | 1 |
| m4 | 4 (loudest) | 1 |
| **m5** (chosen) | 3 | **4, in turn** |
| m6 | 2 | 4, in turn |
| m7 | 3 on beats 1 and 3, 2 on beats 2 and 4 | 1 |

m5 needed 0.3 dB less gain than d8's level, so the bass volume didn't need changing. Compared with m3, the three extra takes add about 1 MB to the repository and 0.45 MB to the MP3 download.

Meatbass has no release noises (the finger lifting off the string), which d8 played at the end of each note. It also has percussive sounds (`perc1` to `perc8`), which the app doesn't use.

## How the earlier bass was chosen (December 2026)

The app used this bass until Meatbass replaced it.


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
| **d8** (chosen then) | darkblack | `mf` | **every semitone** | release noise |
| d9 | darkblack | `mf` | every semitone | |

What the libraries have:

- **babyblue:** one articulation (`reg`) at two dynamics, `f` (4 takes) and `ff` (8 takes, brighter).
- **darkblack:** regular notes at four dynamics (`p`, `mp`, `mf`, `f`), staccato (`stac`), ghost notes (`ghost`, at `f` and `p`), `btb` (possibly a Bartók snap pizzicato, going by the name), release noises (`rel`), and some extras (`btb_extra`). Each has 4 takes. darkblack's `mf` is warmer and rounder than its `f`, and its average level is about the same as babyblue's `f`, so the bass volume didn't need changing.
