"""Checks on the committed instrument samples and their licenses."""

from pathlib import Path

import pytest
import soundfile
from prepare_samples import (
    BASS_FILES,
    BASS_RELEASE_FILES,
    DRUM_FILES,
    ENCODINGS,
    find_onset,
    frame_peaks,
)

# Every sample is committed as MP3 and as Ogg Vorbis (the fallback).
EXTS = [f".{ext}" for ext in ENCODINGS]
# Each file starts 2 ms before the attack; lossy encoding may smear that by a
# little, so allow up to 2 ms later (far below what anyone can hear).
MAX_ONSET_MS = 4.0

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "frontend" / "public" / "samples"


def onset_ms(path: Path) -> float:
    data, rate = soundfile.read(str(path), always_2d=True)
    return find_onset(frame_peaks(data)) / rate * 1000


@pytest.mark.parametrize("ext", EXTS)
@pytest.mark.parametrize("name", sorted(BASS_FILES))
def test_bass_sample_format_and_trim(name, ext):
    path = SAMPLES / "bass" / f"{name}{ext}"
    assert path.is_file(), path
    info = soundfile.info(str(path))
    assert (info.channels, info.samplerate) == (1, 44100)
    assert 1.0 < info.duration <= 2.5
    data, _ = soundfile.read(str(path))
    assert abs(data[-1]) < 1e-3  # faded out, no click at the end
    assert onset_ms(path) <= MAX_ONSET_MS


@pytest.mark.parametrize("ext", EXTS)
@pytest.mark.parametrize("name", sorted(BASS_RELEASE_FILES))
def test_bass_release_noise_format(name, ext):
    info = soundfile.info(str(SAMPLES / "bass" / "release" / f"{name}{ext}"))
    assert (info.channels, info.samplerate) == (1, 44100)
    assert 0.5 < info.duration < 2.0


@pytest.mark.parametrize("ext", EXTS)
def test_bass_release_noises_match_the_notes(ext):
    found = (SAMPLES / "bass" / "release").glob(f"*{ext}")
    assert sorted(f.stem for f in found) == sorted(BASS_FILES)


@pytest.mark.parametrize("ext", EXTS)
def test_bass_has_28_written_pitch_notes(ext):
    found = (SAMPLES / "bass").glob(f"*{ext}")
    assert sorted(f.stem for f in found) == sorted(BASS_FILES)


@pytest.mark.parametrize("ext", EXTS)
@pytest.mark.parametrize("name", sorted(DRUM_FILES))
def test_drum_sample_format_and_trim(name, ext):
    path = SAMPLES / "drums" / f"{name}{ext}"
    assert path.is_file(), path
    info = soundfile.info(str(path))
    assert (info.channels, info.samplerate) == (2, 48000)
    assert onset_ms(path) <= MAX_ONSET_MS


@pytest.mark.parametrize("folder", ["bass", "drums"])
def test_license_text_next_to_samples(folder):
    text = (SAMPLES / folder / "LICENSE").read_text()
    assert "CC0 1.0 Universal" in text


def test_third_party_licenses_credits_both_libraries():
    text = (ROOT / "THIRD_PARTY_LICENSES.md").read_text()
    for needle in (
        "Virtuosity Drums v0.925",
        "Versilian Studios LLC",
        "Karoryfer Lecolds",
        "Black and Blue Basses",
        "Karoryfer Samples",
        "CC0 1.0",
    ):
        assert needle in text
    for name in [*BASS_FILES, *DRUM_FILES]:
        assert f"{name}." in text


def test_only_mp3_and_ogg_audio_committed():
    suffixes = {p.suffix for p in SAMPLES.rglob("*") if p.is_file()}
    assert suffixes - {".md", ""} == set(EXTS)


def test_committed_files_are_mp3_and_ogg():
    for name in DRUM_FILES:
        mp3 = (SAMPLES / "drums" / f"{name}.mp3").read_bytes()
        assert mp3[:3] == b"ID3" or mp3[:2] in (b"\xff\xfb", b"\xff\xf3")
        assert (SAMPLES / "drums" / f"{name}.ogg").read_bytes()[:4] == b"OggS"


def test_no_windows_metadata_copied():
    assert not [p for p in SAMPLES.rglob("*") if "Zone.Identifier" in p.name]
