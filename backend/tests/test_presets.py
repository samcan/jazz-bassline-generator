import pytest
from app.presets import (
    PRESETS,
    chart_in_key,
    chords_in_key,
    custom_preset,
    get_preset,
    list_presets,
)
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


def test_blues_chart():
    blues = get_preset("blues-f")
    assert blues.name == "Blues"
    # fmt: off
    expected = [
        "F7", "F7", "F7", "F7",
        "Bb7", "Bb7", "F7", "F7",
        "C7", "Bb7", "F7", "F7",
    ]
    # fmt: on
    assert blues.bars == tuple(((symbol, 4),) for symbol in expected)


def test_rhythm_changes_chart():
    rhythm = get_preset("rhythm-bb")
    assert rhythm.name == "Rhythm Changes"
    assert rhythm.default_key == "Bb"
    # fmt: off
    expected = [
        "Bb6 Gm7", "Cm7 F7", "Bb6 G7", "Cm7 F7",
        "Bb6 Bb7", "Eb6 Ebm6", "Dm7 Gm7", "Cm7 F7",

        "Bb6 Gm7", "Cm7 F7", "Bb6 G7", "Cm7 F7",
        "Bb6 Bb7", "Eb6 Ebm6", "Dm7 Gm7", "Bb6",

        "D7", "D7", "G7", "G7",
        "C7", "C7", "F7", "F7",

        "Bb6 Gm7", "Cm7 F7", "Bb6 G7", "Cm7 F7",
        "Bb6 Bb7", "Eb6 Ebm6", "Dm7 Gm7", "Bb6",
    ]
    # fmt: on
    assert [" ".join(symbol for symbol, _ in bar) for bar in rhythm.bars] == expected


@pytest.mark.parametrize("key", ALL_KEYS)
def test_blues_transposes_to_every_key(key):
    bars = chords_in_key(get_preset("blues-f"), key)
    first, _ = bars[0][0]
    assert first.root == note_to_pc(key)
    assert first.quality == "7"
    # IV7 in bar 5
    assert bars[4][0][0].root == (note_to_pc(key) + 5) % 12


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


# --- sections and spelled charts --------------------------------------------


@pytest.mark.parametrize("preset", list_presets(), ids=lambda p: p.id)
def test_sections_are_ordered_and_inside_the_form(preset):
    starts = [start for _, start in preset.sections]
    assert starts[0] == 0
    assert starts == sorted(set(starts))
    assert all(0 <= s < preset.bars_count for s in starts)


def test_rhythm_changes_sections():
    assert get_preset("rhythm-bb").sections == (
        ("A", 0),
        ("A", 8),
        ("B", 16),
        ("A", 24),
    )
    assert get_preset("blues-f").sections == (("", 0),)


@pytest.mark.parametrize("preset", list_presets(), ids=lambda p: p.id)
@pytest.mark.parametrize("key", ALL_KEYS)
def test_chart_matches_transposed_chords(preset, key):
    chart = chart_in_key(preset, key)
    chords = chords_in_key(preset, key)
    assert len(chart) == preset.bars_count
    for chart_bar, chord_bar in zip(chart, chords, strict=True):
        assert [b for _, b in chart_bar] == [b for _, b in chord_bar]
        assert [parse_chord(s) for s, _ in chart_bar] == [c for c, _ in chord_bar]


def test_chart_spelling_examples():
    blues_d = chart_in_key(get_preset("blues-f"), "D")
    assert blues_d[0] == [("D7", 4)]
    assert blues_d[4] == [("G7", 4)]
    assert blues_d[8] == [("A7", 4)]
    rhythm_d = chart_in_key(get_preset("rhythm-bb"), "D")
    assert rhythm_d[:8] == [
        [("D6", 2), ("Bm7", 2)],
        [("Em7", 2), ("A7", 2)],
        [("D6", 2), ("B7", 2)],
        [("Em7", 2), ("A7", 2)],
        [("D6", 2), ("D7", 2)],
        [("G6", 2), ("Gm6", 2)],
        [("F#m7", 2), ("Bm7", 2)],
        [("Em7", 2), ("A7", 2)],
    ]
    assert rhythm_d[16] == [("F#7", 4)]


def test_chart_invalid_key():
    with pytest.raises(ValueError):
        chart_in_key(get_preset("blues-f"), "H")


# --- custom tunes -----------------------------------------------------------------


def test_custom_preset_keeps_chords_as_entered():
    preset = custom_preset([[("Cm7", 2), ("F7", 2)], [("Bb", 4)]], "Eb")
    assert preset.bars == ((("Cm7", 2), ("F7", 2)), (("Bb", 4),))
    assert chart_in_key(preset, "Eb") == [[("Cm7", 2), ("F7", 2)], [("Bb", 4)]]


def test_blanks_carry_on_the_last_chord():
    preset = custom_preset(
        [
            [("Cm7", 2), ("F7", 2)],
            [(None, 4)],
            [(None, 2), ("Bb", 2)],
            [("G7", 2), (None, 2)],
            [(None, 2), (None, 2)],
        ],
        "Bb",
    )
    assert preset.bars == (
        (("Cm7", 2), ("F7", 2)),
        (("F7", 4),),
        (("F7", 2), ("Bb", 2)),
        (("G7", 4),),
        (("G7", 4),),
    )


def test_custom_preset_needs_a_first_chord():
    with pytest.raises(ValueError, match="first bar"):
        custom_preset([[(None, 2), ("F7", 2)]], "F")
