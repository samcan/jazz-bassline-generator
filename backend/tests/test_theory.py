import pytest
from app.theory import (
    CHORD_INTERVALS,
    FLAT_NAMES,
    QUALITY_ALIASES,
    SCALE_INTERVALS,
    Chord,
    note_to_pc,
    parse_chord,
    pc_to_name,
    spell_chord,
    spell_note,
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
        ("C", "C", "maj"),
        ("Bb", "Bb", "maj"),
        ("Cmaj", "C", "maj"),
        ("F#m", "F#", "m"),
        ("Cmin", "C", "m"),
        ("C-", "C", "m"),
        ("Cm(maj7)", "C", "m(maj7)"),
        ("CmMaj7", "C", "m(maj7)"),
        ("Ebmaj9", "Eb", "maj9"),
        ("C9", "C", "9"),
        ("C13", "C", "13"),
        ("Am9", "A", "m9"),
    ],
)
def test_parse_chord(symbol, root, quality):
    chord = parse_chord(symbol)
    assert chord.root == note_to_pc(root)
    assert chord.quality == quality


@pytest.mark.parametrize("bad", ["", "X7", "Cfoo", "7", "C11", "C/E", "bb7"])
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
        # A triad's fourth tone is its 6th; a 9 or 13 chord leaves out the extensions.
        ("C", ("C", "E", "G", "A")),
        ("Cm", ("C", "Eb", "G", "A")),
        ("Cm(maj7)", ("C", "Eb", "G", "B")),
        ("Cmaj9", ("C", "E", "G", "B")),
        ("C9", ("C", "E", "G", "Bb")),
        ("C13", ("C", "E", "G", "Bb")),
        ("Cm9", ("C", "Eb", "G", "Bb")),
    ],
)
def test_chord_tones(symbol, tones):
    assert parse_chord(symbol).chord_tones == pcs(*tones)


@pytest.mark.parametrize(
    "symbol,notes",
    [
        ("C", ("C", "E", "G")),
        ("Cm", ("C", "Eb", "G")),
        ("C6", ("C", "E", "G", "A")),
        ("C7", ("C", "E", "G", "Bb")),
        ("Cm(maj7)", ("C", "Eb", "G", "B")),
        ("Cmaj9", ("C", "E", "G", "B", "D")),
        ("C9", ("C", "E", "G", "Bb", "D")),
        ("C13", ("C", "E", "G", "Bb", "D", "A")),
        ("Bb13", ("Bb", "D", "F", "Ab", "C", "G")),
        ("Cm9", ("C", "Eb", "G", "Bb", "D")),
        ("C7b9", ("C", "E", "G", "Bb", "Db")),
        ("C7alt", ("C", "E", "G#", "Bb", "Db", "D#", "Gb")),
    ],
)
def test_notes_include_the_extensions(symbol, notes):
    assert parse_chord(symbol).notes == pcs(*notes)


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
        assert set(chord.notes) | set(chord.chord_tones) <= set(chord.scale)


def test_every_quality_can_be_typed():
    """Its own name is a suffix, so `symbol()` parses back to the same chord."""
    assert set(QUALITY_ALIASES.values()) == set(CHORD_INTERVALS)
    for quality in CHORD_INTERVALS:
        chord = Chord(10, quality)
        assert parse_chord(chord.symbol()) == chord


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


# --- spelling -------------------------------------------------------------


@pytest.mark.parametrize(
    "symbol,from_key,to_key,expected",
    [
        ("D7", "Bb", "D", "F#7"),  # rhythm-changes bridge in D
        ("Bb7", "F", "Db", "Gb7"),  # blues IV7 in Db
        ("Edim7", "Bb", "G", "C#dim7"),  # rhythm changes #IVdim7 in G
        ("Bdim7", "F", "C", "F#dim7"),  # blues #IVdim7 in C
        ("Eb7", "Bb", "E", "A7"),
        ("Edim7", "Bb", "E", "A#dim7"),
        ("Am7", "F", "Bb", "Dm7"),
        ("Cm7", "F", "F", "Cm7"),  # same key is unchanged
        ("Bb6", "Bb", "Eb", "Eb6"),
        ("Bb", "Bb", "Eb", "Eb"),
        ("Gm(maj7)", "Bb", "C", "Am(maj7)"),
    ],
)
def test_spell_chord(symbol, from_key, to_key, expected):
    assert spell_chord(symbol, from_key, to_key) == expected


def test_awkward_spellings_fall_back_to_enharmonics():
    # IV7 of Bb is Eb7; in Gb that degree would be Cb7, written as B7.
    assert spell_chord("Eb7", "Bb", "Gb") == "B7"
    # A note needing a double accidental falls back too.
    assert spell_note("E", "Bb", "Gb") == "C"
    assert spell_note("Bb", "C", "F#") == "E"


@pytest.mark.parametrize("to_key", FLAT_NAMES)
@pytest.mark.parametrize("from_key", ["F", "Bb", "C"])
def test_spelling_is_simple_and_correct_in_every_key(from_key, to_key):
    shift = note_to_pc(to_key) - note_to_pc(from_key)
    for quality in ("7", "m7", "dim7", "maj7", "6"):
        for root_pc in range(12):
            original = pc_to_name(root_pc) + quality
            spelled = spell_chord(original, from_key, to_key)
            root = spelled[: len(spelled) - len(quality)]
            assert root not in {"Cb", "Fb", "E#", "B#"}
            assert len(root) <= 2 and not root.endswith(("bb", "##"))
            assert parse_chord(spelled) == transpose(parse_chord(original), shift)


def test_flat_keys_use_flats_for_tonic_area():
    assert spell_chord("Bb6", "Bb", "Db") == "Db6"
    assert spell_chord("F7", "F", "Ab") == "Ab7"
    assert spell_chord("F7", "F", "B") == "B7"
    assert spell_chord("C7", "F", "B") == "F#7"


def test_spell_chord_rejects_bad_input():
    with pytest.raises(ValueError):
        spell_chord("Hm7", "F", "C")
    with pytest.raises(ValueError):
        spell_chord("Cfoo", "F", "C")
    with pytest.raises(ValueError):
        spell_note("C7", "F", "C")
