"""Copy the instrument samples the app uses from assets/ into frontend/public/samples/.

Sources (CC0 1.0, see THIRD_PARTY_LICENSES.md):
  * assets/bass:  Black and Blue Basses (Karoryfer Samples), "darkblack" bass
  * assets/drums: Virtuosity Drums v0.925 (Versilian Studios LLC, Karoryfer Lecolds)

Bass WAVs and drum FLACs are trimmed so each starts just before the attack (the
originals have up to about 50 ms of silence, which would make them sound late).
Bass notes are also cut to 2.5 s with a short fade-out (the app never plays a
note longer than about 1 s). Bass release noises and license files are copied unchanged. Drum FLACs are read and written with the
`soundfile` package; everything else uses the standard library.

Usage: python scripts/prepare_samples.py [--assets DIR] [--out DIR]
"""

from __future__ import annotations

import argparse
import shutil
import sys
import wave
from pathlib import Path

import soundfile

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ASSETS = ROOT / "assets"
DEFAULT_OUT = ROOT / "frontend" / "public" / "samples"

BASS_SOURCE_DIR = Path("bass/Samples/darkblack/reg")
NOTE_NAMES = ("C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B")


def written_note(midi: int) -> str:
    """MIDI number -> note name with flats, e.g. 40 -> "E2"."""
    return f"{NOTE_NAMES[midi % 12]}{midi // 12 - 1}"


# Every semitone of the walking range, by written pitch (the bass sounds an
# octave lower): E2 (the open E string, sounding E1) to G4 (sounding G3).
BASS_WRITTEN_NOTES = tuple(written_note(m) for m in range(40, 68))
# Chosen by ear (preview "d8"); see docs/instrument-samples.md.
# Final file name -> source file, as the library labels them.
BASS_FILES = {
    f"{name}.wav": f"darkblack_{name.lower()}_mf_rr1.wav" for name in BASS_WRITTEN_NOTES
}
# The noise of the finger lifting off the string, played as each note ends.
# Same notes; written to bass/release/<Note>.wav.
BASS_RELEASE_SOURCE_DIR = Path("bass/Samples/darkblack/rel")
BASS_RELEASE_FILES = {
    f"{name}.wav": f"darkblack_{name.lower()}_rel_rr1.wav"
    for name in BASS_WRITTEN_NOTES
}
BASS_MAX_SECONDS = 2.5  # length of each bass note file after trimming
BASS_FADE_SECONDS = 0.2  # fade-out at the end of each shortened bass note

DRUM_SOURCE_DIR = Path("drums/Samples")
# Chosen by ear; see docs/instrument-samples.md.
DRUM_FILES = {
    "ride.flac": "ride/mid_ride_ride_vl2_rr1.flac",
    "ride-skip.flac": "ride/mid_ride_ride_vl1_rr1.flac",
    "hihat.flac": "hh/mid_hh_pedal_vl2_rr1.flac",
    "kick.flac": "kick/mid_kick_snoff_vl1_rr1.flac",
}

LICENSE_FILES = {
    Path("bass/LICENSE"): Path("bass/license"),
    Path("drums/LICENSE"): Path("drums/LICENSE"),
}

ONSET_THRESHOLD = 0.05  # fraction of the peak that counts as the attack
PREROLL_MS = 2.0  # audio kept before the attack


class MissingSourceError(FileNotFoundError):
    pass


def frame_peaks(frames: bytes, sampwidth: int, nchannels: int) -> list[int]:
    """Absolute peak of each frame (max over channels) for signed PCM."""
    if sampwidth not in (2, 3, 4):
        raise ValueError(f"Unsupported sample width: {sampwidth} bytes")
    frame_size = sampwidth * nchannels
    peaks = []
    for start in range(0, len(frames) - frame_size + 1, frame_size):
        peaks.append(
            max(
                abs(
                    int.from_bytes(
                        frames[start + c * sampwidth : start + (c + 1) * sampwidth],
                        "little",
                        signed=True,
                    )
                )
                for c in range(nchannels)
            )
        )
    return peaks


def find_onset(peaks: list[int], threshold: float = ONSET_THRESHOLD) -> int:
    """Index of the first frame louder than `threshold` x the overall peak."""
    top = max(peaks, default=0)
    if top == 0:
        return 0
    limit = top * threshold
    return next(i for i, p in enumerate(peaks) if p > limit)


def trim_wav(src: Path, dst: Path, preroll_ms: float = PREROLL_MS) -> float:
    """Write `src` to `dst` starting `preroll_ms` before the attack.

    Keeps channels, sample width and rate. Returns the milliseconds removed.
    """
    with wave.open(str(src), "rb") as w:
        params = w.getparams()
        frames = w.readframes(w.getnframes())
    peaks = frame_peaks(frames, params.sampwidth, params.nchannels)
    preroll = int(params.framerate * preroll_ms / 1000)
    start = max(0, find_onset(peaks) - preroll)
    frame_size = params.sampwidth * params.nchannels
    dst.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(dst), "wb") as out:
        out.setnchannels(params.nchannels)
        out.setsampwidth(params.sampwidth)
        out.setframerate(params.framerate)
        out.writeframes(frames[start * frame_size :])
    return start / params.framerate * 1000


def trim_flac(src: Path, dst: Path, preroll_ms: float = PREROLL_MS) -> float:
    """Like `trim_wav`, for FLAC. The samples are kept bit for bit.

    Keeps channels, rate and bit depth. Returns the milliseconds removed.
    """
    info = soundfile.info(str(src))
    data, rate = soundfile.read(str(src), dtype="int32", always_2d=True)
    peaks = abs(data).max(axis=1).tolist()
    preroll = int(rate * preroll_ms / 1000)
    start = max(0, find_onset(peaks) - preroll)
    dst.parent.mkdir(parents=True, exist_ok=True)
    soundfile.write(str(dst), data[start:], rate, subtype=info.subtype, format="FLAC")
    return start / rate * 1000


def shorten(path: Path, max_seconds: float, fade_seconds: float) -> bool:
    """Cut `path` in place to `max_seconds`, fading out over the last `fade_seconds`.

    Files already short enough are left alone. Returns whether it was cut.
    """
    info = soundfile.info(str(path))
    keep = int(info.samplerate * max_seconds)
    if info.frames <= keep:
        return False
    data, rate = soundfile.read(str(path), dtype="int32", always_2d=True)
    data = data[:keep].astype("float64")
    fade = min(int(rate * fade_seconds), keep)
    if fade:
        ramp = [1 - (i + 1) / fade for i in range(fade)]
        data[keep - fade :] *= [[g] for g in ramp]
    soundfile.write(
        str(path),
        data.round().astype("int32"),
        rate,
        subtype=info.subtype,
        format=info.format,
    )
    return True


def _require(path: Path) -> Path:
    if not path.is_file():
        raise MissingSourceError(f"Missing source file: {path}")
    return path


def prepare(assets: Path, out: Path) -> list[str]:
    """Copy everything; returns a summary line per file."""
    # Check all sources first so a missing file leaves the output untouched.
    bass = {n: _require(assets / BASS_SOURCE_DIR / s) for n, s in BASS_FILES.items()}
    releases = {
        n: _require(assets / BASS_RELEASE_SOURCE_DIR / s)
        for n, s in BASS_RELEASE_FILES.items()
    }
    drums = {n: _require(assets / DRUM_SOURCE_DIR / s) for n, s in DRUM_FILES.items()}
    licenses = {d: _require(assets / s) for d, s in LICENSE_FILES.items()}

    summary = []
    for name, src in bass.items():
        dst = out / "bass" / name
        removed = trim_wav(src, dst)
        shorten(dst, BASS_MAX_SECONDS, BASS_FADE_SECONDS)
        summary.append(f"bass/{name:<10} <- {src.name} (trimmed {removed:.1f} ms)")
    for name, src in releases.items():
        dst = out / "bass" / "release" / name
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dst)
        summary.append(f"bass/release/{name:<10} <- {src.name}")
    for name, src in drums.items():
        removed = trim_flac(src, out / "drums" / name)
        summary.append(f"drums/{name:<15} <- {src.name} (trimmed {removed:.1f} ms)")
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
    print(f"Wrote {len(lines)} files to {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
