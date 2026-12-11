import pytest
from app.presets import PRESETS, chords_in_key, get_preset, list_presets
from app.theory import FLAT_NAMES, note_to_pc, parse_chord

ALL_KEYS = FLAT_NAMES


@pytest.mark.parametrize("preset", list_presets(), ids=lambda p: p.id)
def test_every_symbol_parses(preset):
    for bar in preset.bars:
        for symbol, _ in bar:
            parse_chord(symbol)


@pytest.mark.parametrize("preset", list_presets(), ids=lambda p: p.id)
def test_bars_sum_to_four_beats(preset):
    for i, bar in enumerate(preset.bars):
        assert sum(beats for _, beats in bar) == 4, f"bar {i + 1}"


def test_form_lengths():
    assert get_preset("blues-f").bars_count == 12
    assert get_preset("rhythm-bb").bars_count == 32


def test_ids_unique_and_lookup():
    ids = [p.id for p in list_presets()]
    assert len(ids) == len(set(ids)) == len(PRESETS)
    with pytest.raises(KeyError):
        get_preset("nope")


@pytest.mark.parametrize("key", ALL_KEYS)
def test_blues_transposes_to_every_key(key):
    bars = chords_in_key(get_preset("blues-f"), key)
    first, _ = bars[0][0]
    assert first.root == note_to_pc(key)
    assert first.quality == "7"
    # IV7 in bar 2
    assert bars[1][0][0].root == (note_to_pc(key) + 5) % 12


@pytest.mark.parametrize("key", ALL_KEYS)
def test_rhythm_changes_transposes_to_every_key(key):
    bars = chords_in_key(get_preset("rhythm-bb"), key)
    first, beats = bars[0][0]
    assert first.root == note_to_pc(key)
    assert first.quality in ("6", "maj7")
    assert beats == 2


def test_specific_transpositions():
    blues_bb = chords_in_key(get_preset("blues-f"), "Bb")
    assert blues_bb[0][0][0] == parse_chord("Bb7")
    rhythm_f = chords_in_key(get_preset("rhythm-bb"), "F")
    assert rhythm_f[0][0][0] == parse_chord("F6")
    # Bridge starts on III7 (A7 in F)
    assert rhythm_f[16][0][0] == parse_chord("A7")


def test_default_key_is_identity():
    for preset in list_presets():
        bars = chords_in_key(preset, preset.default_key)
        for bar, raw in zip(bars, preset.bars, strict=True):
            assert [c for c, _ in bar] == [parse_chord(s) for s, _ in raw]


def test_invalid_key():
    with pytest.raises(ValueError):
        chords_in_key(get_preset("blues-f"), "H")
