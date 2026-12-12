"""Make the instrument samples the app uses, from assets/ into frontend/public/samples/.

Sources (CC0 1.0, see THIRD_PARTY_LICENSES.md):
  * assets/bass-meatbass: Meatbass (Karoryfer Lecolds), pizzicato
  * assets/drums:         Virtuosity Drums v0.925 (Versilian Studios LLC, Karoryfer Lecolds)

Bass notes and drums are trimmed so each starts just before the attack (the
drum originals have up to about 50 ms of silence, which would make them sound late).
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
from collections.abc import Sequence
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
# Chosen by ear; see docs/instrument-samples.md.
DRUM_FILES = {
    "ride": "ride/mid_ride_ride_vl2_rr1.flac",
    "ride-skip": "ride/mid_ride_ride_vl1_rr1.flac",
    "hihat": "hh/mid_hh_pedal_vl2_rr1.flac",
    "kick": "kick/mid_kick_snoff_vl1_rr1.flac",
}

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
    data: np.ndarray, rate: int, preroll_ms: float = PREROLL_MS
) -> tuple[np.ndarray, float]:
    """Drop everything up to `preroll_ms` before the attack.

    Returns the trimmed audio and the milliseconds removed.
    """
    preroll = int(rate * preroll_ms / 1000)
    start = max(0, find_onset(frame_peaks(data)) - preroll)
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
    drums = {n: _require(assets / DRUM_SOURCE_DIR / s) for n, s in DRUM_FILES.items()}
    licenses = {d: _require(assets / s) for d, s in LICENSE_FILES.items()}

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
    for name, src in drums.items():
        data, rate = read_audio(src)
        data, removed = trim_start(data, rate)
        encode(data, rate, out / "drums" / name)
        summary.append(
            f"drums/{name}.{_formats()} <- {src.name} (trimmed {removed:.1f} ms)"
        )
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
    except MissingSourceError as err:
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
