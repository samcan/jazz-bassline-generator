"""Walking-bass line generator.

Each chord entry in a bar is a "span". Every span is planned towards the note that
starts the next one:
  * a four-beat span plays a named pattern, either from PATTERNS (walks, arpeggios,
    the boogie) or one whose last two beats close in on the next note (enclosures and
    double chromatics),
  * a two-beat span plays its chord's root and a note that leads into the next root.

Patterns that fit are weighted by how common they should be and by whether they keep
the line in a comfortable part of the range, then one is picked at random.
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
CENTER = 40  # E2: the line is gently pulled toward it
OPENING = 38  # the line starts on the root nearest D2
MAX_LEAP = 12
BEATS_PER_BAR = 4

# How far the next bar's first note is above this chord's root, in semitones.
SAME = 0
UP_4TH = 5
UP_5TH = 7  # also down a 4th


@dataclass(frozen=True)
class Pattern:
    """A one-bar pattern, written as degrees of the chord (see `_degree`)."""

    name: str
    degrees: str
    movements: tuple[int, ...]  # the movements it leads into
    weight: float


PATTERNS = (
    Pattern("walk up", "1 2 b3 M3", (UP_4TH,), 8.0),
    Pattern("walk up to the 5th", "1 2 3 #4", (UP_5TH,), 4.0),
    Pattern("walk down to the 5th", "1 b7- 6- b6-", (UP_5TH,), 4.0),
    Pattern("arpeggio", "1 3 5 7", (SAME,), 2.0),
    Pattern("scalar", "1 2 3 5", (SAME, UP_4TH), 1.5),
    Pattern("scale down", "1 b7- 6- 5-", (SAME, UP_4TH), 1.5),
)
# Beats 3 and 4 close in on the next note; beat 2 is a chord tone.
ENCLOSURE_WEIGHT = 1.0
DOUBLE_CHROMATIC_WEIGHT = 1.0
# Other movements: 1 3 5, then a half step from the next note.
TRIAD = "1 3 5"
TRIAD_WEIGHT = 3.0

# The boogie takes two bars of one chord.
BOOGIE = Pattern("boogie", "1 3 5 6", (), 1.0)
BOOGIE_BACK = Pattern("boogie back", "b7 6 5 3", (), 1.0)
BOOGIE_RATE = 0.25  # chance of starting it on a bar where it fits

COMFORTABLE_HIGH = 50  # D3
REGISTER_SPREAD = 8.0  # semitones from CENTER; smaller keeps closer to the middle
AWKWARD = 0.02  # weight factor for going above COMFORTABLE_HIGH, or leaping over a 5th
PERFECT_5TH = 7

# Chance that a chord starting mid-bar starts on its root, 3rd or 5th. Beat 1 of a bar
# is always the root.
MID_BAR_TARGETS = (0.90, 0.06, 0.04)

MAX_INTO_BEAT_4 = 4  # a triad ends at most a major 3rd from beat 4

# Scoring: each is a cost, and lower totals are more likely to be picked.
# Cost of moving by 0, 1, 2 ... 12 semitones.
LEAP_COST = (9.0, 0.0, 0.0, 0.2, 0.2, 0.3, 1.5, 0.7, 1.0, 1.0, 3.0, 4.0, 1.2)
REVERSAL_COST = 1.1  # changing direction
UNRECOVERED_COST = 1.5  # a leap followed by another move of 5+ the same way
LEAP_RECOVERY = 0.6  # taken off when a leap of 5+ is followed by a step back
# Beat 2 of a two-beat span. A chord tone a step from the next target costs nothing.
CHORD_TONE_LEAP_COST = 0.8  # a chord tone that isn't a step from the next target
SCALE_NOTE_COST = 0.8  # a step from the next target, in the scale but not the chord
OUTSIDE_NOTE_COST = 2.5  # a half step from the next target, outside the scale
REGISTER_COST = 0.15  # per semitone between the next target and CENTER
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


@dataclass(frozen=True)
class Candidate:
    """One way to play a bar."""

    name: str
    notes: list[int]
    target: int  # the next bar's first note
    weight: float  # of the pattern
    quality: float  # how well these octaves suit the range, 0-1


def _degree(chord: Chord, name: str) -> int:
    """Semitones from the root to a degree; a trailing "-" is an octave lower.

    3, 5 and 7 are the chord's own 3rd, 5th and 7th (or 6th, for a 6 chord); 2, 6 and b7
    come from its scale, and b6 is a half step below that 6. M3 and the others are fixed.
    """
    scale = sorted((pc - chord.root) % 12 for pc in chord.scale)
    _, third, fifth, seventh = ((pc - chord.root) % 12 for pc in chord.chord_tones)
    degrees = {
        "1": 0,
        "2": scale[1],
        "b3": 3,
        "M3": 4,
        "3": third,
        "#4": 6,
        "5": fifth,
        "b6": scale[-2] - 1,
        "6": scale[-2],
        "b7": scale[-1],
        "7": seventh,
    }
    return degrees[name.rstrip("-")] - 12 * name.count("-")


def _realize(chord: Chord, degrees: str, start: int) -> list[int] | None:
    """The notes of a pattern from `start`, or None if it starts on another degree."""
    offsets = [_degree(chord, d) for d in degrees.split()]
    if (chord.root + offsets[0] - start) % 12:
        return None
    return [start + offset - offsets[0] for offset in offsets]


def _quality(notes: list[int], target: int, leaps: list[int]) -> float:
    """How well a bar suits the range: 1 for a comfortable one near CENTER."""
    quality = math.exp(-abs(target - CENTER) / REGISTER_SPREAD)
    if max(*notes, target) > COMFORTABLE_HIGH:
        quality *= AWKWARD
    if any(abs(leap) > PERFECT_5TH for leap in leaps):
        quality *= AWKWARD
    return quality


def _landings(last: int, targets: list[int]) -> list[int]:
    """The targets that `last` leads to: the one a step away, or else as its 5th."""
    steps = [t for t in targets if 0 < abs(t - last) <= 2]
    return steps or [t for t in targets if t - last in (5, -7)]


def _connector(chord: Chord, start: int, following: list[int]) -> int | None:
    """A chord tone for beat 2, as near as possible to beats 1 and 3."""
    options = [
        m
        for m in range(LOW, HIGH + 1)
        if m % 12 in chord.chord_tones
        and m % 12 != start % 12
        and m not in following
        and abs(m - start) <= MAX_LEAP
        and abs(m - following[0]) <= MAX_LEAP
    ]

    def distance(m: int) -> int:
        seventh = m % 12 == chord.chord_tones[3]  # the 3rd and 5th are plainer
        return abs(m - start) + abs(m - following[0]) + seventh

    return min(options, key=distance, default=None)


def _candidates(chord: Chord, start: int, targets: list[int]) -> list[Candidate]:
    """Every pattern that gets from `start` to one of `targets`."""
    found = []

    def add(name: str, notes: list[int], target: int, weight: float) -> None:
        path = [*notes, target]
        if _playable(path):
            leaps = [b - a for a, b in itertools.pairwise(path)]
            quality = _quality(notes, target, leaps)
            found.append(Candidate(name, notes, target, weight, quality))

    movement = (targets[0] - chord.root) % 12
    for pattern in PATTERNS:
        notes = _realize(chord, pattern.degrees, start)
        if notes and movement in pattern.movements:
            for target in _landings(notes[-1], targets):
                add(pattern.name, notes, target, pattern.weight)

    triad = _realize(chord, TRIAD, start)
    if triad and movement not in (SAME, UP_4TH, UP_5TH):
        for target, side in itertools.product(targets, (-1, 1)):
            if abs(target + side - triad[-1]) <= MAX_INTO_BEAT_4:
                add("triad", [*triad, target + side], target, TRIAD_WEIGHT)

    for target in targets:
        above = 2 if (target + 2) % 12 in chord.scale else 1
        for name, weight, ending in (
            ("enclosure", ENCLOSURE_WEIGHT, [target + above, target - 1]),
            ("double chromatic", DOUBLE_CHROMATIC_WEIGHT, [target - 2, target - 1]),
            ("double chromatic", DOUBLE_CHROMATIC_WEIGHT, [target + 2, target + 1]),
        ):
            second = _connector(chord, start, [*ending, target])
            if second is not None:
                add(name, [start, second, *ending], target, weight)
    return found


def _choose(candidates: list[Candidate], rng: random.Random) -> Candidate:
    """Pick a pattern, then the octaves to play it in."""
    by_name: dict[str, list[Candidate]] = {}
    for c in candidates:
        by_name.setdefault(c.name, []).append(c)
    groups = list(by_name.values())
    weights = [max(c.weight * c.quality for c in group) for group in groups]
    group = rng.choices(groups, weights=weights)[0]
    return rng.choices(group, weights=[c.quality for c in group])[0]


def _walk_bar(
    chord: Chord,
    start: int,
    targets: list[int],
    prev_name: str | None,
    rng: random.Random,
) -> Candidate:
    """Choose a four-beat pattern from `start` to one of `targets`."""
    candidates = _candidates(chord, start, targets)
    if not candidates:  # a single target too far away: use its other octaves
        candidates = _candidates(chord, start, _octaves(targets[0] % 12))
    fresh = [c for c in candidates if c.name != prev_name]
    if any(c.quality > AWKWARD for c in fresh):
        candidates = fresh
    return _choose(candidates, rng)


def _boogie_fits(spans: list[Span], i: int) -> bool:
    """Whether bars `i` and `i + 1` are one chord, going on to the same root or a 4th up."""
    if i + 2 >= len(spans):
        return False
    first, second, after = spans[i : i + 3]
    return (
        first.beats == second.beats == 4
        and first.chord == second.chord
        and second.bar != 0
        and (after.chord.root - first.chord.root) % 12 in (SAME, UP_4TH)
    )


def _start_boogie(chord: Chord, start: int) -> list[Candidate]:
    """The boogie's first bar from `start`, if it stays in a comfortable range."""
    notes = _realize(chord, BOOGIE.degrees, start)
    if notes is None:
        return []
    target = start + _degree(chord, BOOGIE_BACK.degrees.split()[0])
    if target > COMFORTABLE_HIGH:
        return []
    return [Candidate(BOOGIE.name, notes, target, BOOGIE.weight, 1.0)]


def _finish_boogie(chord: Chord, start: int, targets: list[int]) -> list[Candidate]:
    """The boogie's second bar, from the b7 back down."""
    notes = _realize(chord, BOOGIE_BACK.degrees, start)
    assert notes is not None
    return [
        Candidate(BOOGIE_BACK.name, notes, t, 1.0, _quality(notes, t, []))
        for t in targets
        if 0 < abs(t - notes[-1]) <= PERFECT_5TH
    ]


def _walk_half_bar(
    chord: Chord,
    start: int,
    targets: list[int],
    prev: list[int],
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
    return _pick(choices, rng)


@dataclass(frozen=True)
class PlayedSpan:
    span: Span
    pattern: str | None  # the name of a four-beat pattern
    notes: list[int]


def _compose(
    preset: Preset, key: str, choruses: int, seed: int | None
) -> list[PlayedSpan]:
    """The line, span by span, with the pattern each bar uses."""
    rng = random.Random(seed)
    spans = _spans(preset, key, choruses)
    first_chord = spans[0].chord
    opening = min(_octaves(first_chord.root), key=lambda m: abs(m - OPENING))
    current = opening
    played: list[PlayedSpan] = []
    name: str | None = None

    for i, span in enumerate(spans):
        if i + 1 < len(spans):
            nxt = spans[i + 1]
            targets = _octaves(_choose_target_pc(nxt.chord, nxt.start_beat, rng))
        else:
            # End of the last chorus: lead back to the note the line started on. In
            # loop mode every chorus is a new line, and they all start there.
            targets = [opening]

        if span.beats == 4:
            boogie: list[Candidate] = []
            if name == BOOGIE.name:
                boogie = _finish_boogie(span.chord, current, targets)
            elif _boogie_fits(spans, i) and rng.random() < BOOGIE_RATE:
                boogie = _start_boogie(span.chord, current)
            if boogie:
                chosen = _choose(boogie, rng)
            else:
                chosen = _walk_bar(span.chord, current, targets, name, rng)
            name, notes, next_note = chosen.name, chosen.notes, chosen.target
        elif span.beats == 2:
            name = None
            before = played[-1].notes if played else []
            ends_bar = span.start_beat + span.beats == BEATS_PER_BAR
            notes, next_note = _walk_half_bar(
                span.chord, current, targets, before, rng, ends_bar
            )
        else:
            name = None
            notes = [current]
            next_note = min(targets, key=lambda m: abs(m - notes[0]) or MAX_LEAP)

        played.append(PlayedSpan(span, name, notes))
        current = next_note

    return played


def generate(
    preset: Preset, key: str, choruses: int = 1, seed: int | None = None
) -> list[NoteEvent]:
    """Generate a walking bassline of quarter notes for `choruses` passes through `preset`."""
    if choruses < 1:
        raise ValueError("choruses must be at least 1")
    return [
        NoteEvent(p.span.chorus, p.span.bar, p.span.start_beat + offset, midi)
        for p in _compose(preset, key, choruses, seed)
        for offset, midi in enumerate(p.notes)
    ]
