"""Checks on the committed instrument samples and their licenses."""

import wave
from pathlib import Path

import pytest
import soundfile
from prepare_samples import (
    BASS_FILES,
    BASS_RELEASE_FILES,
    DRUM_FILES,
    find_onset,
    frame_peaks,
)

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "frontend" / "public" / "samples"


@pytest.mark.parametrize("name", sorted(BASS_FILES))
def test_bass_sample_format_and_trim(name):
    path = SAMPLES / "bass" / name
    assert path.is_file(), path
    with wave.open(str(path), "rb") as w:
        p = w.getparams()
        frames = w.readframes(w.getnframes())
    assert (p.nchannels, p.sampwidth, p.framerate) == (1, 3, 44100)
    assert 1.0 < p.nframes / p.framerate <= 2.5
    last = int.from_bytes(frames[-3:], "little", signed=True)
    assert abs(last) < 1000  # faded out, no click at the end
    onset_ms = find_onset(frame_peaks(frames, p.sampwidth, p.nchannels)) / 44.1
    assert onset_ms <= 3.0


@pytest.mark.parametrize("name", sorted(BASS_RELEASE_FILES))
def test_bass_release_noise_format(name):
    path = SAMPLES / "bass" / "release" / name
    with wave.open(str(path), "rb") as w:
        p = w.getparams()
    assert (p.nchannels, p.sampwidth, p.framerate) == (1, 3, 44100)
    assert 0.5 < p.nframes / p.framerate < 2.0


def test_bass_release_noises_match_the_notes():
    assert sorted(f.name for f in (SAMPLES / "bass" / "release").glob("*.wav")) == (
        sorted(BASS_FILES)
    )


def test_bass_has_28_written_pitch_notes():
    assert sorted(f.name for f in (SAMPLES / "bass").glob("*.wav")) == sorted(
        BASS_FILES
    )


@pytest.mark.parametrize("name", sorted(DRUM_FILES))
def test_drum_samples_are_flac(name):
    path = SAMPLES / "drums" / name
    assert path.is_file(), path
    assert path.read_bytes()[:4] == b"fLaC"
    info = soundfile.info(str(path))
    assert (info.channels, info.samplerate, info.subtype) == (2, 48000, "PCM_24")


@pytest.mark.parametrize("name", sorted(DRUM_FILES))
def test_drum_samples_start_at_the_attack(name):
    data, rate = soundfile.read(
        str(SAMPLES / "drums" / name), dtype="int32", always_2d=True
    )
    onset_ms = find_onset(abs(data).max(axis=1).tolist()) / rate * 1000
    assert onset_ms <= 3.0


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
        assert name in text


def test_no_windows_metadata_copied():
    assert not [p for p in SAMPLES.rglob("*") if "Zone.Identifier" in p.name]
