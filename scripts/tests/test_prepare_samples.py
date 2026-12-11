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
    ENCODINGS,
    LICENSE_FILES,
    OGG_SERIAL,
    MissingSourceError,
    clear_audio,
    encode,
    fade_to_length,
    find_onset,
    frame_peaks,
    main,
    ogg_crc,
    prepare,
    read_audio,
    set_ogg_serial,
    trim_start,
    written_note,
)

BASS_RATE = 44100
DRUM_RATE = 48000


def hit(rate: int, silence_ms: float, seconds=0.5, channels=1) -> np.ndarray:
    """Faint noise, then a decaying 220 Hz tone, as float (frames, channels)."""
    pad = int(rate * silence_ms / 1000)
    t = np.arange(int(rate * seconds)) / rate
    tone = 0.5 * np.sin(2 * np.pi * 220 * t) * np.exp(-t * 4)
    mono = np.concatenate([np.full(pad, 1e-4) * (-1) ** np.arange(pad), tone])
    return np.stack([mono * (1 + c) / channels for c in range(channels)], axis=1)


def write_source(path: Path, data: np.ndarray, rate: int, subtype="PCM_24"):
    path.parent.mkdir(parents=True, exist_ok=True)
    soundfile.write(str(path), data, rate, subtype=subtype)


def onset_ms(data: np.ndarray, rate: int) -> float:
    return find_onset(frame_peaks(data)) / rate * 1000


# --- helpers -----------------------------------------------------------------


def test_find_onset():
    assert find_onset([0, 10, 20, 5001, 100000, 300]) == 3  # first above 5%
    assert find_onset([0, 5000, 100000]) == 2  # exactly 5% doesn't count
    assert find_onset([0, 0, 0]) == 0
    assert find_onset([]) == 0


def test_frame_peaks_uses_loudest_channel():
    data = np.array([[0.1, -0.2], [0.3, 0.05], [-0.7, 0.9]])
    assert frame_peaks(data).tolist() == [0.2, 0.3, 0.9]


def test_trim_start_keeps_2ms_before_attack():
    data = hit(BASS_RATE, silence_ms=20)
    trimmed, removed = trim_start(data, BASS_RATE)
    assert removed == pytest.approx(18, abs=0.1)
    assert find_onset(frame_peaks(trimmed)) == int(BASS_RATE * 0.002)
    assert len(trimmed) == len(data) - round(removed * BASS_RATE / 1000)


def test_trim_start_with_no_leading_silence():
    data = hit(BASS_RATE, silence_ms=0)
    trimmed, removed = trim_start(data, BASS_RATE)
    assert removed == 0
    assert len(trimmed) == len(data)


def test_fade_to_length_cuts_and_fades_out():
    data = np.full((BASS_RATE, 1), 0.5)  # 1 s at a steady level
    out = fade_to_length(data, BASS_RATE, max_seconds=0.5, fade_seconds=0.1)
    assert len(out) == BASS_RATE // 2
    fade = int(BASS_RATE * 0.1)
    assert np.all(out[: BASS_RATE // 2 - fade] == 0.5)
    assert out[-1, 0] == 0
    assert 0.2 < out[BASS_RATE // 2 - fade // 2, 0] < 0.3
    assert np.all(data == 0.5)  # the input is not changed


def test_fade_to_length_leaves_short_audio_alone():
    data = np.full((100, 1), 0.5)
    assert fade_to_length(data, BASS_RATE, 0.5, 0.1) is data


# --- encoding ----------------------------------------------------------------


def test_encodings_are_mp3_vbr_and_vorbis():
    # docs/instrument-samples.md, "Encoding"
    assert ENCODINGS == {
        "mp3": {
            "format": "MP3",
            "subtype": "MPEG_LAYER_III",
            "bitrate_mode": "VARIABLE",
            "compression_level": 0.2,
        },
        "ogg": {"format": "OGG", "subtype": "VORBIS", "compression_level": 0.3},
    }


@pytest.mark.parametrize(
    "rate,channels", [(BASS_RATE, 1), (DRUM_RATE, 2)], ids=["bass", "drums"]
)
def test_encode_keeps_format_length_and_timing(tmp_path, rate, channels):
    data, _ = trim_start(hit(rate, silence_ms=30, channels=channels), rate)
    paths = encode(data, rate, tmp_path / "out" / "x")
    assert [p.name for p in paths] == ["x.mp3", "x.ogg"]
    head = paths[0].read_bytes()
    assert head[:3] == b"ID3" or head[:2] in (b"\xff\xfb", b"\xff\xf3")
    assert paths[1].read_bytes()[:4] == b"OggS"
    for p in paths:
        decoded, decoded_rate = read_audio(p)
        assert (decoded_rate, decoded.shape[1]) == (rate, channels), p.name
        assert len(decoded) == len(data), p.name  # no padding added or lost
        assert abs(onset_ms(decoded, rate) - 2.0) <= 1.0, p.name  # still on time


def ogg_pages(data: bytes):
    """(serial, stored checksum, page bytes with the checksum zeroed) per page."""
    pos = 0
    while pos < len(data):
        nsegs = data[pos + 26]
        size = 27 + nsegs + sum(data[pos + 27 : pos + 27 + nsegs])
        page = bytearray(data[pos : pos + size])
        serial = int.from_bytes(page[14:18], "little")
        crc = int.from_bytes(page[22:26], "little")
        page[22:26] = bytes(4)
        yield serial, crc, bytes(page)
        pos += size


def test_ogg_crc_matches_libogg(tmp_path):
    path = tmp_path / "x.ogg"
    data = hit(BASS_RATE, 5)
    soundfile.write(str(path), data, BASS_RATE, format="OGG", subtype="VORBIS")
    pages = list(ogg_pages(path.read_bytes()))
    assert len(pages) >= 3
    for _, crc, page in pages:
        assert ogg_crc(page) == crc


def test_set_ogg_serial_makes_encoding_repeatable(tmp_path):
    data = hit(BASS_RATE, 5)
    a, b = (
        encode(data, BASS_RATE, tmp_path / "a"),
        encode(data, BASS_RATE, tmp_path / "b"),
    )
    assert a[0].read_bytes() == b[0].read_bytes()  # mp3
    assert a[1].read_bytes() == b[1].read_bytes()  # ogg
    for serial, crc, page in ogg_pages(a[1].read_bytes()):
        assert serial == OGG_SERIAL
        assert ogg_crc(page) == crc
    assert len(read_audio(a[1])[0]) == len(data)


def test_set_ogg_serial_rejects_non_ogg(tmp_path):
    path = tmp_path / "x.ogg"
    path.write_bytes(b"not an ogg file at all, just some bytes......")
    with pytest.raises(ValueError, match="no Ogg page"):
        set_ogg_serial(path)


# --- prepare -----------------------------------------------------------------


def make_assets(root: Path):
    for src in BASS_FILES.values():
        write_source(
            root / BASS_SOURCE_DIR / src, hit(BASS_RATE, 15, seconds=3), BASS_RATE
        )
    for src in BASS_RELEASE_FILES.values():
        noise = np.random.default_rng(1).uniform(-0.1, 0.1, (BASS_RATE // 4, 1))
        write_source(root / BASS_RELEASE_SOURCE_DIR / src, noise, BASS_RATE)
    for src in DRUM_FILES.values():
        write_source(
            root / DRUM_SOURCE_DIR / src,
            hit(DRUM_RATE, 30, channels=2),
            DRUM_RATE,
        )
    for src in LICENSE_FILES.values():
        (root / src).write_text("CC0 1.0 Universal\n")


@pytest.fixture(scope="module")
def prepared(tmp_path_factory):
    root = tmp_path_factory.mktemp("prep")
    assets, out = root / "assets", root / "out"
    make_assets(assets)
    (out / "bass").mkdir(parents=True)
    (out / "bass" / "E2.wav").write_bytes(b"old")  # left from an earlier run
    return assets, out, prepare(assets, out)


def test_prepare_writes_mp3_and_ogg_for_every_sample(prepared):
    _, out, summary = prepared
    assert len(summary) == 28 + 28 + 4 + 2
    stems = (
        [out / "bass" / n for n in BASS_FILES]
        + [out / "bass" / "release" / n for n in BASS_RELEASE_FILES]
        + [out / "drums" / n for n in DRUM_FILES]
    )
    for stem in stems:
        for ext in ENCODINGS:
            assert stem.with_name(f"{stem.name}.{ext}").is_file()


def test_prepare_removes_old_audio_files(prepared):
    _, out, _ = prepared
    audio = {p.suffix for p in out.rglob("*") if p.is_file()} - {""}
    assert audio == {".mp3", ".ogg"}


def test_prepare_trims_and_shortens_bass_notes(prepared):
    _, out, _ = prepared
    for ext in ENCODINGS:
        data, rate = read_audio(out / "bass" / f"E2.{ext}")
        assert len(data) == int(rate * BASS_MAX_SECONDS)
        assert abs(onset_ms(data, rate) - 2.0) <= 1.0
        assert np.abs(data[-50:]).max() < 0.01  # faded out


def test_prepare_trims_drums(prepared):
    _, out, _ = prepared
    for name in DRUM_FILES:
        for ext in ENCODINGS:
            data, rate = read_audio(out / "drums" / f"{name}.{ext}")
            assert (rate, data.shape[1]) == (DRUM_RATE, 2)
            assert abs(onset_ms(data, rate) - 2.0) <= 1.0


def test_prepare_keeps_release_noises_whole(prepared):
    _, out, _ = prepared
    for ext in ENCODINGS:
        data, rate = read_audio(out / "bass" / "release" / f"E2.{ext}")
        assert (rate, len(data)) == (BASS_RATE, BASS_RATE // 4)


def test_prepare_copies_licenses(prepared):
    assets, out, _ = prepared
    for dst, src in LICENSE_FILES.items():
        assert (out / dst).read_text() == (assets / src).read_text()


def test_clear_audio_keeps_other_files(tmp_path):
    (tmp_path / "drums").mkdir()
    for name in ("a.wav", "b.flac", "c.mp3", "d.ogg", "LICENSE", "notes.md"):
        (tmp_path / "drums" / name).write_text("x")
    clear_audio(tmp_path)
    assert sorted(p.name for p in (tmp_path / "drums").iterdir()) == [
        "LICENSE",
        "notes.md",
    ]


def test_prepare_missing_source_writes_nothing(tmp_path):
    assets, out = tmp_path / "assets", tmp_path / "out"
    make_assets(assets)
    (assets / DRUM_SOURCE_DIR / DRUM_FILES["kick"]).unlink()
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
    assert "Wrote 60 samples as mp3 and ogg, and 2 licenses" in capsys.readouterr().out


# --- what the app uses -------------------------------------------------------


def test_written_note_names_use_flats():
    assert written_note(40) == "E2"
    assert written_note(46) == "Bb2"
    assert written_note(61) == "Db4"
    assert written_note(67) == "G4"


def test_bass_is_darkblack_mf_every_semitone_e2_to_g4():
    # docs/instrument-samples.md, "Bass"
    assert len(BASS_WRITTEN_NOTES) == 28
    assert (BASS_WRITTEN_NOTES[0], BASS_WRITTEN_NOTES[-1]) == ("E2", "G4")
    assert BASS_FILES["E2"] == "darkblack_e2_mf_rr1.wav"
    assert BASS_FILES["Bb2"] == "darkblack_bb2_mf_rr1.wav"
    assert all("#" not in n for n in BASS_FILES)
    assert len(BASS_FILES) == 28
    assert (BASS_MAX_SECONDS, BASS_FADE_SECONDS) == (2.5, 0.2)


def test_bass_release_noises_match_the_notes():
    assert list(BASS_RELEASE_FILES) == list(BASS_FILES)
    assert BASS_RELEASE_FILES["E2"] == "darkblack_e2_rel_rr1.wav"
    assert BASS_RELEASE_FILES["Bb2"] == "darkblack_bb2_rel_rr1.wav"


def test_drum_files_are_the_chosen_setup():
    # docs/instrument-samples.md, "Drums: chosen setup"
    assert DRUM_FILES == {
        "ride": "ride/mid_ride_ride_vl2_rr1.flac",
        "ride-skip": "ride/mid_ride_ride_vl1_rr1.flac",
        "hihat": "hh/mid_hh_pedal_vl2_rr1.flac",
        "kick": "kick/mid_kick_snoff_vl1_rr1.flac",
    }
