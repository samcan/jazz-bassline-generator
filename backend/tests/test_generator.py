import itertools
import random
from collections import Counter

import pytest
from app.generator import (
    BOOGIE,
    BOOGIE_BACK,
    COMFORTABLE_HIGH,
    ENDINGS,
    HIGH,
    LOW,
    MAX_LEAP,
    OPENING,
    PATTERNS,
    _candidates,
    _compose,
    _ending_bar,
    _ending_first_half,
    _ending_second_half,
    _finish_boogie,
    _lead_in,
    _octaves,
    _spans,
    _start_boogie,
    _walk_bar,
    generate,
)
from app.presets import custom_preset, get_preset, list_presets
from app.theory import FLAT_NAMES, QUALITIES, Chord, note_to_pc, parse_chord

PRESET_IDS = [p.id for p in list_presets()]
SEEDS = range(15)
CASES = list(itertools.product(PRESET_IDS, FLAT_NAMES, SEEDS))


def lines(preset_id, key, seed, choruses=2):
    preset = get_preset(preset_id)
    return preset, generate(preset, key, choruses=choruses, seed=seed)


def is_approach(approach: int, target: int) -> bool:
    """A half or whole step above or below."""
    return abs(approach - target) in (1, 2)


def leads_to(last: int, target: int) -> bool:
    """Beat 4 of a pattern: a step from the next note, or its 5th."""
    return is_approach(last, target) or last - target in (-5, 7)


def leads_into(chord, note: int, target: int) -> bool:
    """Beat 2 of a two-beat span: a chord tone, or a step from the next target."""
    return note % 12 in chord.chord_tones or abs(note - target) in (1, 2)


@pytest.mark.parametrize("preset_id", PRESET_IDS)
@pytest.mark.parametrize("choruses", [1, 2, 16])
def test_note_count_and_sequence(preset_id, choruses):
    preset, notes = lines(preset_id, "C", 1, choruses)
    assert len(notes) == choruses * preset.bars_count * 4
    expected = [
        (c, b, beat)
        for c in range(choruses)
        for b in range(preset.bars_count)
        for beat in range(4)
    ]
    assert [(n.chorus, n.bar, n.beat) for n in notes] == expected
    assert all(n.duration_beats == 1 for n in notes)


@pytest.mark.parametrize("preset_id,key,seed", CASES)
def test_line_rules(preset_id, key, seed):
    preset, notes = lines(preset_id, key, seed)
    midis = [n.midi for n in notes]

    # Range
    assert all(LOW <= m <= HIGH for m in midis)

    # No leaps bigger than an octave
    for a, b in itertools.pairwise(midis):
        assert abs(a - b) <= MAX_LEAP

    # No repeated note across a bar line
    for i in range(3, len(midis) - 1, 4):
        assert midis[i] != midis[i + 1]

    # Every span starts on its root, except in a boogie or when a chord repeats
    played = _compose(preset, key, 2, seed)
    for before, this in itertools.pairwise(played):
        chord = this.span.chord
        if this.pattern == BOOGIE_BACK.name:
            continue
        start = this.notes[0] % 12
        if before.span.chord == chord and this.span.bar != 0:
            assert start in (chord.root, chord.third, chord.fifth)
        else:
            assert start == chord.root


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_each_chorus_starts_on_root(preset_id):
    preset = get_preset(preset_id)
    first_chord = _spans(preset, "Eb", 1)[0].chord
    notes = generate(preset, "Eb", choruses=4, seed=3)
    for c in range(4):
        start = next(n for n in notes if n.chorus == c)
        assert start.midi % 12 == first_chord.root


def test_two_beat_spans_lead_into_the_next():
    preset = get_preset("rhythm-bb")
    notes = generate(preset, "Bb", choruses=1, seed=7)
    spans = _spans(preset, "Bb", 1)
    idx = 0
    checked = 0
    for span in spans:
        if span.beats == 2 and idx + 2 < len(notes):
            target, approach, nxt = notes[idx], notes[idx + 1], notes[idx + 2]
            assert target.midi % 12 in span.chord.chord_tones
            assert approach.midi != target.midi
            assert leads_into(span.chord, approach.midi, nxt.midi)
            checked += 1
        idx += span.beats
    assert checked > 10


def test_deterministic_with_seed():
    preset = get_preset("blues-f")
    assert generate(preset, "F", 3, seed=42) == generate(preset, "F", 3, seed=42)


def test_variety():
    preset = get_preset("blues-f")
    notes = generate(preset, "F", 2, seed=42)
    chorus0 = [n.midi for n in notes if n.chorus == 0]
    chorus1 = [n.midi for n in notes if n.chorus == 1]
    assert chorus0 != chorus1
    other = generate(preset, "F", 2, seed=43)
    assert [n.midi for n in notes] != [n.midi for n in other]


def test_line_moves_mostly_stepwise():
    """A walking line should mostly move by small intervals."""
    preset = get_preset("rhythm-bb")
    notes = generate(preset, "Bb", 4, seed=11)
    midis = [n.midi for n in notes]
    steps = [abs(a - b) for a, b in itertools.pairwise(midis)]
    assert sum(s <= 5 for s in steps) / len(steps) >= 0.75


def test_transposed_line_starts_in_key():
    notes = generate(get_preset("blues-f"), "Bb", 1, seed=0)
    assert notes[0].midi % 12 == 10


def test_invalid_choruses():
    with pytest.raises(ValueError):
        generate(get_preset("blues-f"), "F", 0)


def rate(flags):
    flags = list(flags)
    return sum(flags) / len(flags)


# --- Range and looping ---


@pytest.mark.parametrize("preset_id,key,seed", CASES)
def test_line_leads_back_to_its_opening_note(preset_id, key, seed):
    """Loop mode plays single choruses back to back, so the seam must be smooth."""
    _, notes = lines(preset_id, key, seed, choruses=1)
    assert leads_to(notes[-1].midi, notes[0].midi)


@pytest.mark.parametrize("preset_id", PRESET_IDS)
@pytest.mark.parametrize("key", FLAT_NAMES)
def test_every_seed_opens_on_the_same_note(preset_id, key):
    assert len({lines(preset_id, key, seed, 1)[1][0].midi for seed in SEEDS}) == 1


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_choruses_use_the_range(preset_id):
    high, wide = [], []
    for seed in range(120):
        _, notes = lines(preset_id, FLAT_NAMES[seed % 12], seed)
        for chorus in (0, 1):
            midis = [n.midi for n in notes if n.chorus == chorus]
            wide.append(max(midis) - min(midis) >= 12)
        high += [n.midi > COMFORTABLE_HIGH for n in notes]
    assert rate(wide) >= 0.95
    assert rate(high) <= 0.02


# --- One chord in the bar: named patterns ---


def pitches(text):
    """'F2 Ab2' -> [41, 44]"""
    return [note_to_pc(t[:-1]) + 12 * (int(t[-1]) + 1) for t in text.split()]


def ways(symbol, start, next_root):
    """{(pattern name, notes, next note)} for a bar from `start` to `next_root`."""
    chord = parse_chord(symbol)
    targets = _octaves(note_to_pc(next_root))
    found = _candidates(chord, pitches(start)[0], targets)
    return {(c.name, tuple(c.notes), c.target) for c in found}


@pytest.mark.parametrize(
    "symbol,bar,target,name",
    [
        # The owner's examples
        ("F7", "F2 G2 Ab2 A2", "Bb2", "walk up"),
        ("Bb7", "Bb1 C2 D2 E2", "F2", "walk up to the 5th"),
        ("F7", "F2 Eb2 D2 Db2", "C2", "walk down to the 5th"),
        ("Gm7", "G1 A1 Bb1 B1", "C2", "walk up"),
        ("C7", "C2 D2 D#2 E2", "F2", "walk up"),
        ("F7", "F1 A1 C2 Eb2", "F2", "arpeggio"),
        ("F7", "F2 G2 A2 C3", "F3", "scalar"),
        ("F7", "F2 G2 A2 C3", "Bb2", "scalar"),
        ("F7", "F2 Eb2 D2 C2", "F2", "scale down"),
        ("F7", "F2 Eb2 D2 C2", "Bb1", "scale down"),
        ("C7", "C2 E2 G2 A2", "Bb2", "triad"),
        ("Bb6", "Bb1 D2 F2 Eb2", "D2", "triad"),
    ],
)
def test_owner_examples(symbol, bar, target, name):
    start, next_root = bar.split()[0], target[:-1]
    notes, landing = tuple(pitches(bar)), pitches(target)[0]
    assert (name, notes, landing) in ways(symbol, start, next_root)


@pytest.mark.parametrize(
    "name,ending", [("enclosure", "C3 A2"), ("double chromatic", "Ab2 A2")]
)
def test_endings_close_in_on_the_target(name, ending):
    endings = {
        notes[2:]
        for found, notes, target in ways("F7", "F2", "Bb")
        if found == name and target == pitches("Bb2")[0]
    }
    assert tuple(pitches(ending)) in endings


def test_closing_in_patterns_put_a_chord_tone_on_beat_two():
    chord = parse_chord("F7")
    for next_root in FLAT_NAMES:
        for name, notes, _ in ways("F7", "F2", next_root):
            if name in ("enclosure", "double chromatic"):
                assert notes[1] % 12 in chord.chord_tones


def test_boogie():
    f7 = parse_chord("F7")
    (first,) = _start_boogie(f7, pitches("F1")[0])
    assert first.notes == pitches("F1 A1 C2 D2")
    (second, *_) = _finish_boogie(f7, first.target, _octaves(note_to_pc("Bb")))
    assert second.notes == pitches("Eb2 D2 C2 A1")
    assert second.target == pitches("Bb1")[0]


def bars(preset_id, seeds=range(100)):
    """(this bar, the span after it, its first note) for every four-beat bar."""
    preset = get_preset(preset_id)
    for seed in seeds:
        played = _compose(preset, FLAT_NAMES[seed % 12], 2, seed)
        for this, after in itertools.pairwise(played):
            if this.span.beats == 4:
                yield this, after


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_every_bar_is_a_pattern_that_leads_on(preset_id):
    names = {p.name for p in (*PATTERNS, BOOGIE, BOOGIE_BACK)}
    names |= {"triad", "enclosure", "double chromatic"}
    for this, after in bars(preset_id):
        assert this.pattern in names
        if this.pattern != BOOGIE_BACK.name:  # it ends on the 3rd
            assert leads_to(this.notes[-1], after.notes[0])


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_boogie_takes_two_bars_of_one_chord(preset_id):
    for this, after in bars(preset_id):
        if this.pattern == BOOGIE.name:
            assert after.pattern == BOOGIE_BACK.name
            assert after.span.chord == this.span.chord
            assert after.span.bar != 0
        else:
            assert after.pattern != BOOGIE_BACK.name


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_walks_are_the_usual_way_to_a_4th_or_5th(preset_id):
    walks = [
        this.pattern.startswith("walk")
        for this, after in bars(preset_id)
        if this.notes[0] % 12 == this.span.chord.root
        and (after.span.chord.root - this.span.chord.root) % 12 in (5, 7)
    ]
    assert rate(walks) >= 0.5


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_patterns_rarely_repeat_back_to_back(preset_id):
    repeats = [this.pattern == after.pattern for this, after in bars(preset_id)]
    assert rate(repeats) <= 0.05


@pytest.mark.parametrize(
    "symbol,bar",
    [
        ("Cm(maj7)", "C2 Eb2 G2 B2"),
        ("Cmaj9", "C2 E2 G2 B2"),
        ("C13", "C2 E2 G2 Bb2"),
    ],
)
def test_arpeggio_of_the_extended_chords(symbol, bar):
    target = pitches("C3")[0]
    assert ("arpeggio", tuple(pitches(bar)), target) in ways(symbol, "C2", "C")


@pytest.mark.parametrize(
    "extended,basic",
    [
        ("C", "C6"),
        ("Cm", "Cm6"),
        ("C9", "C7"),
        ("C13", "C7"),
        ("Cmaj9", "Cmaj7"),
        ("Cm9", "Cm7"),
    ],
)
def test_triads_and_extended_chords_use_the_basic_chords_patterns(extended, basic):
    for next_root in FLAT_NAMES:
        assert ways(extended, "C2", next_root) == ways(basic, "C2", next_root)


@pytest.mark.parametrize("quality", QUALITIES)
def test_every_bar_can_reach_every_target(quality):
    rng = random.Random(0)
    for root, next_pc in itertools.product(range(12), range(12)):
        chord = Chord(root, quality)
        for start in _octaves(root):
            chosen = _walk_bar(chord, start, _octaves(next_pc), None, rng)
            assert chosen.notes[0] == start
            assert chosen.target % 12 == next_pc


@pytest.mark.parametrize("quality", QUALITIES)
def test_last_bar_can_aim_at_one_note(quality):
    """From too far away, it may be in another octave."""
    rng = random.Random(0)
    for root in range(12):
        chord = Chord(root, quality)
        for start, opening in itertools.product(
            _octaves(root), range(OPENING - 6, OPENING + 6)
        ):
            target = _walk_bar(chord, start, [opening], None, rng).target
            assert target % 12 == opening % 12
            if abs(start - opening) <= 12:
                assert target == opening


@pytest.mark.parametrize(
    "start,bar,target,name",
    [
        ("C2", "C2 D2 Eb2 E2", "F2", "5th up to the root"),
        ("A2", "A2 Ab2 G2 Gb2", "F2", "3rd down to the root"),
        ("A1", "A1 C2 D2 E2", "F2", "3rd up to the root"),
    ],
)
def test_bars_starting_on_the_third_or_fifth(start, bar, target, name):
    assert (name, tuple(pitches(bar)), pitches(target)[0]) in ways("F7", start, "F")


def test_repeated_chords_sometimes_start_on_the_third_or_fifth():
    starts = []
    for this, after in bars("blues-f"):
        chord = after.span.chord
        repeats = chord == this.span.chord and after.span.bar != 0
        if repeats and after.pattern != BOOGIE_BACK.name:
            starts.append(after.notes[0] % 12 != chord.root)
    assert 0.12 <= rate(starts) <= 0.28


# --- Two chords in the bar ---


def lead_ins(symbol, start, next_root):
    """How often each note comes second, out of 2000 tries."""
    rng = random.Random(0)
    targets = _octaves(note_to_pc(next_root))
    counts = Counter()
    for _ in range(2000):
        chosen = _lead_in(parse_chord(symbol), pitches(start)[0], targets, rng)
        assert chosen.notes[0] == pitches(start)[0]
        counts[FLAT_NAMES[chosen.notes[1] % 12]] += 1
    return counts


def test_owner_choices_for_the_second_note():
    c7 = lead_ins("C7", "C2", "F")
    assert set(c7) == {"E", "Gb", "G"}
    assert c7.most_common(1)[0][0] == "E"  # the 3rd and a half step below
    assert c7["E"] > 1000
    gm7 = lead_ins("Gm7", "G2", "C")
    assert {"B", "Db", "Bb"} <= set(gm7) <= {"B", "Db", "Bb", "D"}
    assert gm7.most_common(1)[0][0] == "B"


@pytest.mark.parametrize(
    "symbol,second,next_root",
    [("F7", "Eb", "D"), ("D7", "Gb", "G"), ("Gm7", "B", "C"), ("C7", "Gb", "F")],
)
def test_owner_turnaround_is_possible(symbol, second, next_root):
    """F Eb | D F# | G B | C Gb | F"""
    root = symbol.rstrip("m7") + "2"
    assert lead_ins(symbol, root, next_root)[second] > 0


@pytest.mark.parametrize(
    "symbol,start,expected",
    [
        ("C7", "C2", {"E", "G"}),
        ("Bb6", "Bb1", {"D", "F"}),
        ("Eb6", "Eb2", {"G", "Bb"}),
        ("Ebm6", "Eb2", {"Gb", "Bb"}),
    ],
)
def test_second_note_is_the_third_or_fifth_when_the_root_stays(symbol, start, expected):
    assert set(lead_ins(symbol, start, start[:-1])) == expected


@pytest.mark.parametrize("key", FLAT_NAMES)
def test_rhythm_changes_outlines_chords_that_keep_their_root(key):
    """Bb6 Bb7 and Eb6 Ebm6, in bars 5 and 6 of each A."""
    seen = set()
    for seed in SEEDS:
        for p in _compose(get_preset("rhythm-bb"), key, 1, seed):
            if p.span.bar in (4, 5, 12, 13, 28, 29) and p.span.start_beat == 0:
                chord = p.span.chord
                assert p.notes[0] % 12 == chord.root
                assert p.notes[1] % 12 in (chord.third, chord.fifth)
                seen.add((chord, p.notes[1] % 12))
    assert len(seen) == 4  # the 3rd and the 5th of both chords


def test_root_that_stays_across_a_bar_line_and_back_to_the_top():
    tune = custom_preset(
        [[("F6", 2), ("C7", 2)], [("Cm7", 2), ("F7", 2)]],
        "F",
    )
    for seed in SEEDS:
        played = _compose(tune, "F", 1, seed)
        for p in (played[1], played[3]):  # C7 to Cm7, and F7 back to F6
            chord = p.span.chord
            assert p.notes[1] % 12 in (chord.third, chord.fifth)


@pytest.mark.parametrize("quality", QUALITIES)
def test_lead_in_never_repeats_the_root(quality):
    rng = random.Random(0)
    for root, next_pc in itertools.product(range(12), range(12)):
        for start in _octaves(root):
            chord = Chord(root, quality)
            chosen = _lead_in(chord, start, _octaves(next_pc), rng)
            assert chosen.notes[1] % 12 != root
            assert chosen.target % 12 == next_pc


# --- Octave drop ---


def test_owner_octave_drop():
    """After the C, play D, Eb, E and F in the lower octave."""
    expected = ("walk up", tuple(pitches("C3 D2 Eb2 E2")), pitches("F2")[0])
    assert expected in ways("C7", "C3", "F")


def dropped(notes):
    """Beat 1, then a rising line that starts below it."""
    return notes[1] < notes[0] - 5 and notes[1:] == sorted(notes[1:])


def test_walk_drops_an_octave_when_it_would_go_too_high():
    rng = random.Random(0)
    c7, targets = parse_chord("C7"), _octaves(note_to_pc("F"))

    def drop_rate(start):
        played = (_walk_bar(c7, start, targets, None, rng) for _ in range(1000))
        return rate(dropped(c.notes) for c in played if c.name == "walk up")

    assert drop_rate(pitches("C3")[0]) >= 0.9
    # From the lower C there's room to climb, and none to drop.
    assert drop_rate(pitches("C2")[0]) == 0


def test_walk_sometimes_drops_an_octave_for_color():
    rng = random.Random(0)
    f7, targets = parse_chord("F7"), _octaves(note_to_pc("Bb"))
    played = [_walk_bar(f7, pitches("F2")[0], targets, None, rng) for _ in range(2000)]
    walks = [dropped(c.notes) for c in played if c.name == "walk up"]
    assert 0.04 <= rate(walks) <= 0.2


def test_boogie_drops_an_octave_to_fit():
    f7 = parse_chord("F7")
    (first,) = _start_boogie(f7, pitches("F2")[0])
    assert first.notes == pitches("F2 A1 C2 D2")
    assert first.target == pitches("Eb2")[0]


@pytest.mark.parametrize("quality", QUALITIES)
def test_every_boogie_can_finish(quality):
    for root in range(12):
        chord = Chord(root, quality)
        for start, movement in itertools.product(_octaves(root), (0, 5)):
            for first in _start_boogie(chord, start):
                targets = _octaves((root + movement) % 12)
                assert _finish_boogie(chord, first.target, targets)


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_line_turns_back_at_the_ends_of_the_range(preset_id):
    """Over a long line, it never stays high or low for more than a few bars."""
    preset = get_preset(preset_id)
    for seed in range(12):
        notes = generate(preset, FLAT_NAMES[seed], 4, seed)
        downbeats = [n.midi for n in notes if n.beat == 0]
        for i in range(len(downbeats) - 7):
            window = downbeats[i : i + 8]
            assert min(window) <= 46
            assert max(window) >= 34


# Ending on the root (issue #26)


def custom(*bars):
    """A tune from bars like "Gm7 F7"; "_" is a blank."""
    chords = [[None if s == "_" else s for s in bar.split()] for bar in bars]
    return custom_preset([[(s, 4 // len(bar)) for s in bar] for bar in chords], "C")


def last_bars(preset, key="C", choruses=1, seeds=range(60)):
    """The notes of the last bar, for each seed."""
    return [
        [n.midi for n in generate(preset, key, choruses, seed, ending=True)[-4:]]
        for seed in seeds
    ]


@pytest.mark.parametrize("preset_id,key,seed", CASES)
def test_ending_lands_on_the_root(preset_id, key, seed):
    preset = get_preset(preset_id)
    notes = generate(preset, key, 2, seed, ending=True)
    midis = [n.midi for n in notes]
    root = _spans(preset, key, 1)[-1].chord.root
    assert len(notes) == 2 * preset.bars_count * 4
    assert (notes[-1].chorus, notes[-1].bar) == (1, preset.bars_count - 1)
    assert (notes[-1].beat, notes[-1].duration_beats) == (3, 1)
    assert midis[-1] % 12 == midis[-4] % 12 == root
    assert all(LOW <= m <= HIGH for m in midis)
    assert all(0 < abs(a - b) <= MAX_LEAP for a, b in itertools.pairwise(midis))


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_only_the_end_of_the_last_chorus_changes(preset_id):
    preset = get_preset(preset_id)
    for seed in SEEDS:
        usual = _compose(preset, "F", 3, seed)
        ending = _compose(preset, "F", 3, seed, ending=True)
        # The span before the last one already leads to the ending.
        assert ending[:-2] == usual[:-2]
        assert ending[-1].pattern in {p.name for p in ENDINGS}


def test_owner_endings_over_one_chord():
    found = {tuple(bar) for bar in last_bars(get_preset("blues-f"), "F", seeds=SEEDS)}
    found |= {tuple(bar) for bar in last_bars(custom("F7"))}
    found |= {tuple(bar) for bar in last_bars(get_preset("blues-f"), "F")}
    allowed = {
        tuple(pitches(bar))
        for bar in (
            "F1 A1 C2 F2",
            "F2 A2 C3 F3",
            "F2 C2 A1 F1",
            "F3 C3 A2 F2",
            "F2 Eb2 C2 F2",
            "F3 Eb3 C3 F3",
        )
    }
    assert found <= allowed


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_every_ending_turns_up(preset_id):
    preset = get_preset(preset_id)
    used = Counter(
        _compose(preset, key, 1, seed, ending=True)[-1].pattern
        for key, seed in itertools.product(FLAT_NAMES, range(30))
    )
    assert set(used) == {p.name for p in ENDINGS}
    assert min(used.values()) > 0.1 * used.total()


def test_endings_rarely_go_high():
    bars = [
        bar
        for preset_id, key in itertools.product(PRESET_IDS, FLAT_NAMES)
        for bar in last_bars(get_preset(preset_id), key, seeds=range(30))
    ]
    assert rate(max(bar) > COMFORTABLE_HIGH for bar in bars) < 0.05


@pytest.mark.parametrize("quality", QUALITIES)
def test_an_ending_fits_every_root(quality):
    for root in range(12):
        chord = Chord(root, quality)
        for start in _octaves(root):
            bar = _ending_bar(chord, start, random.Random(1)).notes
            assert bar[0] == start
            assert bar[-1] % 12 == root
            assert all(LOW <= m <= HIGH for m in bar)


def test_ending_on_a_chord_of_two_beats():
    for bar in last_bars(custom("Dm7", "Gm7 F7")):
        assert [m % 12 for m in (bar[0], *bar[2:])] == [7, 0, 5]  # G . C F
        assert leads_into(parse_chord("Gm7"), bar[1], bar[2])
        assert bar[1] % 12 not in (7, 0)


def test_ending_from_the_chord_a_fourth_below():
    for bar in last_bars(custom("Gm7", "C7 F7")):
        assert [m % 12 for m in bar] == [0, 7, 4, 5]  # C G E F
        assert bar[3] == bar[2] + 1


def test_ending_on_the_same_chord_twice():
    for bar in last_bars(custom("C7", "F7 F7")):
        assert [m % 12 for m in bar] == [5, 9, 0, 5]  # F A C F


def test_ending_outlines_a_chord_that_keeps_its_root():
    for bar in last_bars(custom("F7", "Bb6 Bb7")):
        assert [m % 12 for m in bar] == [10, 2, 5, 10]  # Bb D F Bb


@pytest.mark.parametrize("before", QUALITIES)
@pytest.mark.parametrize("last", QUALITIES)
def test_two_chord_endings_work_over_every_chord(before, last):
    for root in range(12):
        chords = Chord(root, before), Chord(5, last)
        for start in _octaves(root):
            first = _ending_first_half(*chords, start, random.Random(1))
            second = _ending_second_half(chords[1], first.target, random.Random(1))
            bar = first.notes + second.notes
            assert bar[0] == start
            assert bar[-1] % 12 == 5
            assert all(LOW <= m <= HIGH for m in bar)
            assert all(a % 12 != b % 12 for a, b in itertools.pairwise(bar))


def test_ending_on_a_blank_lands_on_the_chord_that_carries_on():
    for tune in (custom("C7", "F7", "_"), custom("C7", "F7 _")):
        for bar in last_bars(tune):
            assert bar[0] % 12 == bar[-1] % 12 == 5


@pytest.mark.parametrize("bar", ["F7", "Gm7 F7", "C7 F7"])
@pytest.mark.parametrize("choruses", [1, 3])
def test_one_bar_tunes_can_end(bar, choruses):
    assert all(b[-1] % 12 == 5 for b in last_bars(custom(bar), choruses=choruses))
