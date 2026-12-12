"""Walking-bass line generator.

Each chord entry in a bar is a "span". For every span:
  * beat 1 is a target chord tone (usually the root),
  * the last beat approaches the next span's target (chromatic, scale step or dominant),
  * four-beat spans follow a walking pattern. Every pattern is combined with every way
    into the next target, each result is scored as a whole, and one is picked at random,
    favoring the best scores.
"""

from __future__ import annotations

import itertools
import math
import random
from dataclasses import dataclass

from .presets import Preset, chords_in_key
from .theory import Chord

LOW = 28  # E1, open E string
HIGH = 55  # G3
CENTER = 40
MAX_LEAP = 12

# Walking patterns: beats 1-3 of a four-beat span, as scale positions above the root.
# 0 is the root, 2 the 3rd, 4 the 5th, 6 the 7th, 7 the octave; negative is below the
# root. A half position is the chromatic note below the next position, used only in runs.
PATTERNS: tuple[tuple[float, float, float], ...] = (
    # From the root, rising
    (0, 1, 2),
    (0, 1, 1.5),
    (0, 2, 4),
    (0, 2, 3),
    (0, 4, 6),
    (0, 4, 7),
    # From the root, falling
    (0, -1, -3),
    (0, -1, -2),
    (0, -2, -3),
    (0, -3, -5),
    # From the root, turning back
    (0, 4, 2),
    (0, 2, 1),
    (0, -3, -1),
    # From the 3rd
    (2, 3, 4),
    (2, 3, 3.5),
    (2, 4, 6),
    (2, 4, 5),
    (2, 1, 0),
    (2, 0, -1),
    (2, 0, -3),
    # From the 5th
    (4, 5, 6),
    (4, 6, 7),
    (4, 5, 7),
    (4, 3, 2),
    (4, 2, 0),
    (4, 2, 1),
)

# Scoring: each is a cost, and lower totals are more likely to be picked.
# Cost of moving by 0, 1, 2 ... 12 semitones.
LEAP_COST = (9.0, 0.0, 0.0, 0.4, 0.5, 1.0, 2.0, 2.0, 3.0, 3.0, 4.0, 4.0, 2.5)
REVERSAL_COST = 0.8  # changing direction
REPEAT_COST = 4.0  # a pitch heard twice in the same bar
UNRECOVERED_COST = 1.5  # a leap followed by another move of 5+ the same way
SAME_PATTERN_COST = 1.2  # the previous bar's pattern again
WEAK_BEAT_3_COST = 1.3  # a non-chord tone on beat 3
REGISTER_COST = 0.1  # per semitone between the next target and CENTER
TEMPERATURE = 0.7  # higher picks less likely lines more often


@dataclass(frozen=True)
class NoteEvent:
    chorus: int
    bar: int  # 0-based bar within the form
    beat: int  # 0-based beat within the bar
    midi: int
    duration_beats: int = 1


@dataclass(frozen=True)
class Span:
    chorus: int
    bar: int
    start_beat: int
    chord: Chord
    beats: int


def _spans(preset: Preset, key: str, choruses: int) -> list[Span]:
    bars = chords_in_key(preset, key)
    spans = []
    for chorus in range(choruses):
        for bar_idx, bar in enumerate(bars):
            beat = 0
            for chord, beats in bar:
                spans.append(Span(chorus, bar_idx, beat, chord, beats))
                beat += beats
    return spans


def _octaves(pc: int) -> list[int]:
    """All MIDI notes in range with pitch class `pc`."""
    return [m for m in range(LOW, HIGH + 1) if m % 12 == pc]


def _place_target(pc: int, prev: int, rng: random.Random) -> int:
    """Pick an octave for `pc` near `prev`, pulled gently toward the middle of the range."""
    below = [m for m in _octaves(pc) if m <= prev]
    above = [m for m in _octaves(pc) if m > prev]
    candidates = ([max(below)] if below else []) + ([min(above)] if above else [])

    def score(m: int) -> float:
        return abs(m - prev) + 0.35 * abs(m - CENTER) + rng.uniform(0, 3)

    return min(candidates, key=score)


def _choose_target_pc(chord: Chord, rng: random.Random, force_root: bool) -> int:
    if force_root:
        return chord.root
    r = rng.random()
    if r < 0.75:
        return chord.root
    if r < 0.9:
        return chord.third
    return chord.fifth


def _choose_approach(
    target: int, chord: Chord, avoid: int | None, near: int, rng: random.Random
) -> int:
    """Pick the note that leads into `target` on the last beat of a span.

    `avoid` is a note the approach must not repeat; `near` is the previous note,
    which the approach must stay within MAX_LEAP of.
    """
    options: list[tuple[int, float]] = [(target - 1, 3.0), (target + 1, 2.0)]
    # Scale step: nearest scale tones of the current chord 1-2 semitones away.
    for step in (-2, -1, 1, 2):
        if (target + step) % 12 in chord.scale:
            options.append((target + step, 1.25))
    # Dominant approach: the target's 5th, above or below.
    options.append((target + 7, 0.75))
    options.append((target - 5, 0.75))

    valid = [
        (m, w)
        for m, w in options
        if LOW <= m <= HIGH and m != avoid and abs(m - near) <= MAX_LEAP
    ]
    if not valid:
        valid = [
            (m, 1.0)
            for m in (target - 1, target + 1)
            if LOW <= m <= HIGH and m != avoid
        ]
    if not valid:  # last resort: chromatic in range
        valid = [(target + 1 if target < HIGH else target - 1, 1.0)]
    notes, weights = zip(*valid, strict=True)
    return rng.choices(notes, weights=weights)[0]


def _approaches(target: int, chord: Chord) -> dict[int, float]:
    """Notes that lead into `target`, with the cost of each."""
    options = {target - 1: 0.0, target + 1: 0.2, target + 7: 1.0, target - 5: 1.0}
    for step in (-2, 2):
        if (target + step) % 12 in chord.scale:
            options[target + step] = 0.4
    return options


def _position_offset(chord: Chord, position: float) -> int | None:
    """Semitones above the root of a scale position (see PATTERNS).

    None if the chord has no such note: a 6 chord has nothing between its 5th and 6th.
    """
    if position % 1:
        below = _position_offset(chord, math.floor(position))
        above = _position_offset(chord, math.ceil(position))
        if below is None or above is None or above - below != 2:
            return None
        return above - 1
    octave, degree = divmod(int(position), 7)
    tones = [(pc - chord.root) % 12 for pc in chord.chord_tones]
    if degree % 2 == 0:
        offset = tones[degree // 2]
    else:
        low, high = tones[degree // 2], tones[degree // 2 + 1]
        between = [
            o for o in ((pc - chord.root) % 12 for pc in chord.scale) if low < o < high
        ]
        if not between:
            return None
        offset = min(between)
    return offset + 12 * octave


def _pattern_lines(
    chord: Chord, start: int
) -> list[tuple[tuple[float, ...], list[int]]]:
    """Every pattern that fits `chord` from the chord tone `start`, with its notes."""
    lines = []
    for pattern in PATTERNS:
        offsets = [_position_offset(chord, p) for p in pattern]
        if None in offsets or (chord.root + offsets[0] - start) % 12:
            continue
        lines.append((pattern, [start + o - offsets[0] for o in offsets]))
    return lines


def _line_cost(notes: list[int]) -> float:
    """Cost of the melodic motion through `notes`."""
    moves = [b - a for a, b in itertools.pairwise(notes)]
    cost = sum(LEAP_COST[abs(m)] for m in moves)
    for a, b in itertools.pairwise(moves):
        if a * b < 0:
            cost += REVERSAL_COST
        elif abs(a) >= 5 and abs(b) >= 5:
            cost += UNRECOVERED_COST
    return cost


def _walk_bar(
    chord: Chord,
    start: int,
    next_pc: int,
    prev: int | None,
    prev_pattern: tuple[float, ...] | None,
    rng: random.Random,
) -> tuple[list[int], int, tuple[float, ...]]:
    """Choose a four-beat bar from `start` and the octave of the next target.

    `prev` is the note before `start`. Returns the notes, the next target and the
    pattern used.
    """
    lead_in = [] if prev is None else [prev]
    choices = []
    costs = []
    for pattern, opening in _pattern_lines(chord, start):
        chromatic = pattern[2] % 1 != 0
        pattern_cost = SAME_PATTERN_COST if pattern == prev_pattern else 0.0
        if opening[2] % 12 not in chord.chord_tones:
            pattern_cost += WEAK_BEAT_3_COST
        for target in _octaves(next_pc):
            for approach, approach_cost in _approaches(target, chord).items():
                line = [*opening, approach]
                if chromatic and approach != opening[2] + 1:
                    continue
                if not all(LOW <= m <= HIGH for m in line):
                    continue
                path = [*line, target]
                if any(
                    a == b or abs(a - b) > MAX_LEAP for a, b in itertools.pairwise(path)
                ):
                    continue
                cost = pattern_cost + approach_cost + _line_cost(lead_in + path)
                cost += REPEAT_COST * (len(line) - len(set(line)))
                cost += REGISTER_COST * abs(target - CENTER)
                choices.append((line, target, pattern))
                costs.append(cost)
    best = min(costs)
    weights = [math.exp((best - c) / TEMPERATURE) for c in costs]
    return rng.choices(choices, weights=weights)[0]


def generate(
    preset: Preset, key: str, choruses: int = 1, seed: int | None = None
) -> list[NoteEvent]:
    """Generate a walking bassline of quarter notes for `choruses` passes through `preset`."""
    if choruses < 1:
        raise ValueError("choruses must be at least 1")
    rng = random.Random(seed)
    spans = _spans(preset, key, choruses)
    first_chord = spans[0].chord

    # Target for the very first span: root near the low-middle of the range.
    current_target = min(_octaves(first_chord.root), key=lambda m: abs(m - 38))
    events: list[NoteEvent] = []
    pattern: tuple[float, ...] | None = None

    for i, span in enumerate(spans):
        if i + 1 < len(spans):
            nxt = spans[i + 1]
            force_root = nxt.bar == 0 and nxt.start_beat == 0
            next_pc = _choose_target_pc(nxt.chord, rng, force_root)
        else:
            # End of the last chorus: lead back to the top of the form.
            next_pc = first_chord.root

        if span.beats == 4:
            prev = events[-1].midi if events else None
            line, next_target, pattern = _walk_bar(
                span.chord, current_target, next_pc, prev, pattern, rng
            )
        else:
            next_target = _place_target(next_pc, current_target, rng)
            line = [current_target]
            if span.beats == 2:
                line.append(
                    _choose_approach(
                        next_target,
                        span.chord,
                        avoid=current_target,
                        near=current_target,
                        rng=rng,
                    )
                )

        for offset, midi in enumerate(line):
            events.append(
                NoteEvent(span.chorus, span.bar, span.start_beat + offset, midi)
            )
        current_target = next_target

    return events
