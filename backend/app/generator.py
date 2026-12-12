"""Walking-bass line generator.

Each chord entry in a bar is a "span". In a four-beat span:
  * beat 1 is the root,
  * beats 2 and 3 are an arpeggio of the chord, in any octaves, or a scale walk,
  * beat 4 is a step (diatonic or chromatic) above or below the next bar's root.

Two-beat spans have a target chord tone and a note that leads into the next one. Every
possible line for a span is scored, and one is picked at random, favoring the best
scores. Each bar usually keeps moving in the same direction as the bar before it.
"""

from __future__ import annotations

import itertools
import math
import random
from dataclasses import dataclass
from typing import TypeVar

from .presets import Preset, chords_in_key
from .theory import BLUES_INTERVALS, Chord

T = TypeVar("T")

LOW = 28  # E1, open E string
HIGH = 55  # G3
CENTER = 40  # E2: the line is gently pulled toward it
OPENING = 38  # the line starts on the root nearest D2
MAX_LEAP = 12
BEATS_PER_BAR = 4

# Chance that a bar moves in the same direction as the bar before it.
KEEP_DIRECTION_RATE = 0.66

# Chance that a chord starting mid-bar starts on its root, 3rd or 5th. Beat 1 of a bar
# is always the root.
MID_BAR_TARGETS = (0.90, 0.06, 0.04)

MAX_INTO_BEAT_4 = 4  # beat 3 must be at most a major 3rd from beat 4

# Scoring: each is a cost, and lower totals are more likely to be picked.
# Cost of moving by 0, 1, 2 ... 12 semitones.
LEAP_COST = (9.0, 0.0, 0.0, 0.2, 0.2, 0.3, 1.5, 0.7, 1.0, 1.0, 3.0, 4.0, 1.2)
REVERSAL_COST = 1.1  # changing direction
UNRECOVERED_COST = 1.5  # a leap followed by another move of 5+ the same way
LEAP_RECOVERY = 0.6  # taken off when a leap of 5+ is followed by a step back
SCALE_WALK_COST = 0.0  # a scale walk instead of an arpeggio
OCTAVE_SHIFT_COST = 0.8  # a walk that jumps an octave after beat 1 and carries on
SEVENTH_COST = 0.8  # an arpeggio using the 7th (or 6th) instead of the 3rd or 5th
REPEAT_COST = 4.0  # a pitch heard twice in the same bar
SAME_SHAPE_COST = 1.0  # beats 1-3 have the same shape as in the previous bar
# Beat 2 of a two-beat span. A chord tone a step from the next target costs nothing.
CHORD_TONE_LEAP_COST = 0.8  # a chord tone that isn't a step from the next target
SCALE_NOTE_COST = 0.8  # a step from the next target, in the scale but not the chord
OUTSIDE_NOTE_COST = 2.5  # a half step from the next target, outside the scale
REGISTER_COST = 0.15  # per semitone between the next target and CENTER
COMFORTABLE_HIGH = 50  # D3
HIGH_NOTE_COST = 2.0  # per semitone above COMFORTABLE_HIGH, for each note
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


def _register_cost(line: list[int], target: int) -> float:
    """Cost of straying from the middle of the range, and of playing very high."""
    too_high = sum(max(0, m - COMFORTABLE_HIGH) for m in [*line, target])
    return REGISTER_COST * abs(target - CENTER) + HIGH_NOTE_COST * too_high


def _choose_target_pc(chord: Chord, start_beat: int, rng: random.Random) -> int:
    """Pick the chord tone that starts `chord`: always the root on beat 1."""
    if start_beat == 0:
        return chord.root
    tones = (chord.root, chord.third, chord.fifth)
    return rng.choices(tones, weights=MID_BAR_TARGETS)[0]


def _contradicts(chord: Chord, midi: int) -> bool:
    """Whether a note is the major 3rd of a minor or diminished chord."""
    return (chord.third - chord.root) % 12 == 3 and (midi - chord.root) % 12 == 4


def _approaches(target: int, chord: Chord) -> dict[int, float]:
    """Notes a step from `target`, chromatic or in the chord's scale, with their costs."""
    options = {target - 1: 0.0, target + 1: 0.2}
    for step in (-2, 2):
        if (target + step) % 12 in chord.scale:
            options[target + step] = 0.2
    return {m: cost for m, cost in options.items() if not _contradicts(chord, m)}


def _openings(
    chord: Chord, root: int, blues: bool
) -> list[tuple[list[int], int | None, float]]:
    """Every way to play beats 1-3 from `root`.

    Each has its notes, the note that beat 4 must be (None for any), and its cost.
    """
    openings = []

    # Two other chord tones, each in any octave near the root: C E G can also be C with
    # the E and G below it.
    for a, b in itertools.permutations(chord.chord_tones[1:], 2):
        cost = SEVENTH_COST if chord.chord_tones[3] in (a, b) else 0.0
        for second, third in itertools.product(_octaves(a), _octaves(b)):
            if max(abs(second - root), abs(third - root)) <= MAX_LEAP:
                openings.append(([root, second, third], None, cost))

    # The next two notes of a scale, up or down: the chord's own (Mixolydian for a
    # dominant 7th) and, on a blues, the blues scale.
    scales = [sorted((pc - chord.root) % 12 for pc in chord.scale)]
    if blues:
        scales.append(list(BLUES_INTERVALS))
    walks: list[tuple[int, int, int | None]] = []
    for scale in scales:
        walks.append((scale[1], scale[2], None))
        walks.append((scale[-1] - 12, scale[-2] - 12, None))
    # Up to a major 3rd through the b3, which has to carry on to the 3rd: C D D# E.
    if (chord.third - chord.root) % 12 == 4 and (chord.root + 2) % 12 in chord.scale:
        walks.append((2, 3, 4))

    for second, third, fourth in walks:
        # A rising walk can drop an octave after beat 1 and carry on rising (C3 D2 E2),
        # and a falling one can jump up.
        jump = -12 if second > 0 else 12
        for shift in (0, jump):
            notes = [root, root + second + shift, root + third + shift]
            forced = None if fourth is None else root + fourth + shift
            cost = SCALE_WALK_COST
            if shift:
                # Charge a fixed price instead of the usual one for the leap.
                cost += OCTAVE_SHIFT_COST - LEAP_COST[abs(second + shift)]
            openings.append((notes, forced, cost))
    return openings


def _direction(a: int, b: int) -> int:
    return 1 if b > a else -1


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


def _pick(choices: list[tuple[T, float]], rng: random.Random) -> T:
    """Pick one of the (choice, cost) pairs at random, favoring the lowest costs."""
    costs = [cost for _, cost in choices]
    best = min(costs)
    weights = [math.exp((best - c) / TEMPERATURE) for c in costs]
    return rng.choices(choices, weights=weights)[0][0]


def _walk_bar(
    chord: Chord,
    root: int,
    targets: list[int],
    prev: list[int],
    direction: int | None,
    rng: random.Random,
    blues: bool = False,
) -> tuple[list[int], int]:
    """Choose a four-beat bar from `root`, and the next target from `targets`.

    `prev` is the notes so far, and `direction` the way to move from beat 2 to beat 3 if possible: 1 is up, -1 down.
    """
    prev_shape = [m - prev[-4] for m in prev[-4:-1]] if len(prev) >= 4 else None
    choices = []
    for opening, forced, opening_cost in _openings(chord, root, blues):
        if [m - root for m in opening] == prev_shape:
            opening_cost += SAME_SHAPE_COST
        for target in targets:
            for approach, approach_cost in _approaches(target, chord).items():
                line = [*opening, approach]
                path = [*line, target]
                if forced is not None and approach != forced:
                    continue
                if not _playable(path) or abs(approach - line[2]) > MAX_INTO_BEAT_4:
                    continue
                cost = opening_cost + approach_cost + _line_cost(prev[-1:] + path)
                cost += REPEAT_COST * (len(line) - len(set(line)))
                cost += _register_cost(line, target)
                choices.append(((line, target), cost))
    if not choices:  # a single target too far away: use its other octaves
        targets = _octaves(targets[0] % 12)
        return _walk_bar(chord, root, targets, prev, direction, rng, blues)
    keep = [c for c in choices if _direction(*c[0][0][1:3]) == direction]
    return _pick(keep or choices, rng)


def _walk_half_bar(
    chord: Chord,
    start: int,
    targets: list[int],
    prev: list[int],
    direction: int | None,
    rng: random.Random,
    ends_bar: bool = False,
) -> tuple[list[int], int]:
    """Choose a two-beat span from `start`, and the next target from `targets`.

    If it `ends_bar`, its second note is beat 4, which must be a step from the target.
    """
    choices = []
    for target in targets:
        for note in range(LOW, HIGH + 1):
            path = [start, note, target]
            if _contradicts(chord, note) or not _playable(path):
                continue
            chord_tone = note % 12 in chord.chord_tones
            step = abs(note - target) <= 2
            if ends_bar and not step:
                continue
            if chord_tone:
                cost = 0.0 if step else CHORD_TONE_LEAP_COST
            elif step and note % 12 in chord.scale:
                cost = SCALE_NOTE_COST
            elif abs(note - target) == 1:
                cost = OUTSIDE_NOTE_COST
            else:
                continue
            cost += _line_cost(prev[-1:] + path)
            cost += _register_cost([start, note], target)
            choices.append((([start, note], target), cost))
    keep = [c for c in choices if _direction(*c[0][0]) == direction]
    return _pick(keep or choices, rng)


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
    current_target = opening
    events: list[NoteEvent] = []
    played: list[int] = []
    direction: int | None = None  # the way the current bar moves

    for i, span in enumerate(spans):
        if i + 1 < len(spans):
            nxt = spans[i + 1]
            targets = _octaves(_choose_target_pc(nxt.chord, nxt.start_beat, rng))
        else:
            # End of the last chorus: lead back to the note the line started on. In
            # loop mode every chorus is a new line, and they all start there.
            targets = [opening]
        end_beat = span.start_beat + span.beats
        if (
            span.start_beat == 0
            and direction is not None
            and rng.random() >= KEEP_DIRECTION_RATE
        ):
            direction = -direction

        line = [current_target]
        if span.beats == 4:
            line, next_target = _walk_bar(
                span.chord,
                current_target,
                targets,
                played,
                direction,
                rng,
                preset.blues,
            )
            direction = _direction(line[1], line[2])
        elif span.beats == 2:
            line, next_target = _walk_half_bar(
                span.chord,
                current_target,
                targets,
                played,
                direction,
                rng,
                ends_bar=end_beat == BEATS_PER_BAR,
            )
            if span.start_beat == 0:
                direction = _direction(line[0], line[1])
        else:
            next_target = min(
                targets, key=lambda m: abs(m - current_target) or MAX_LEAP
            )

        for offset, midi in enumerate(line):
            events.append(
                NoteEvent(span.chorus, span.bar, span.start_beat + offset, midi)
            )
        played += line
        current_target = next_target

    return events
