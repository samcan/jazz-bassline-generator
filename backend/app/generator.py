"""Walking-bass line generator.

Each chord entry in a bar is a "span". For every span:
  * beat 1 is a target chord tone (usually the root),
  * the last beat leads into the next span's target,
  * four-beat spans follow a walking pattern. Every pattern is combined with every way
    into the next target, each result is scored as a whole, and one is picked at random,
    favoring the best scores.
"""

from __future__ import annotations

import itertools
import math
import random
from dataclasses import dataclass
from typing import TypeVar

from .presets import Preset, chords_in_key
from .theory import Chord

T = TypeVar("T")

LOW = 28  # E1, open E string
HIGH = 55  # G3
OPENING = 38  # the line starts on the root nearest D2
MAX_LEAP = 12
BEATS_PER_BAR = 4

# Phrases: the line heads for a high point, then a low one, and so on.
PHRASE_BARS = 4
PHRASE_LOW = 34  # Bb1
PHRASE_HIGH = 47  # B2
PHRASE_VARIATION = 2.0  # each point moves up or down by at most this much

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
    # From the root, with a leap
    (0, 7, 6),
    (0, 7, 4),
    (0, -3, 2),
    (0, 5, 4),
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
    # From the 3rd or 5th, with a leap
    (2, 6, 4),
    (2, -3, 0),
    (4, 0, 2),
    (4, 0, 1),
)

# Extra patterns for a blues. Beat 2 is a blue note, the chord's b3 (1.5) or #4 (3.5),
# and beat 3 resolves it by a half step.
BLUE_PATTERNS: tuple[tuple[float, float, float], ...] = (
    (0, 1.5, 2),
    (0, 3.5, 4),
    (0, -3.5, -3),
    (2, 1.5, 1),
    (2, 3.5, 4),
    (4, 3.5, 3),
    (4, 1.5, 2),
)

# Chance of starting a span on the root, 3rd or 5th.
NEW_CHORD_TARGETS = (0.90, 0.06, 0.04)
REPEATED_CHORD_TARGETS = (0.50, 0.25, 0.25)  # the same chord again
DIM_RESOLUTION_RATE = 0.8

# Scoring: each is a cost, and lower totals are more likely to be picked.
# Cost of moving by 0, 1, 2 ... 12 semitones.
LEAP_COST = (9.0, 0.0, 0.0, 0.2, 0.2, 0.3, 1.5, 0.7, 2.0, 2.0, 3.0, 4.0, 1.2)
REVERSAL_COST = 0.8  # changing direction
LEAP_RECOVERY = 0.6  # taken off when a leap of 5+ is followed by a step back
BLUE_NOTE_COST = 0.0  # a pattern from BLUE_PATTERNS
REPEAT_COST = 4.0  # a pitch heard twice in the same bar
UNRECOVERED_COST = 1.5  # a leap followed by another move of 5+ the same way
SAME_PATTERN_COST = 1.2  # the previous bar's pattern again
WEAK_BEAT_3_COST = 1.3  # a non-chord tone on beat 3
# Beat 2 of a two-beat span. A chord tone a step from the next target costs nothing.
CHORD_TONE_LEAP_COST = 0.8  # a chord tone that isn't a step from the next target
SCALE_NOTE_COST = 0.8  # a step from the next target, in the scale but not the chord
OUTSIDE_NOTE_COST = 2.5  # a half step from the next target, outside the scale
REGISTER_COST = 0.15  # per semitone between the next target and the phrase contour
COMFORTABLE_HIGH = 50  # D3
HIGH_NOTE_COST = 0.5  # per semitone above COMFORTABLE_HIGH, for each note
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


def _phrase_points(bars: int, opening: int, rng: random.Random) -> list[float]:
    """Register to aim for at the start of each phrase, and at the end of the line.

    The line starts on `opening`, and returns to it so it can loop.
    """
    points: list[float] = [opening]
    for phrase in range(1, math.ceil(bars / PHRASE_BARS)):
        goal = PHRASE_HIGH if phrase % 2 else PHRASE_LOW
        points.append(goal + rng.uniform(-PHRASE_VARIATION, PHRASE_VARIATION))
    return [*points, opening]


def _contour(points: list[float], bar: float) -> float:
    """Register to aim for at `bar`, counted from the start of the line."""
    phrase, progress = divmod(bar / PHRASE_BARS, 1)
    index = min(int(phrase), len(points) - 2)
    if index < phrase:
        return points[-1]
    return points[index] + (points[index + 1] - points[index]) * progress


def _register_cost(line: list[int], target: int, register: float) -> float:
    """Cost of straying from the phrase contour, and of playing very high."""
    too_high = sum(max(0, m - COMFORTABLE_HIGH) for m in line)
    return REGISTER_COST * abs(target - register) + HIGH_NOTE_COST * too_high


def _choose_target_pc(
    prev: Chord, chord: Chord, rng: random.Random, force_root: bool
) -> int:
    """Pick the chord tone that starts `chord`, coming from `prev`."""
    if force_root:
        return chord.root
    # A passing diminished chord resolves up a half step: Edim7 to F, the 5th of Bb6.
    resolution = (prev.root + 1) % 12
    if (
        prev.quality == "dim7"
        and resolution in (chord.third, chord.fifth)
        and rng.random() < DIM_RESOLUTION_RATE
    ):
        return resolution
    weights = REPEATED_CHORD_TARGETS if prev == chord else NEW_CHORD_TARGETS
    return rng.choices((chord.root, chord.third, chord.fifth), weights=weights)[0]


def _contradicts(chord: Chord, midi: int) -> bool:
    """Whether a note is the major 3rd of a minor or diminished chord."""
    return (chord.third - chord.root) % 12 == 3 and (midi - chord.root) % 12 == 4


def _approaches(target: int, chord: Chord) -> dict[int, float]:
    """Notes that lead into `target`, with the cost of each."""
    options = {target - 1: 0.0, target + 1: 0.2, target + 7: 1.0, target - 5: 1.0}
    for step in (-2, 2):
        if (target + step) % 12 in chord.scale:
            options[target + step] = 0.4
    return {m: cost for m, cost in options.items() if not _contradicts(chord, m)}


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
    chord: Chord, start: int, blues: bool = False
) -> list[tuple[tuple[float, ...], list[int]]]:
    """Every pattern that fits `chord` from the chord tone `start`, with its notes."""
    lines = []
    for pattern in PATTERNS + BLUE_PATTERNS if blues else PATTERNS:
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
            if abs(a) >= 5 and abs(b) <= 2:
                cost -= LEAP_RECOVERY
        elif abs(a) >= 5 and abs(b) >= 5:
            cost += UNRECOVERED_COST
    return cost


def _playable(path: list[int]) -> bool:
    """In range, with no repeated notes and no leap over an octave."""
    return all(LOW <= m <= HIGH for m in path) and all(
        0 < abs(a - b) <= MAX_LEAP for a, b in itertools.pairwise(path)
    )


def _pick(choices: list[T], costs: list[float], rng: random.Random) -> T:
    """Pick one choice at random, favoring the lowest costs."""
    best = min(costs)
    weights = [math.exp((best - c) / TEMPERATURE) for c in costs]
    return rng.choices(choices, weights=weights)[0]


def _walk_bar(
    chord: Chord,
    start: int,
    targets: list[int],
    register: float,
    prev: int | None,
    prev_pattern: tuple[float, ...] | None,
    rng: random.Random,
    blues: bool = False,
) -> tuple[list[int], int, tuple[float, ...]]:
    """Choose a four-beat bar from `start`, and the next target from `targets`.

    `register` is the pitch the phrase is heading for, and `prev` is the note before `start`. Returns the notes, the next target and the
    pattern used.
    """
    lead_in = [] if prev is None else [prev]
    choices = []
    costs = []
    for pattern, opening in _pattern_lines(chord, start, blues):
        chromatic = pattern[2] % 1 != 0
        pattern_cost = SAME_PATTERN_COST if pattern == prev_pattern else 0.0
        if pattern in BLUE_PATTERNS:
            pattern_cost += BLUE_NOTE_COST
        if opening[2] % 12 not in chord.chord_tones:
            pattern_cost += WEAK_BEAT_3_COST
        for target in targets:
            for approach, approach_cost in _approaches(target, chord).items():
                line = [*opening, approach]
                if chromatic and approach != opening[2] + 1:
                    continue
                path = [*line, target]
                if not _playable(path):
                    continue
                cost = pattern_cost + approach_cost + _line_cost(lead_in + path)
                cost += REPEAT_COST * (len(line) - len(set(line)))
                cost += _register_cost(line, target, register)
                choices.append((line, target, pattern))
                costs.append(cost)
    if not choices:  # a single target too far away: use its other octaves
        targets = _octaves(targets[0] % 12)
        return _walk_bar(
            chord, start, targets, register, prev, prev_pattern, rng, blues
        )
    return _pick(choices, costs, rng)


def _walk_half_bar(
    chord: Chord,
    start: int,
    targets: list[int],
    register: float,
    prev: int | None,
    rng: random.Random,
) -> tuple[list[int], int]:
    """Choose a two-beat span from `start`, and the next target from `targets`."""
    lead_in = [] if prev is None else [prev]
    choices = []
    costs = []
    for target in targets:
        for note in range(LOW, HIGH + 1):
            path = [start, note, target]
            if _contradicts(chord, note) or not _playable(path):
                continue
            chord_tone = note % 12 in chord.chord_tones
            step = abs(note - target) <= 2
            if chord_tone:
                cost = 0.0 if step else CHORD_TONE_LEAP_COST
            elif step and note % 12 in chord.scale:
                cost = SCALE_NOTE_COST
            elif abs(note - target) == 1:
                cost = OUTSIDE_NOTE_COST
            else:
                continue
            cost += _line_cost(lead_in + path)
            cost += _register_cost([start, note], target, register)
            choices.append(([start, note], target))
            costs.append(cost)
    return _pick(choices, costs, rng)


def generate(
    preset: Preset, key: str, choruses: int = 1, seed: int | None = None
) -> list[NoteEvent]:
    """Generate a walking bassline of quarter notes for `choruses` passes through `preset`."""
    if choruses < 1:
        raise ValueError("choruses must be at least 1")
    rng = random.Random(seed)
    spans = _spans(preset, key, choruses)
    first_chord = spans[0].chord

    opening = min(_octaves(first_chord.root), key=lambda m: abs(m - OPENING))
    points = _phrase_points(choruses * preset.bars_count, opening, rng)
    current_target = opening
    events: list[NoteEvent] = []
    pattern: tuple[float, ...] | None = None

    for i, span in enumerate(spans):
        if i + 1 < len(spans):
            nxt = spans[i + 1]
            force_root = nxt.bar == 0 and nxt.start_beat == 0
            next_pc = _choose_target_pc(span.chord, nxt.chord, rng, force_root)
            targets = _octaves(next_pc)
        else:
            # End of the last chorus: lead back to the note the line started on. In
            # loop mode every chorus is a new line, and they all start there.
            targets = [opening]
        end_bar = (
            span.chorus * preset.bars_count
            + span.bar
            + (span.start_beat + span.beats) / BEATS_PER_BAR
        )
        register = _contour(points, end_bar)

        prev = events[-1].midi if events else None
        if span.beats == 4:
            line, next_target, pattern = _walk_bar(
                span.chord,
                current_target,
                targets,
                register,
                prev,
                pattern,
                rng,
                preset.blues,
            )
        elif span.beats == 2:
            line, next_target = _walk_half_bar(
                span.chord, current_target, targets, register, prev, rng
            )
        else:
            line = [current_target]
            next_target = min(
                targets, key=lambda m: abs(m - current_target) or MAX_LEAP
            )

        for offset, midi in enumerate(line):
            events.append(
                NoteEvent(span.chorus, span.bar, span.start_beat + offset, midi)
            )
        current_target = next_target

    return events
