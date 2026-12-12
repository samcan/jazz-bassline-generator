import itertools
import random

import pytest
from app.generator import (
    COMFORTABLE_HIGH,
    HIGH,
    LOW,
    MAX_INTO_BEAT_4,
    MAX_LEAP,
    OPENING,
    _octaves,
    _openings,
    _spans,
    _walk_bar,
    _walk_half_bar,
    generate,
)
from app.presets import get_preset, list_presets
from app.theory import BLUES_INTERVALS, FLAT_NAMES, QUALITIES, Chord

PRESET_IDS = [p.id for p in list_presets()]
SEEDS = range(15)
CASES = list(itertools.product(PRESET_IDS, FLAT_NAMES, SEEDS))


def lines(preset_id, key, seed, choruses=2):
    preset = get_preset(preset_id)
    return preset, generate(preset, key, choruses=choruses, seed=seed)


def is_approach(approach: int, target: int) -> bool:
    """A half or whole step above or below."""
    return abs(approach - target) in (1, 2)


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
            if span.start_beat + span.beats == 4:
                assert is_approach(last, following), (span, last, following)
            elif span.beats == 2:
                assert leads_into(span.chord, last, following), (span, last, following)
        idx += span.beats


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
    assert 0.03 <= rate(m >= 7 for m in moves) <= 0.14  # a 5th or more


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


# --- Melodic direction ---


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


# --- Range and looping ---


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


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_choruses_use_the_range(preset_id):
    high = []
    for seed in range(120):
        _, notes = lines(preset_id, FLAT_NAMES[seed % 12], seed)
        for chorus in (0, 1):
            midis = [n.midi for n in notes if n.chorus == chorus]
            assert max(midis) - min(midis) >= 12
        high += [n.midi > COMFORTABLE_HIGH for n in notes]
    assert rate(high) <= 0.08


# --- Four-beat bars: root, arpeggio or scale walk, step into the next root ---


def is_arpeggio(chord, bar):
    """Beats 2 and 3 are two different chord tones other than the root."""
    pcs = {bar[1] % 12, bar[2] % 12}
    return len(pcs) == 2 and pcs <= set(chord.chord_tones[1:])


def is_walk(bar, scale):
    """Beats 1-3 are three neighboring notes of `scale`, from the root up or down.

    The walk may jump an octave the other way after beat 1.
    """
    steps = (bar[1] - bar[0], bar[2] - bar[0])
    up, down = (scale[1], scale[2]), (scale[-1] - 12, scale[-2] - 12)
    return steps in (
        up,
        down,
        (up[0] - 12, up[1] - 12),
        (down[0] + 12, down[1] + 12),
    )


def is_run_to_third(chord, bar):
    """C D D# E, perhaps dropping an octave after the C."""
    return (chord.third - chord.root) % 12 == 4 and [m - bar[0] for m in bar[1:]] in (
        [2, 3, 4],
        [-10, -9, -8],
    )


def own_scale(chord):
    return sorted((pc - chord.root) % 12 for pc in chord.scale)


@pytest.mark.parametrize("preset_id", PRESET_IDS)
@pytest.mark.parametrize("key", FLAT_NAMES)
def test_beat_one_of_every_bar_is_the_root(preset_id, key):
    preset = get_preset(preset_id)
    for seed in SEEDS:
        notes = generate(preset, key, choruses=2, seed=seed)
        roots = [s.chord.root for s in _spans(preset, key, 2) if s.start_beat == 0]
        assert [n.midi % 12 for n in notes if n.beat == 0] == roots


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_beats_two_and_three_are_an_arpeggio_or_a_scale_walk(preset_id):
    kinds = {"arpeggio": 0, "scale": 0, "run": 0, "blues": 0}
    for chord, bar, _ in four_beat_bars(preset_id):
        if is_arpeggio(chord, bar):
            kinds["arpeggio"] += 1
        elif is_walk(bar, own_scale(chord)):
            kinds["scale"] += 1
        elif is_run_to_third(chord, bar):
            kinds["run"] += 1
        else:
            assert is_walk(bar, BLUES_INTERVALS), (chord, bar)
            kinds["blues"] += 1
        assert abs(bar[3] - bar[2]) <= MAX_INTO_BEAT_4
    total = sum(kinds.values())
    assert kinds["arpeggio"] / total >= 0.3
    assert kinds["scale"] / total >= 0.1
    assert kinds["run"] > 0
    # The blues scale is only for the blues.
    assert (kinds["blues"] > 0) == get_preset(preset_id).blues


def test_arpeggio_can_put_the_third_and_fifth_below_the_root():
    """The owner's example: C, E and G below it, A, then Bb."""
    c7 = Chord(0, "7")
    openings = [notes for notes, _, _ in _openings(c7, 48, False)]
    assert [48, 40, 43] in openings
    bars = set()
    for seed in range(300):
        line, target = _walk_bar(c7, 48, [46], [], 1, random.Random(seed))
        bars.add((*line, target))
    assert (48, 40, 43, 45, 46) in bars


def test_rising_walk_can_drop_an_octave_and_carry_on():
    """The owner's example: C D D# E, with the D, D# and E an octave below the C."""
    c7 = Chord(0, "7")
    bars = set()
    for seed in range(300):
        line, _ = _walk_bar(c7, 48, _octaves(5), [], 1, random.Random(seed))
        bars.add(tuple(line))
    assert (48, 38, 39, 40) in bars


def test_run_through_the_flat_third_reaches_the_third():
    c7 = Chord(0, "7")
    for root in (36, 48):
        runs = [(n, f) for n, f, _ in _openings(c7, root, False) if f is not None]
        assert len(runs) == 2
        assert all(forced == notes[2] + 1 for notes, forced in runs)
    assert all(f is None for _, f, _ in _openings(Chord(0, "m7"), 36, False))


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_bars_usually_keep_the_previous_direction(preset_id):
    """The aim is 66%; the ends of the range sometimes force a turn."""
    preset = get_preset(preset_id)
    split = {s.bar for s in _spans(preset, preset.default_key, 1) if s.beats == 2}
    kept = []
    for seed in range(200):
        _, notes = lines(preset_id, preset.default_key, seed, choruses=1)
        rising = []
        for bar in range(preset.bars_count):
            midis = [n.midi for n in notes if n.bar == bar]
            a, b = midis[:2] if bar in split else midis[1:3]
            rising.append(b > a)
        kept += [a == b for a, b in itertools.pairwise(rising)]
    assert 0.58 <= rate(kept) <= 0.72


@pytest.mark.parametrize("blues", [False, True])
@pytest.mark.parametrize("quality", QUALITIES)
def test_every_start_can_reach_every_target(quality, blues):
    rng = random.Random(0)
    for root, next_pc in itertools.product(range(12), range(12)):
        chord = Chord(root, quality)
        targets = _octaves(next_pc)
        for direction, start in itertools.product((1, -1), _octaves(root)):
            line, target = _walk_bar(chord, start, targets, [], direction, rng, blues)
            assert line[0] == start
            assert len(line) == 4
            assert target in targets
            assert all(LOW <= m <= HIGH for m in line)
        for pc in (chord.root, chord.third, chord.fifth):
            for start, ends_bar in itertools.product(_octaves(pc), (True, False)):
                half, target = _walk_half_bar(
                    chord, start, targets, [], 1, rng, ends_bar
                )
                assert half[0] == start
                assert leads_into(chord, half[1], target)
                if ends_bar:
                    assert is_approach(half[1], target)


@pytest.mark.parametrize("quality", QUALITIES)
def test_last_bar_can_aim_at_one_note(quality):
    """From too far away, it may be in another octave."""
    rng = random.Random(0)
    for root in range(12):
        chord = Chord(root, quality)
        for start, opening in itertools.product(
            _octaves(root), range(OPENING - 6, OPENING + 6)
        ):
            _, target = _walk_bar(chord, start, [opening], [], None, rng)
            assert target % 12 == opening % 12
            if abs(start - opening) <= 12:
                assert target == opening
