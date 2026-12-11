import itertools

import pytest
from app.generator import HIGH, LOW, MAX_LEAP, _spans, generate
from app.presets import get_preset, list_presets
from app.theory import FLAT_NAMES

PRESET_IDS = [p.id for p in list_presets()]
SEEDS = range(15)
CASES = list(itertools.product(PRESET_IDS, FLAT_NAMES, SEEDS))


def lines(preset_id, key, seed, choruses=2):
    preset = get_preset(preset_id)
    return preset, generate(preset, key, choruses=choruses, seed=seed)


def is_approach(approach: int, target: int) -> bool:
    diff = approach - target
    return abs(diff) in (1, 2) or diff in (7, -5)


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

    # Span rules: beat 1 is a chord tone; last beat approaches the next note
    spans = _spans(preset, key, 2)
    idx = 0
    for span in spans:
        first = notes[idx]
        assert first.midi % 12 in span.chord.chord_tones
        last_idx = idx + span.beats - 1
        if span.beats >= 2 and last_idx + 1 < len(notes):
            assert is_approach(notes[last_idx].midi, notes[last_idx + 1].midi), (
                span,
                notes[last_idx],
                notes[last_idx + 1],
            )
        idx += span.beats


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_root_on_beat_one_mostly(preset_id):
    preset = get_preset(preset_id)
    roots = total = 0
    for key, seed in itertools.product(FLAT_NAMES, range(10)):
        notes = generate(preset, key, choruses=1, seed=seed)
        idx = 0
        for span in _spans(preset, key, 1):
            total += 1
            roots += notes[idx].midi % 12 == span.chord.root
            idx += span.beats
    assert roots / total >= 0.6


@pytest.mark.parametrize("preset_id", PRESET_IDS)
def test_each_chorus_starts_on_root(preset_id):
    preset = get_preset(preset_id)
    first_chord = _spans(preset, "Eb", 1)[0].chord
    notes = generate(preset, "Eb", choruses=4, seed=3)
    for c in range(4):
        start = next(n for n in notes if n.chorus == c)
        assert start.midi % 12 == first_chord.root


def test_two_beat_spans_are_target_then_approach():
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
            assert is_approach(approach.midi, nxt.midi)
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
