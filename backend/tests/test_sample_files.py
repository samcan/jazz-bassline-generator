"""Checks on the committed instrument samples and their licenses."""

from pathlib import Path

import pytest
import soundfile
from prepare_samples import (
    BASS_FILES,
    BASS_LEVEL_DB,
    DRUM_HITS,
    DRUM_TAKES,
    ENCODINGS,
    find_onset,
    frame_peaks,
    level_db,
)

# Every sample is committed as MP3 and as Ogg Vorbis (the fallback).
EXTS = [f".{ext}" for ext in ENCODINGS]
# Each file starts 2 ms before the attack; lossy encoding may smear that by a
# little, so allow up to 2 ms later (far below what anyone can hear).
MAX_ONSET_MS = 4.0
DRUM_NAMES = [f"rr{take}/{hit}" for take in DRUM_TAKES for hit in DRUM_HITS]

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
@pytest.mark.parametrize("name", sorted(BASS_FILES))
def test_bass_samples_are_equally_loud_and_do_not_clip(name, ext):
    path = SAMPLES / "bass" / f"{name}{ext}"
    data, rate = soundfile.read(str(path), always_2d=True)
    assert level_db(data, rate) == pytest.approx(BASS_LEVEL_DB, abs=0.5)
    assert frame_peaks(data).max() < 1


@pytest.mark.parametrize("ext", EXTS)
def test_bass_has_four_takes_of_ten_notes_and_nothing_else(ext):
    bass = SAMPLES / "bass"
    found = sorted(
        f.relative_to(bass).with_suffix("").as_posix() for f in bass.rglob(f"*{ext}")
    )
    assert found == sorted(BASS_FILES)


@pytest.mark.parametrize("ext", EXTS)
@pytest.mark.parametrize("name", DRUM_NAMES)
def test_drum_sample_format_and_trim(name, ext):
    path = SAMPLES / "drums" / f"{name}{ext}"
    assert path.is_file(), path
    info = soundfile.info(str(path))
    assert (info.channels, info.samplerate) == (2, 48000)
    assert onset_ms(path) <= MAX_ONSET_MS
    data, _ = soundfile.read(str(path), always_2d=True)
    assert frame_peaks(data).max() < 1


@pytest.mark.parametrize("ext", EXTS)
@pytest.mark.parametrize("take", DRUM_TAKES)
def test_crash_rings_for_8_seconds_and_ends_silent(take, ext):
    path = SAMPLES / "drums" / f"rr{take}" / f"crash{ext}"
    assert soundfile.info(str(path)).duration == pytest.approx(8, abs=0.1)
    data, _ = soundfile.read(str(path), always_2d=True)
    assert abs(data[-1]).max() < 1e-3


@pytest.mark.parametrize("ext", EXTS)
@pytest.mark.parametrize("hit", DRUM_HITS)
def test_drum_takes_are_equally_loud(hit, ext):
    levels = [
        level_db(*soundfile.read(str(SAMPLES / f"drums/rr{t}/{hit}{ext}")))
        for t in DRUM_TAKES
    ]
    assert max(levels) - min(levels) < 0.5


@pytest.mark.parametrize("ext", EXTS)
def test_drums_have_four_takes_of_nine_hits_and_nothing_else(ext):
    drums = SAMPLES / "drums"
    found = [
        f.relative_to(drums).with_suffix("").as_posix() for f in drums.rglob(f"*{ext}")
    ]
    assert sorted(found) == sorted(DRUM_NAMES)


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
        "Meatbass",
        "CC0 1.0",
    ):
        assert needle in text
    for name in [*BASS_FILES, *DRUM_HITS]:
        assert f"{name}." in text


def test_only_mp3_and_ogg_audio_committed():
    suffixes = {p.suffix for p in SAMPLES.rglob("*") if p.is_file()}
    assert suffixes - {".md", ""} == set(EXTS)


def test_committed_files_are_mp3_and_ogg():
    for name in DRUM_NAMES:
        mp3 = (SAMPLES / "drums" / f"{name}.mp3").read_bytes()
        assert mp3[:3] == b"ID3" or mp3[:2] in (b"\xff\xfb", b"\xff\xf3")
        assert (SAMPLES / "drums" / f"{name}.ogg").read_bytes()[:4] == b"OggS"


def test_no_windows_metadata_copied():
    assert not [p for p in SAMPLES.rglob("*") if "Zone.Identifier" in p.name]
