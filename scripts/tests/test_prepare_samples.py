from pathlib import Path

import numpy as np
import pytest
import soundfile
from prepare_samples import (
    BASS_FADE_SECONDS,
    BASS_FILES,
    BASS_LEVEL_DB,
    BASS_MAX_SECONDS,
    BASS_SOUNDING_MIDI,
    BASS_SOURCE_DIR,
    BASS_TAKES,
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
    level_db,
    main,
    ogg_crc,
    prepare,
    read_audio,
    set_level,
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


def sine(freq: float, amplitude=0.5) -> np.ndarray:
    t = np.arange(BASS_RATE) / BASS_RATE
    return amplitude * np.sin(2 * np.pi * freq * t)[:, None]


def test_level_db_weighs_frequencies_like_the_ear():
    # A half-scale sine has an RMS level of -9.03 dB.
    assert level_db(sine(400), BASS_RATE) == pytest.approx(-9.0, abs=0.3)
    assert level_db(sine(38), BASS_RATE) == pytest.approx(-15.0, abs=0.3)  # -6 dB
    assert level_db(sine(10_000), BASS_RATE) == pytest.approx(-5.0, abs=0.3)  # +4 dB


def test_level_db_ignores_the_tail():
    data = sine(400)
    louder_tail = data.copy()
    louder_tail[BASS_RATE // 2 :] *= 2
    assert level_db(louder_tail, BASS_RATE) == level_db(data, BASS_RATE)


def test_set_level_makes_notes_equally_loud():
    quiet, loud = sine(100, 0.05), sine(400, 0.5)
    for data in (quiet, loud):
        out, gain = set_level(data, BASS_RATE, -20)
        assert level_db(out, BASS_RATE) == pytest.approx(-20)
        assert np.allclose(out, data * 10 ** (gain / 20))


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
    (out / "bass" / "release").mkdir(parents=True)
    for old in ("E2.wav", "release/E2.wav"):  # left from an earlier run
        (out / "bass" / old).write_bytes(b"old")
    return assets, out, prepare(assets, out)


def test_prepare_writes_mp3_and_ogg_for_every_sample(prepared):
    _, out, summary = prepared
    assert len(summary) == 40 + 4 + 2
    stems = [
        *(out / "bass" / n for n in BASS_FILES),
        *(out / "drums" / n for n in DRUM_FILES),
    ]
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
        data, rate = read_audio(out / "bass" / "rr1" / f"Eb2.{ext}")
        assert len(data) == int(rate * BASS_MAX_SECONDS)
        assert abs(onset_ms(data, rate) - 2.0) <= 1.0
        assert np.abs(data[-50:]).max() < 0.01  # faded out


def test_prepare_evens_out_bass_notes(prepared):
    _, out, _ = prepared
    for ext in ENCODINGS:
        data, rate = read_audio(out / "bass" / "rr1" / f"Eb2.{ext}")
        assert level_db(data, rate) == pytest.approx(BASS_LEVEL_DB, abs=0.3)


def test_prepare_trims_drums(prepared):
    _, out, _ = prepared
    for name in DRUM_FILES:
        for ext in ENCODINGS:
            data, rate = read_audio(out / "drums" / f"{name}.{ext}")
            assert (rate, data.shape[1]) == (DRUM_RATE, 2)
            assert abs(onset_ms(data, rate) - 2.0) <= 1.0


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
    assert "Wrote 44 samples as mp3 and ogg, and 2 licenses" in capsys.readouterr().out


# --- what the app uses -------------------------------------------------------


def test_written_note_names_use_flats():
    assert written_note(40) == "E2"
    assert written_note(46) == "Bb2"
    assert written_note(61) == "Db4"
    assert written_note(67) == "G4"


def test_bass_is_meatbass_medium_with_four_takes():
    # docs/instrument-samples.md, "Bass"
    assert BASS_TAKES == (1, 2, 3, 4)
    assert len(BASS_FILES) == 40
    assert BASS_FILES["rr1/Eb2"] == "eb1_vl3_rr1.wav"
    assert BASS_FILES["rr4/Gb4"] == "gb3_vl3_rr4.wav"
    assert all("#" not in n for n in BASS_FILES)
    assert (BASS_MAX_SECONDS, BASS_FADE_SECONDS) == (2.5, 0.2)


def test_every_walking_note_is_within_a_semitone_of_a_sample():
    for midi in range(28, 56):
        assert min(abs(midi - s) for s in BASS_SOUNDING_MIDI) <= 1


def test_drum_files_are_the_chosen_setup():
    # docs/instrument-samples.md, "Drums: chosen setup"
    assert DRUM_FILES == {
        "ride": "ride/mid_ride_ride_vl2_rr1.flac",
        "ride-skip": "ride/mid_ride_ride_vl1_rr1.flac",
        "hihat": "hh/mid_hh_pedal_vl2_rr1.flac",
        "kick": "kick/mid_kick_snoff_vl1_rr1.flac",
    }
