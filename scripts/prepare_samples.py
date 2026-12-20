"""Make the instrument samples the app uses, from assets/ into frontend/public/samples/.

Sources (CC0 1.0, see THIRD_PARTY_LICENSES.md):
  * assets/bass-meatbass: Meatbass (Karoryfer Lecolds), pizzicato
  * assets/drums:         Virtuosity Drums v0.925 (Versilian Studios LLC, Karoryfer Lecolds)

Bass notes and drums are trimmed so each starts just before the attack (the
drum originals have up to about 50 ms of silence, which would make them sound late).
Each drum file is a blend of the library's five mics, recorded together.
Bass notes are also cut to 2.5 s with a short fade-out (the app never plays a
note longer than about 1 s), and evened out so that every note is equally loud.

Every sample is then encoded twice: as MP3, which the app loads, and as Ogg
Vorbis, which it loads instead if the browser decodes MP3 late or not at all.
Old audio files in the output folders are removed first. License files are
copied unchanged.

Usage: python scripts/prepare_samples.py [--assets DIR] [--out DIR]
"""

from __future__ import annotations

import argparse
import shutil
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import soundfile

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ASSETS = ROOT / "assets"
DEFAULT_OUT = ROOT / "frontend" / "public" / "samples"

BASS_SOURCE_DIR = Path("bass-meatbass/pizz")
NOTE_NAMES = ("C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B")


def written_note(midi: int) -> str:
    """MIDI number -> note name with flats, e.g. 40 -> "E2"."""
    return f"{NOTE_NAMES[midi % 12]}{midi // 12 - 1}"


# Meatbass has a recording every 3 semitones. These cover the walking range, E1 (the
# open E string) to G3 as they sound: the app shifts the notes in between by a
# semitone. MIDI 27 to 54 is Eb1 to Gb3.
BASS_SOUNDING_MIDI = tuple(range(27, 55, 3))
BASS_TAKES = (1, 2, 3, 4)  # round-robin recordings of each note
# Chosen by ear (preview "m5"); see docs/instrument-samples.md.
# Output name (without extension) -> source file. The library labels notes by how they
# sound; the app's files are named by written pitch, an octave higher.
BASS_FILES = {
    f"rr{take}/{written_note(midi + 12)}": f"{written_note(midi).lower()}_vl3_rr{take}.wav"
    for take in BASS_TAKES
    for midi in BASS_SOUNDING_MIDI
}
BASS_MAX_SECONDS = 2.5  # length of each bass note after trimming
BASS_FADE_SECONDS = 0.2  # fade-out at the end of each shortened bass note
# Loudness every bass note is set to. It is close to the recordings' average, so the
# bass keeps its balance with the drums, and low enough that no note clips.
BASS_LEVEL_DB = -19.5
LEVEL_SECONDS = 0.5  # how much of a note is measured: one beat at 120 BPM

DRUM_SOURCE_DIR = Path("drums/Samples")


@dataclass(frozen=True)
class Mic:
    """How one microphone position goes into the drum mix."""

    gain_db: float  # relative to the overhead
    polarity: int = 1  # -1 turns the waveform upside down


# Chosen by ear (preview "12"). The kit is a blend of five mics that recorded every hit together, with the overhead
# as the main sound. Keys are the library's folder names; see docs/instrument-samples.md.
DRUM_MICS = {
    "oh": Mic(0),
    "mid": Mic(-6),
    "room": Mic(-12, polarity=-1),  # otherwise it thins the kick
    "kickmic": Mic(-12),
    "snaremic": Mic(-12),
}
# Output name -> the hit's files, the same velocity layer and take from every mic. The
# hits after the kick are for the drum flourishes (chosen by ear, "medium").
DRUM_HITS = {
    "ride": "{mic}/ride/{mic}_ride_ride_vl2_rr{take}.flac",
    "ride-skip": "{mic}/ride/{mic}_ride_ride_vl1_rr{take}.flac",
    "hihat": "{mic}/hh/{mic}_hh_pedal_vl2_rr{take}.flac",
    "kick": "{mic}/kick/{mic}_kick_snoff_vl1_rr{take}.flac",
    "kick-accent": "{mic}/kick/{mic}_kick_snoff_vl3_rr{take}.flac",
    "snare": "{mic}/snare/{mic}_snare_center_vl{layer}.flac",
    "high-tom": "{mic}/htom/{mic}_htom_center_vl{layer}.flac",
    "low-tom": "{mic}/ltom/{mic}_ltom_center_vl{layer}.flac",
    "crash": "{mic}/crash/{mic}_crash_crash_vl2_rr{take}.flac",
}
DRUM_TAKES = (1, 2, 3, 4)  # round-robin recordings of each hit
# The library has one recording of these at each of many velocity layers, so four
# neighboring layers stand in for the takes: hit -> the layer used as take 1.
DRUM_FIRST_LAYER = {"snare": 17, "high-tom": 5, "low-tom": 6}
# Hits that are shortened: hit -> length and fade-out, in seconds.
DRUM_LENGTHS = {"crash": (8.0, 3.0)}
# Higher than for the bass: the pedal makes a faint noise up to 25 ms before the
# hi-hat closes, which doesn't count as the attack.
DRUM_ONSET_THRESHOLD = 0.2
# The same for every drum. It puts the kit 12 dB above the single mic used before.
DRUM_GAIN_DB = 9.8

LICENSE_FILES = {
    Path("bass/LICENSE"): Path("bass-meatbass/LICENSE"),
    Path("drums/LICENSE"): Path("drums/LICENSE"),
}

# Output formats: extension -> soundfile settings. Chosen by ear (previews
# "c-mp3-vbr-high" and "c-vorbis-q"); see docs/instrument-samples.md.
ENCODINGS = {
    "mp3": {
        "format": "MP3",
        "subtype": "MPEG_LAYER_III",
        "bitrate_mode": "VARIABLE",
        "compression_level": 0.2,
    },
    "ogg": {"format": "OGG", "subtype": "VORBIS", "compression_level": 0.3},
}
# Audio files that a new run replaces in the output folders.
AUDIO_SUFFIXES = (".wav", ".flac", ".mp3", ".ogg")
OUTPUT_DIRS = (Path("bass"), Path("drums"))

ONSET_THRESHOLD = 0.05  # fraction of the peak that counts as the attack
PREROLL_MS = 2.0  # audio kept before the attack


class MissingSourceError(FileNotFoundError):
    pass


class MixError(ValueError):
    """The mic recordings can't be mixed, or the mix would clip."""


def find_onset(peaks: Sequence[float], threshold: float = ONSET_THRESHOLD) -> int:
    """Index of the first frame louder than `threshold` x the overall peak."""
    peaks = np.asarray(peaks)
    top = peaks.max(initial=0)
    if top == 0:
        return 0
    return int(np.argmax(peaks > top * threshold))


def frame_peaks(data: np.ndarray) -> np.ndarray:
    """Absolute peak of each frame (max over channels) of a (frames, channels) array."""
    return np.abs(data).max(axis=1)


def read_audio(path: Path) -> tuple[np.ndarray, int]:
    """Read any soundfile-supported file as float64 (frames, channels)."""
    data, rate = soundfile.read(str(path), dtype="float64", always_2d=True)
    return data, rate


def trim_start(
    data: np.ndarray,
    rate: int,
    preroll_ms: float = PREROLL_MS,
    threshold: float = ONSET_THRESHOLD,
) -> tuple[np.ndarray, float]:
    """Drop everything up to `preroll_ms` before the attack.

    Returns the trimmed audio and the milliseconds removed.
    """
    preroll = int(rate * preroll_ms / 1000)
    start = max(0, find_onset(frame_peaks(data), threshold) - preroll)
    return data[start:], start / rate * 1000


def level_db(data: np.ndarray, rate: int) -> float:
    """Loudness of the first `LEVEL_SECONDS`, in dB relative to full scale.

    An RMS level with the K-weighting of ITU-R BS.1770 (a high-pass at 38 Hz and a
    4 dB treble shelf above about 1.7 kHz), because the ear is less sensitive to
    the lowest frequencies. Channels are averaged.
    """
    data = data[: int(rate * LEVEL_SECONDS)]
    spectrum = np.fft.rfft(data, axis=0)
    freqs = np.fft.rfftfreq(len(data), 1 / rate)
    s = 1j * freqs / 38.135
    high_pass = s**2 / (s**2 + s / 0.5003 + 1)
    s = 1j * freqs / 1681.97
    shelf = (1.5849 * s**2 + 1.2588 * s / 0.7072 + 1) / (s**2 + s / 0.7072 + 1)
    weighted = np.abs(spectrum * (high_pass * shelf)[:, None]) ** 2
    # Parseval: each bin but 0 Hz stands for a positive and a negative frequency.
    power = 2 * weighted.sum() / (len(data) ** 2 * data.shape[1])
    return float(10 * np.log10(power))


def set_level(
    data: np.ndarray, rate: int, target_db: float
) -> tuple[np.ndarray, float]:
    """Make the audio `target_db` loud (see `level_db`); returns it and the gain in dB."""
    gain = target_db - level_db(data, rate)
    return data * 10 ** (gain / 20), gain


def fade_to_length(
    data: np.ndarray, rate: int, max_seconds: float, fade_seconds: float
) -> np.ndarray:
    """Cut to `max_seconds`, fading out over the last `fade_seconds`.

    Audio already short enough is returned unchanged.
    """
    keep = int(rate * max_seconds)
    if len(data) <= keep:
        return data
    data = data[:keep].copy()
    fade = min(int(rate * fade_seconds), keep)
    if fade:
        ramp = 1 - np.arange(1, fade + 1) / fade  # ends exactly at 0
        data[keep - fade :] *= ramp[:, None]
    return data


def fade_in(data: np.ndarray, rate: int, ms: float) -> np.ndarray:
    """Fade in from silence over the first `ms` milliseconds."""
    data = data.copy()
    fade = min(int(rate * ms / 1000), len(data))
    if fade:
        data[:fade] *= (np.arange(fade) / fade)[:, None]
    return data


def mix_mics(
    tracks: Mapping[str, tuple[np.ndarray, int]],
    mics: Mapping[str, Mic] = DRUM_MICS,
) -> tuple[np.ndarray, int]:
    """Blend one hit's recordings (mic -> audio, rate) into one stereo recording.

    Mono mics go to the center. Nothing is moved in time, because the later arrival
    at the farther mics is part of the sound of the room.
    """
    shapes = {(len(tracks[name][0]), tracks[name][1]) for name in mics}
    if len(shapes) != 1:
        raise MixError(f"Mics differ in length or sample rate: {sorted(shapes)}")
    ((frames, rate),) = shapes
    mix = np.zeros((frames, 2))
    for name, mic in mics.items():
        mix += tracks[name][0] * (mic.polarity * 10 ** (mic.gain_db / 20))
    return mix, rate


def level_takes(takes: Sequence[np.ndarray], rate: int) -> list[np.ndarray]:
    """Make one drum's takes equally loud, at their average level."""
    target = float(np.mean([level_db(t, rate) for t in takes]))
    return [set_level(t, rate, target)[0] for t in takes]


def drum_source(hit: str, mic: str, take: int) -> Path:
    """One mic's recording of one take of a hit, within the drum library."""
    layer = DRUM_FIRST_LAYER.get(hit, 0) + take - 1
    return Path(DRUM_HITS[hit].format(mic=mic, take=take, layer=layer))


def drum_sources(
    assets: Path, hit: str, take: int, mics: Mapping[str, Mic] = DRUM_MICS
) -> dict[str, Path]:
    """Mic -> source file of one take of one hit."""
    return {
        mic: _require(assets / DRUM_SOURCE_DIR / drum_source(hit, mic, take))
        for mic in mics
    }


def blend_drums(
    assets: Path, mics: Mapping[str, Mic] = DRUM_MICS, gain_db: float = 0
) -> dict[str, tuple[np.ndarray, int]]:
    """Every take of every hit, mixed, trimmed and evened out: "rr1/ride" -> audio, rate.

    `gain_db` is the same for every drum, so it doesn't change their balance.
    """
    sources = {
        hit: [drum_sources(assets, hit, take, mics) for take in DRUM_TAKES]
        for hit in DRUM_HITS
    }
    blended = {}
    for hit, takes in sources.items():
        trimmed = []
        for files in takes:
            mix, rate = mix_mics({m: read_audio(p) for m, p in files.items()}, mics)
            mix, _ = trim_start(mix, rate, threshold=DRUM_ONSET_THRESHOLD)
            mix = fade_in(mix, rate, PREROLL_MS)
            if hit in DRUM_LENGTHS:
                mix = fade_to_length(mix, rate, *DRUM_LENGTHS[hit])
            trimmed.append(mix)
        for take, data in zip(DRUM_TAKES, level_takes(trimmed, rate), strict=True):
            name = f"rr{take}/{hit}"
            data = data * 10 ** (gain_db / 20)
            if frame_peaks(data).max(initial=0) >= 1:
                raise MixError(f"{name} clips: lower the drums' gain")
            blended[name] = (data, rate)
    return blended


OGG_SERIAL = 0x4A42_4730  # fixed stream serial number, so reruns give identical files


def _ogg_crc_table() -> list[int]:
    table = []
    for i in range(256):
        r = i << 24
        for _ in range(8):
            r = ((r << 1) ^ 0x04C11DB7) if r & 0x8000_0000 else r << 1
        table.append(r & 0xFFFF_FFFF)
    return table


_OGG_CRC_TABLE = _ogg_crc_table()


def ogg_crc(data: bytes) -> int:
    """The Ogg page checksum (CRC-32, polynomial 0x04C11DB7, not reflected)."""
    crc = 0
    for b in data:
        crc = ((crc << 8) & 0xFFFF_FFFF) ^ _OGG_CRC_TABLE[(crc >> 24) ^ b]
    return crc


def set_ogg_serial(path: Path, serial: int = OGG_SERIAL) -> int:
    """Give every page of a single-stream Ogg file `serial`; returns the page count.

    libsndfile picks a random serial number, which would make every run
    produce different bytes. Each page's checksum is recomputed.
    """
    data = bytearray(path.read_bytes())
    pos = pages = 0
    while pos < len(data):
        if data[pos : pos + 4] != b"OggS":
            raise ValueError(f"{path}: no Ogg page at byte {pos}")
        nsegs = data[pos + 26]
        size = 27 + nsegs + sum(data[pos + 27 : pos + 27 + nsegs])
        data[pos + 14 : pos + 18] = serial.to_bytes(4, "little")
        data[pos + 22 : pos + 26] = bytes(4)
        crc = ogg_crc(bytes(data[pos : pos + size]))
        data[pos + 22 : pos + 26] = crc.to_bytes(4, "little")
        pos += size
        pages += 1
    path.write_bytes(bytes(data))
    return pages


def encode(data: np.ndarray, rate: int, stem: Path) -> list[Path]:
    """Write `stem`.mp3 and `stem`.ogg (see ENCODINGS); returns the paths."""
    stem.parent.mkdir(parents=True, exist_ok=True)
    paths = []
    for ext, settings in ENCODINGS.items():
        path = stem.with_name(f"{stem.name}.{ext}")
        with soundfile.SoundFile(str(path), "w", rate, data.shape[1], **settings) as f:
            f.write(data)
        if ext == "ogg":
            set_ogg_serial(path)
        paths.append(path)
    return paths


def clear_audio(out: Path) -> None:
    """Remove audio files left by earlier runs (not the license files)."""
    for folder in OUTPUT_DIRS:
        if (out / folder).is_dir():
            for p in (out / folder).rglob("*"):
                if p.is_file() and p.suffix in AUDIO_SUFFIXES:
                    p.unlink()


def _require(path: Path) -> Path:
    if not path.is_file():
        raise MissingSourceError(f"Missing source file: {path}")
    return path


def _formats() -> str:
    return "{" + ",".join(ENCODINGS) + "}"


def prepare(assets: Path, out: Path) -> list[str]:
    """Make every sample and copy the licenses; returns a summary line per source."""
    # Check all sources first so a missing file leaves the output untouched.
    bass = {n: _require(assets / BASS_SOURCE_DIR / s) for n, s in BASS_FILES.items()}
    licenses = {d: _require(assets / s) for d, s in LICENSE_FILES.items()}

    drums = blend_drums(assets, gain_db=DRUM_GAIN_DB)

    clear_audio(out)
    summary = []
    for name, src in bass.items():
        data, rate = read_audio(src)
        data, removed = trim_start(data, rate)
        data, gain = set_level(data, rate, BASS_LEVEL_DB)
        data = fade_to_length(data, rate, BASS_MAX_SECONDS, BASS_FADE_SECONDS)
        encode(data, rate, out / "bass" / name)
        summary.append(
            f"bass/{name}.{_formats()} <- {src.name} "
            f"(trimmed {removed:.1f} ms, {gain:+.1f} dB)"
        )
    for name, (data, rate) in drums.items():
        encode(data, rate, out / "drums" / name)
        summary.append(f"drums/{name}.{_formats()} <- {', '.join(DRUM_MICS)}")
    for dst_rel, src in licenses.items():
        dst = out / dst_rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dst)
        summary.append(f"{dst_rel} <- {src.relative_to(assets)}")
    return summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--assets", type=Path, default=DEFAULT_ASSETS)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args(argv)
    try:
        lines = prepare(args.assets, args.out)
    except (MissingSourceError, MixError) as err:
        print(f"error: {err}", file=sys.stderr)
        return 1
    print("\n".join(lines))
    samples = len(lines) - len(LICENSE_FILES)
    print(
        f"Wrote {samples} samples as {' and '.join(ENCODINGS)}, "
        f"and {len(LICENSE_FILES)} licenses, to {args.out}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
