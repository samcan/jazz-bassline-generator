import wave
from pathlib import Path

import numpy as np
import pytest
import soundfile
from prepare_samples import (
    BASS_FADE_SECONDS,
    BASS_FILES,
    BASS_MAX_SECONDS,
    BASS_RELEASE_FILES,
    BASS_RELEASE_SOURCE_DIR,
    BASS_SOURCE_DIR,
    BASS_WRITTEN_NOTES,
    DRUM_FILES,
    DRUM_SOURCE_DIR,
    LICENSE_FILES,
    MissingSourceError,
    find_onset,
    frame_peaks,
    main,
    prepare,
    shorten,
    trim_flac,
    trim_wav,
    written_note,
)

RATE = 44100


def write_wav(path: Path, samples: list[int], sampwidth=3, channels=1, rate=RATE):
    path.parent.mkdir(parents=True, exist_ok=True)
    data = b"".join(s.to_bytes(sampwidth, "little", signed=True) for s in samples)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(sampwidth)
        w.setframerate(rate)
        w.writeframes(data)


def read_wav(path: Path):
    with wave.open(str(path), "rb") as w:
        p = w.getparams()
        frames = w.readframes(w.getnframes())
    return p, frame_peaks(frames, p.sampwidth, p.nchannels)


def pluck(silence_ms: float, length=2000, amp=4_000_000):
    """Silence (with faint noise) then a decaying signal."""
    pad = int(RATE * silence_ms / 1000)
    noise = [(-1) ** i * 200 for i in range(pad)]
    tone = [int(amp * (0.999**i)) * (-1) ** i for i in range(length)]
    return noise + tone


def test_frame_peaks_and_onset():
    samples = [0, 10, -20, 5001, -100000, 300]
    data = b"".join(s.to_bytes(3, "little", signed=True) for s in samples)
    peaks = frame_peaks(data, 3, 1)
    assert peaks == [0, 10, 20, 5001, 100000, 300]
    assert find_onset(peaks) == 3  # first above 5% of 100000
    assert find_onset([0, 5000, 100000]) == 2  # exactly 5% doesn't count
    assert find_onset([0, 0, 0]) == 0


def test_frame_peaks_stereo_uses_loudest_channel():
    pairs = [(1, -2), (300, 5), (-7, 9)]
    data = b"".join(
        a.to_bytes(2, "little", signed=True) + b.to_bytes(2, "little", signed=True)
        for a, b in pairs
    )
    assert frame_peaks(data, 2, 2) == [2, 300, 9]


def test_frame_peaks_rejects_8_bit():
    with pytest.raises(ValueError):
        frame_peaks(b"\x00\x01", 1, 1)


def test_trim_wav_keeps_2ms_before_attack_and_format(tmp_path):
    src, dst = tmp_path / "in.wav", tmp_path / "out" / "x.wav"
    write_wav(src, pluck(silence_ms=20))
    removed = trim_wav(src, dst)
    assert removed == pytest.approx(18, abs=0.1)
    params, peaks = read_wav(dst)
    assert (params.nchannels, params.sampwidth, params.framerate) == (1, 3, RATE)
    assert find_onset(peaks) == int(RATE * 0.002)  # attack now 2 ms in
    removed_frames = int(RATE * 0.020) - int(RATE * 0.002)
    assert params.nframes == len(pluck(20)) - removed_frames


def test_trim_wav_with_no_leading_silence(tmp_path):
    src, dst = tmp_path / "in.wav", tmp_path / "out.wav"
    write_wav(src, pluck(silence_ms=0))
    assert trim_wav(src, dst) == 0
    assert read_wav(dst)[0].nframes == len(pluck(0))


DRUM_RATE = 48000


def write_flac(path: Path, silence_ms: float, length=1000, rate=DRUM_RATE):
    """Stereo 24-bit FLAC: faint noise, then a decaying hit (louder on the right)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    pad = int(rate * silence_ms / 1000)
    sign = np.where(np.arange(pad + length) % 2, -1, 1)
    left = np.concatenate([np.full(pad, 200), (2_000_000 * 0.999 ** np.arange(length))])
    data = np.stack([left, left * 2], axis=1).astype(np.int64) * sign[:, None] * 256
    soundfile.write(str(path), data.astype(np.int32), rate, subtype="PCM_24")
    return data.astype(np.int32)


def test_trim_flac_keeps_2ms_before_attack_and_samples(tmp_path):
    src, dst = tmp_path / "in.flac", tmp_path / "out" / "x.flac"
    original = write_flac(src, silence_ms=50)
    removed = trim_flac(src, dst)
    assert removed == pytest.approx(48, abs=0.1)
    info = soundfile.info(str(dst))
    assert (info.channels, info.samplerate, info.subtype) == (2, DRUM_RATE, "PCM_24")
    assert dst.read_bytes()[:4] == b"fLaC"
    trimmed, _ = soundfile.read(str(dst), dtype="int32", always_2d=True)
    start = int(DRUM_RATE * 0.050) - int(DRUM_RATE * 0.002)
    assert np.array_equal(trimmed, original[start:])  # lossless, nothing else changed


def test_trim_flac_with_no_leading_silence(tmp_path):
    src, dst = tmp_path / "in.flac", tmp_path / "out.flac"
    write_flac(src, silence_ms=0)
    assert trim_flac(src, dst) == 0
    assert soundfile.info(str(dst)).frames == 1000


def make_assets(root: Path):
    for src in BASS_FILES.values():
        write_wav(root / BASS_SOURCE_DIR / src, pluck(silence_ms=15, length=500))
    for i, src in enumerate(BASS_RELEASE_FILES.values()):
        write_wav(root / BASS_RELEASE_SOURCE_DIR / src, [i, -i, 300 + i])
    for src in DRUM_FILES.values():
        write_flac(root / DRUM_SOURCE_DIR / src, silence_ms=30)
    for src in LICENSE_FILES.values():
        (root / src).write_text("CC0 1.0 Universal\n")


def test_prepare_copies_everything(tmp_path):
    assets, out = tmp_path / "assets", tmp_path / "out"
    make_assets(assets)
    summary = prepare(assets, out)
    assert len(summary) == 28 + 28 + 4 + 2
    for name in BASS_FILES:
        _, peaks = read_wav(out / "bass" / name)
        assert find_onset(peaks) == int(RATE * 0.002)
    for name, src in BASS_RELEASE_FILES.items():
        assert (out / "bass" / "release" / name).read_bytes() == (
            assets / BASS_RELEASE_SOURCE_DIR / src
        ).read_bytes()  # copied unchanged
    for name in DRUM_FILES:
        data, rate = soundfile.read(str(out / "drums" / name), always_2d=True)
        peaks = np.abs(data).max(axis=1).tolist()
        assert find_onset(peaks) == int(rate * 0.002)
    for dst, src in LICENSE_FILES.items():
        assert (out / dst).read_text() == (assets / src).read_text()


def test_prepare_missing_source_writes_nothing(tmp_path):
    assets, out = tmp_path / "assets", tmp_path / "out"
    make_assets(assets)
    (assets / DRUM_SOURCE_DIR / DRUM_FILES["kick.flac"]).unlink()
    with pytest.raises(MissingSourceError, match="mid_kick"):
        prepare(assets, out)
    assert not out.exists()


def test_main_reports_missing_source(tmp_path, capsys):
    assert main(["--assets", str(tmp_path / "nope"), "--out", str(tmp_path / "o")]) == 1
    assert "Missing source file" in capsys.readouterr().err


def test_main_success(tmp_path, capsys):
    assets = tmp_path / "assets"
    make_assets(assets)
    assert main(["--assets", str(assets), "--out", str(tmp_path / "o")]) == 0
    assert "Wrote 62 files" in capsys.readouterr().out


def test_written_note_names_use_flats():
    assert written_note(40) == "E2"
    assert written_note(46) == "Bb2"
    assert written_note(61) == "Db4"
    assert written_note(67) == "G4"


def test_bass_is_darkblack_mf_every_semitone_e2_to_g4():
    # docs/instrument-samples.md, "Bass"
    assert len(BASS_WRITTEN_NOTES) == 28
    assert (BASS_WRITTEN_NOTES[0], BASS_WRITTEN_NOTES[-1]) == ("E2", "G4")
    assert BASS_FILES["E2.wav"] == "darkblack_e2_mf_rr1.wav"
    assert BASS_FILES["Bb2.wav"] == "darkblack_bb2_mf_rr1.wav"
    assert all("#" not in n for n in BASS_FILES)
    assert len(BASS_FILES) == 28
    assert (BASS_MAX_SECONDS, BASS_FADE_SECONDS) == (2.5, 0.2)


def test_bass_release_noises_match_the_notes():
    assert list(BASS_RELEASE_FILES) == list(BASS_FILES)
    assert BASS_RELEASE_FILES["E2.wav"] == "darkblack_e2_rel_rr1.wav"
    assert BASS_RELEASE_FILES["Bb2.wav"] == "darkblack_bb2_rel_rr1.wav"


def test_shorten_cuts_and_fades_out(tmp_path):
    path = tmp_path / "long.wav"
    write_wav(path, [1_000_000] * RATE)  # 1 s at full level
    assert shorten(path, max_seconds=0.5, fade_seconds=0.1) is True
    params, peaks = read_wav(path)
    assert (params.nchannels, params.sampwidth, params.framerate) == (1, 3, RATE)
    assert params.nframes == RATE // 2
    fade = int(RATE * 0.1)
    assert peaks[: RATE // 2 - fade] == [1_000_000] * (RATE // 2 - fade)
    assert peaks[-1] == 0
    middle = peaks[RATE // 2 - fade // 2]
    assert 400_000 < middle < 600_000


def test_shorten_leaves_short_files_alone(tmp_path):
    path = tmp_path / "short.wav"
    write_wav(path, [1000] * 100)
    before = path.read_bytes()
    assert shorten(path, max_seconds=0.5, fade_seconds=0.1) is False
    assert path.read_bytes() == before


def test_drum_files_are_the_chosen_setup():
    # docs/instrument-samples.md, "Drums: chosen setup"
    assert DRUM_FILES == {
        "ride.flac": "ride/mid_ride_ride_vl2_rr1.flac",
        "ride-skip.flac": "ride/mid_ride_ride_vl1_rr1.flac",
        "hihat.flac": "hh/mid_hh_pedal_vl2_rr1.flac",
        "kick.flac": "kick/mid_kick_snoff_vl1_rr1.flac",
    }
