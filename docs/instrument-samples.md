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
| Files in the app | `frontend/public/samples/bass/<Note>.wav`, e.g. `Bb2.wav`, named by written pitch |
| Trimming | each file starts 2 ms before the attack (the originals have 17–26 ms of silence first) |
| Length | cut to 2.5 s, fading out over the last 0.2 s (`BASS_MAX_SECONDS`, `BASS_FADE_SECONDS` in `scripts/prepare_samples.py`). The originals are 5 s, but the app's longest note is one beat at 60 BPM, 1 s. |
| Release noises | `assets/bass/Samples/darkblack/rel/darkblack_<note>_rel_rr1.wav` → `frontend/public/samples/bass/release/<Note>.wav`, same 28 notes, copied unchanged (0.8–1.5 s each) |
| Total size | about 9 MB of notes and 4 MB of release noises |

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
| Ride | `drums/ride.flac` | `ride/mid_ride_ride_vl2_rr1.flac` | every beat |
| Ride skip note | `drums/ride-skip.flac` | `ride/mid_ride_ride_vl1_rr1.flac` | the swung "da" after beats 2 and 4 |
| Hi-hat | `drums/hihat.flac` | `hh/mid_hh_pedal_vl2_rr1.flac` | foot "chick" on 2 and 4, and every beat of the count-in |
| Kick | `drums/kick.flac` | `kick/mid_kick_snoff_vl1_rr1.flac` | feathered on every beat (snare wires off) |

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
