import itertools
import random

import pytest
from app.generator import (
    BLUE_PATTERNS,
    COMFORTABLE_HIGH,
    HIGH,
    LOW,
    MAX_LEAP,
    OPENING,
    PATTERNS,
    PHRASE_HIGH,
    PHRASE_LOW,
    _contour,
    _octaves,
    _pattern_lines,
    _phrase_points,
    _position_offset,
    _spans,
    _walk_bar,
    _walk_half_bar,
    generate,
)
from app.presets import get_preset, list_presets
from app.theory import FLAT_NAMES, QUALITIES, Chord

PRESET_IDS = [p.id for p in list_presets()]
SEEDS = range(15)
CASES = list(itertools.product(PRESET_IDS, FLAT_NAMES, SEEDS))


def lines(preset_id, key, seed, choruses=2):
    preset = get_preset(preset_id)
    return preset, generate(preset, key, choruses=choruses, seed=seed)


def is_approach(approach: int, target: int) -> bool:
    diff = approach - target
    return abs(diff) in (1, 2) or diff in (7, -5)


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

    # Span rules: beat 1 is a chord tone; last beat leads into the next note
    spans = _spans(preset, key, 2)
    idx = 0
    for span in spans:
        first = notes[idx]
        assert first.midi % 12 in span.chord.chord_tones
        last_idx = idx + span.beats - 1
        if last_idx + 1 < len(notes):
            last, following = notes[last_idx].midi, notes[last_idx + 1].midi
            if span.beats == 4:
                assert is_approach(last, following), (span, last, following)
            elif span.beats == 2:
                assert leads_into(span.chord, last, following), (span, last, following)
        idx += span.beats


def span_starts(preset_id):
    """(previous chord, chord, first note) for every span after the first."""
    preset = get_preset(preset_id)
    # A different seed every time: the same seed in another key makes the same choices.
    for seed in range(240):
        key = FLAT_NAMES[seed % 12]
        notes = generate(preset, key, choruses=1, seed=seed)
        spans = _spans(preset, key, 1)
        idx = spans[0].beats
        for prev, span in itertools.pairwise(spans):
            yield prev.chord, span.chord, notes[idx].midi
            idx += span.beats


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_root_starts_new_chords(preset_id):
    starts = [
        midi % 12 == chord.root
        for prev, chord, midi in span_starts(preset_id)
        if prev != chord and prev.quality != "dim7"
    ]
    assert rate(starts) >= 0.85


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_repeated_chords_vary_their_start(preset_id):
    starts = [
        midi % 12 == chord.root
        for prev, chord, midi in span_starts(preset_id)
        if prev == chord
    ]
    assert 0.35 <= rate(starts) <= 0.65


def test_passing_diminished_resolves_up():
    """Edim7 to Bb6 continues to F in the bass."""
    starts = [
        midi % 12 == (prev.root + 1) % 12
        for prev, chord, midi in span_starts("rhythm-bb")
        if prev.quality == "dim7" and chord.quality == "6"
    ]
    assert rate(starts) >= 0.7


def test_no_major_third_over_minor_chords():
    preset = get_preset("rhythm-bb")
    for key, seed in itertools.product(FLAT_NAMES, SEEDS):
        notes = generate(preset, key, choruses=2, seed=seed)
        idx = 0
        for span in _spans(preset, key, 2):
            if span.chord.quality in ("m7", "m6", "m7b5", "dim7"):
                major_third = (span.chord.root + 4) % 12
                for n in notes[idx : idx + span.beats]:
                    assert n.midi % 12 != major_third
            idx += span.beats


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_some_leaps_but_not_too_many(preset_id):
    preset = get_preset(preset_id)
    moves = []
    for seed in range(100):
        notes = generate(preset, preset.default_key, choruses=2, seed=seed)
        moves += [abs(b.midi - a.midi) for a, b in itertools.pairwise(notes)]
    assert rate(m >= 5 for m in moves) >= 0.10  # a 4th or more
    assert 0.03 <= rate(m >= 7 for m in moves) <= 0.10  # a 5th or more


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


# --- Walking patterns and melodic direction ---


def four_beat_bars(preset_id, seeds=range(100)):
    """(chord, the four notes, the next note) for every four-beat span."""
    preset = get_preset(preset_id)
    key = preset.default_key
    for seed in seeds:
        midis = [n.midi for n in generate(preset, key, choruses=2, seed=seed)]
        idx = 0
        for span in _spans(preset, key, 2):
            if span.beats == 4 and idx + 4 < len(midis):
                yield span.chord, midis[idx : idx + 4], midis[idx + 4]
            idx += span.beats


def rate(flags):
    flags = list(flags)
    return sum(flags) / len(flags)


def direction_changes(preset_id, seeds=range(100)):
    preset = get_preset(preset_id)
    for seed in seeds:
        notes = generate(preset, preset.default_key, choruses=2, seed=seed)
        moves = [b.midi - a.midi for a, b in itertools.pairwise(notes)]
        for a, b in itertools.pairwise(moves):
            yield a * b < 0


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_line_keeps_its_direction(preset_id):
    assert rate(direction_changes(preset_id)) <= 0.45


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_four_beat_bars_have_a_shape(preset_id):
    bars = list(four_beat_bars(preset_id))
    steady = (b in (sorted(b), sorted(b, reverse=True)) for _, b, _ in bars)
    assert rate(steady) >= 0.35
    assert rate(len(set(b)) < 4 for _, b, _ in bars) <= 0.10
    assert rate(b[2] % 12 in c.chord_tones for c, b, _ in bars) >= 0.85


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_chromatic_beat_three_is_a_passing_note(preset_id):
    found = 0
    for chord, bar, _ in four_beat_bars(preset_id):
        if bar[2] % 12 not in chord.scale:
            assert bar[2] - bar[1] == 1
            assert bar[3] - bar[2] == 1
            found += 1
    assert found


def test_position_offsets():
    c7 = Chord(0, "7")
    assert [_position_offset(c7, p) for p in range(8)] == [0, 2, 4, 5, 7, 9, 10, 12]
    assert _position_offset(c7, -1) == -2
    assert _position_offset(c7, 1.5) == 3
    assert _position_offset(Chord(0, "m7"), 1.5) is None  # no room for a passing note
    assert _position_offset(Chord(0, "6"), 5) is None  # nothing between 5th and 6th


@pytest.mark.parametrize("quality", QUALITIES)
def test_patterns_fit_every_quality(quality):
    chord = Chord(0, quality)
    for start in (36 + p for p in (chord.root, chord.third, chord.fifth)):
        fitting = _pattern_lines(chord, start)
        assert len(fitting) >= 3
        for pattern, notes in fitting:
            assert pattern in PATTERNS
            assert notes[0] == start
            assert len(set(notes)) == 3


@pytest.mark.parametrize("quality", QUALITIES)
def test_every_start_can_reach_every_target(quality):
    rng = random.Random(0)
    for root, next_pc in itertools.product(range(12), range(12)):
        chord = Chord(root, quality)
        for pc in (chord.root, chord.third, chord.fifth):
            for start in _octaves(pc):
                line, target, _ = _walk_bar(
                    chord, start, _octaves(next_pc), 40, None, None, rng
                )
                assert line[0] == start
                assert len(line) == 4
                assert target % 12 == next_pc
                assert all(LOW <= m <= HIGH for m in [*line, target])
                half, target = _walk_half_bar(
                    chord, start, _octaves(next_pc), 40, None, rng
                )
                assert half[0] == start
                assert len(half) == 2
                assert leads_into(chord, half[1], target)


# --- Phrases and looping ---


@pytest.mark.parametrize("preset_id,key,seed", CASES)
def test_line_leads_back_to_its_opening_note(preset_id, key, seed):
    """Loop mode plays single choruses back to back, so the seam must be smooth."""
    _, notes = lines(preset_id, key, seed, choruses=1)
    first, last = notes[0].midi, notes[-1].midi
    assert is_approach(last, first)


@pytest.mark.parametrize("preset_id", PRESET_IDS)
@pytest.mark.parametrize("key", FLAT_NAMES)
def test_every_seed_opens_on_the_same_note(preset_id, key):
    assert len({lines(preset_id, key, seed, 1)[1][0].midi for seed in SEEDS}) == 1


@pytest.mark.parametrize("quality", QUALITIES)
def test_every_start_can_reach_any_single_target(quality):
    """The last span has only one possible target."""
    rng = random.Random(0)
    for root in range(12):
        chord = Chord(root, quality)
        openings = range(OPENING - 6, OPENING + 7)
        for pc in (chord.root, chord.third, chord.fifth):
            for start, opening in itertools.product(_octaves(pc), openings):
                _, target, _ = _walk_bar(chord, start, [opening], 40, None, None, rng)
                assert target % 12 == opening % 12
                if abs(start - opening) <= 20:  # further may need another octave
                    assert target == opening
                _, target = _walk_half_bar(chord, start, [opening], 40, None, rng)
                assert target == opening


def test_contour_alternates_and_returns():
    points = _phrase_points(12, 41, random.Random(0))
    assert len(points) == 4
    assert points[0] == points[-1] == 41
    assert abs(points[1] - PHRASE_HIGH) <= 2
    assert abs(points[2] - PHRASE_LOW) <= 2
    assert _contour(points, 0) == 41
    assert _contour(points, 2) == pytest.approx((41 + points[1]) / 2)
    assert _contour(points, 4) == points[1]
    assert _contour(points, 12) == 41


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_choruses_use_the_range(preset_id):
    high = []
    for seed in range(120):
        _, notes = lines(preset_id, FLAT_NAMES[seed % 12], seed)
        for chorus in (0, 1):
            midis = [n.midi for n in notes if n.chorus == chorus]
            assert max(midis) - min(midis) >= 12
        high += [n.midi > COMFORTABLE_HIGH for n in notes]
    assert rate(high) <= 0.05


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_phrases_rise_then_fall(preset_id):
    """Bars 4-5 sit higher than bars 8-9, where the phrases peak and bottom out."""
    peak, trough = [], []
    for seed in range(60):
        _, notes = lines(preset_id, FLAT_NAMES[seed % 12], seed, choruses=1)
        peak += [n.midi for n in notes if n.bar in (3, 4)]
        trough += [n.midi for n in notes if n.bar in (7, 8)]
    assert sum(peak) / len(peak) - sum(trough) / len(trough) >= 4


# --- Blue notes ---


def blue_bars(preset_id):
    """Four-beat bars whose beat 2 is outside the chord's scale."""
    bars = list(four_beat_bars(preset_id))
    return bars, [(c, b) for c, b, _ in bars if b[1] % 12 not in c.scale]


def test_blues_has_some_blue_notes():
    bars, blue = blue_bars("blues-f")
    assert 0.10 <= len(blue) / len(bars) <= 0.30


def test_blue_notes_belong_to_a_pattern_and_resolve():
    """Every one is the chord's b3 or #4, moving a half step to beat 3."""
    _, blue = blue_bars("blues-f")
    blue_shapes = set()
    for chord, bar in blue:
        assert (bar[1] - chord.root) % 12 in (3, 6)
        assert abs(bar[2] - bar[1]) == 1
        assert bar[2] % 12 in chord.scale
        blue_lines = [
            n for p, n in _pattern_lines(chord, bar[0], True) if p in BLUE_PATTERNS
        ]
        assert bar[:3] in blue_lines
        blue_shapes.add((bar[1] - chord.root) % 12)
    assert blue_shapes == {3, 6}


def test_only_the_blues_has_blue_notes():
    _, blue = blue_bars("rhythm-bb")
    assert not blue
