import pytest
from app.theory import (
    CHORD_INTERVALS,
    SCALE_INTERVALS,
    Chord,
    note_to_pc,
    parse_chord,
    pc_to_name,
    transpose,
)


def pcs(*names):
    return tuple(note_to_pc(n) for n in names)


@pytest.mark.parametrize(
    "name,pc",
    [
        ("C", 0),
        ("C#", 1),
        ("Db", 1),
        ("D", 2),
        ("Eb", 3),
        ("E", 4),
        ("F", 5),
        ("F#", 6),
        ("Gb", 6),
        ("G", 7),
        ("Ab", 8),
        ("A", 9),
        ("Bb", 10),
        ("A#", 10),
        ("B", 11),
    ],
)
def test_note_to_pc(name, pc):
    assert note_to_pc(name) == pc


def test_enharmonics_and_wraparound():
    assert note_to_pc("Bb") == note_to_pc("A#")
    assert note_to_pc("Cb") == 11
    assert note_to_pc("B#") == 0


def test_pc_to_name_round_trip():
    for pc in range(12):
        assert note_to_pc(pc_to_name(pc)) == pc
        assert note_to_pc(pc_to_name(pc, prefer_flats=False)) == pc
    assert pc_to_name(10) == "Bb"
    assert pc_to_name(10, prefer_flats=False) == "A#"


@pytest.mark.parametrize("bad", ["H", "", "c", "Bbb", "C##"])
def test_invalid_note(bad):
    with pytest.raises(ValueError):
        note_to_pc(bad)


@pytest.mark.parametrize(
    "symbol,root,quality",
    [
        ("F7", "F", "7"),
        ("Bbmaj7", "Bb", "maj7"),
        ("Gm7", "G", "m7"),
        ("Em7b5", "E", "m7b5"),
        ("C#dim7", "C#", "dim7"),
        ("D7b9", "D", "7b9"),
        ("G7alt", "G", "7alt"),
        ("C6", "C", "6"),
        ("Cm6", "C", "m6"),
        ("G7sus", "G", "sus7"),
        ("A-7", "A", "m7"),
    ],
)
def test_parse_chord(symbol, root, quality):
    chord = parse_chord(symbol)
    assert chord.root == note_to_pc(root)
    assert chord.quality == quality


@pytest.mark.parametrize("bad", ["", "X7", "Cfoo", "7", "Cmaj9", "bb7"])
def test_parse_invalid_chord(bad):
    with pytest.raises(ValueError):
        parse_chord(bad)


@pytest.mark.parametrize(
    "symbol,tones",
    [
        ("Bb7", ("Bb", "D", "F", "Ab")),
        ("Em7b5", ("E", "G", "Bb", "D")),
        ("Fmaj7", ("F", "A", "C", "E")),
        ("Dm7", ("D", "F", "A", "C")),
        ("C6", ("C", "E", "G", "A")),
        ("Cm6", ("C", "Eb", "G", "A")),
        ("C#dim7", ("C#", "E", "G", "Bb")),
        ("G7b9", ("G", "B", "D", "F")),
        ("G7alt", ("G", "B", "Eb", "F")),
        ("G7sus", ("G", "C", "D", "F")),
    ],
)
def test_chord_tones(symbol, tones):
    assert parse_chord(symbol).chord_tones == pcs(*tones)


@pytest.mark.parametrize(
    "symbol,scale",
    [
        ("Cmaj7", ("C", "D", "E", "F", "G", "A", "B")),
        ("G7", ("G", "A", "B", "C", "D", "E", "F")),
        ("Dm7", ("D", "E", "F", "G", "A", "B", "C")),
        ("Bm7b5", ("B", "C", "D", "E", "F", "G", "A")),
        ("Cm6", ("C", "D", "Eb", "F", "G", "A", "B")),
        ("Cdim7", ("C", "D", "Eb", "F", "Gb", "Ab", "A", "B")),
        ("G7b9", ("G", "Ab", "Bb", "B", "C#", "D", "E", "F")),
        ("G7alt", ("G", "Ab", "Bb", "B", "C#", "Eb", "F")),
    ],
)
def test_scales(symbol, scale):
    assert parse_chord(symbol).scale == pcs(*scale)


def test_every_quality_has_tones_and_scale_containing_root():
    assert set(CHORD_INTERVALS) == set(SCALE_INTERVALS)
    for quality in CHORD_INTERVALS:
        chord = Chord(0, quality)
        assert len(chord.chord_tones) == 4
        assert chord.chord_tones[0] == 0
        assert chord.scale[0] == 0


def test_transpose():
    assert transpose(parse_chord("B7"), 2) == parse_chord("C#7")
    assert transpose(parse_chord("C7"), -1) == parse_chord("B7")
    assert transpose(parse_chord("Fmaj7"), 12) == parse_chord("Fmaj7")
    assert transpose(parse_chord("Gm7"), 5).symbol() == "Cm7"


def test_chord_validation():
    with pytest.raises(ValueError):
        Chord(0, "nope")
    with pytest.raises(ValueError):
        Chord(12, "7")
