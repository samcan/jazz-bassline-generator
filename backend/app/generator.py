"""Walking-bass line generator.

Each chord entry in a bar is a "span". Every span is planned towards the note that
starts the next one:
  * a four-beat span plays a named pattern, either from PATTERNS (walks, arpeggios,
    the boogie) or one whose last two beats close in on the next note (enclosures and
    double chromatics),
  * a two-beat span plays its chord's root and a note that leads into the next root.
The last bar leads back to the top or, if the line ends there, lands on its root.

Patterns that fit are weighted by how common they should be and by whether they keep
the line in a comfortable part of the range, then one is picked at random.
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
    # For bars that start on the 5th or 3rd
    Pattern("5th up to the root", "5 6 b7 M7", (SAME,), 3.0),
    Pattern("3rd up to the root", "3 5 6 M7", (SAME,), 2.0),
    Pattern("3rd down to the root", "3 b3 2 b2", (SAME,), 3.0),
)
# Beats 3 and 4 close in on the next note; beat 2 is a chord tone.
ENCLOSURE_WEIGHT = 0.7
DOUBLE_CHROMATIC_WEIGHT = 0.7
# Other movements: 1 3 5, then a half step from the next note.
TRIAD = "1 3 5"
TRIAD_WEIGHT = 3.0

# The boogie takes two bars of one chord.
BOOGIE = Pattern("boogie", "1 3 5 6", (), 1.0)
BOOGIE_BACK = Pattern("boogie back", "b7 6 5 3", (), 1.0)
BOOGIE_RATE = 0.25  # chance of starting it on a bar where it fits

# The last bar of a line that ends, if one chord fills it: from the root to the root.
ENDINGS = (
    Pattern("ending up", "1 3 5 1+", (), 1.0),
    Pattern("ending down", "1 5- 3- 1-", (), 1.0),
    Pattern("ending on the same root", "1 b7- 5- 1", (), 1.0),
)

COMFORTABLE_HIGH = 50  # D3
REGISTER_SPREAD = 8.0  # semitones from CENTER; smaller keeps closer to the middle
AWKWARD = 0.02  # weight factor for going above COMFORTABLE_HIGH, or leaping over a 5th
PERFECT_5TH = 7
# How often a rising pattern drops an octave after beat 1 when it doesn't have to. It
# always does when it would otherwise go above COMFORTABLE_HIGH.
OCTAVE_DROP_RATE = 0.1

MAX_INTO_BEAT_4 = 4  # a triad ends at most a major 3rd from beat 4

# Chance that a bar starts on the 3rd or 5th when its chord repeats the bar before.
REPEATED_CHORD_START_RATE = 0.2

# The second note of a two-beat chord. A note that does two jobs gets both weights.
HALF_STEP_BELOW_WEIGHT = 4.0
SCALE_STEP_WEIGHT = 2.0
HALF_STEP_ABOVE_WEIGHT = 1.5
THIRD_WEIGHT = 1.5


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


def _playable(path: list[int]) -> bool:
    """In range, with no repeated notes and no leap over an octave."""
    return all(LOW <= m <= HIGH for m in path) and all(
        0 < abs(a - b) <= MAX_LEAP for a, b in itertools.pairwise(path)
    )


@dataclass(frozen=True)
class Candidate:
    """One way to play a bar."""

    name: str
    notes: list[int]
    target: int  # the next bar's first note
    weight: float  # of the pattern
    quality: float  # how well these octaves suit the range, 0-1


def _degree(chord: Chord, name: str) -> int:
    """Semitones from the root to a degree; a trailing "-" is an octave lower, "+" higher.

    3, 5 and 7 are the chord's own 3rd, 5th and 7th (or 6th, for a 6 chord); 2, 6 and b7
    come from its scale, and b6 is a half step below that 6. M3 and the others are fixed.
    """
    scale = sorted((pc - chord.root) % 12 for pc in chord.scale)
    _, third, fifth, seventh = ((pc - chord.root) % 12 for pc in chord.chord_tones)
    degrees = {
        "1": 0,
        "b2": 1,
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
        "M7": 11,
    }
    octaves = name.count("+") - name.count("-")
    return degrees[name.rstrip("+-")] + 12 * octaves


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


def _registers(notes: list[int], highest: int) -> list[tuple[list[int], float]]:
    """A pattern as written and, if it rises, with an octave drop after beat 1.

    After the drop the line carries on rising: C3 D2 Eb2 E2. Each comes with its share
    of the pattern's quality. `highest` is the highest note the pattern reaches or
    leads to.
    """
    if notes != sorted(notes) or notes[1] - 12 < LOW:
        return [(notes, 1.0)]
    dropped = [notes[0], *(m - 12 for m in notes[1:])]
    if highest > COMFORTABLE_HIGH:
        return [(notes, AWKWARD), (dropped, 1.0)]
    return [(notes, 1.0 - OCTAVE_DROP_RATE), (dropped, OCTAVE_DROP_RATE)]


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

    def add(
        name: str, notes: list[int], target: int, weight: float, share: float | None
    ) -> None:
        """Add a bar. `share` is for fixed patterns, whose leaps are all intended."""
        path = [*notes, target]
        if _playable(path):
            leaps = (
                [b - a for a, b in itertools.pairwise(path)] if share is None else []
            )
            quality = _quality(notes, target, leaps) * (1.0 if share is None else share)
            found.append(Candidate(name, notes, target, weight, quality))

    movement = (targets[0] - chord.root) % 12
    for pattern in PATTERNS:
        written = _realize(chord, pattern.degrees, start)
        if written and movement in pattern.movements:
            for notes, share in _registers(written, written[-1] + 1):
                for target in _landings(notes[-1], targets):
                    add(pattern.name, notes, target, pattern.weight, share)

    triad = _realize(chord, TRIAD, start)
    if triad and movement not in (SAME, UP_4TH, UP_5TH):
        for notes, share in _registers(triad, triad[-1] + 1):
            for target, side in itertools.product(targets, (-1, 1)):
                if abs(target + side - notes[-1]) <= MAX_INTO_BEAT_4:
                    bar = [*notes, target + side]
                    add("triad", bar, target, TRIAD_WEIGHT, share)

    for target in targets:
        above = 2 if (target + 2) % 12 in chord.scale else 1
        for name, weight, ending in (
            ("enclosure", ENCLOSURE_WEIGHT, [target + above, target - 1]),
            ("double chromatic", DOUBLE_CHROMATIC_WEIGHT, [target - 2, target - 1]),
            ("double chromatic", DOUBLE_CHROMATIC_WEIGHT, [target + 2, target + 1]),
        ):
            second = _connector(chord, start, [*ending, target])
            if second is not None:
                add(name, [start, second, *ending], target, weight, None)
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
    """The boogie's first bar from `start`, leading up to the b7."""
    written = _realize(chord, BOOGIE.degrees, start)
    # A sus chord has a 4th for its 3rd, which can't lead on to a root a 4th up.
    if written is None or (chord.third - chord.root) % 12 == UP_4TH:
        return []
    b7 = _degree(chord, BOOGIE_BACK.degrees.split()[0])
    found = []
    for notes, share in _registers(written, start + b7):
        target = notes[-1] + b7 - _degree(chord, BOOGIE.degrees.split()[-1])
        # The second bar comes back down to this root, so it has to be in range.
        if target <= COMFORTABLE_HIGH and target - b7 >= LOW:
            found.append(Candidate(BOOGIE.name, notes, target, BOOGIE.weight, share))
    return found


def _finish_boogie(chord: Chord, start: int, targets: list[int]) -> list[Candidate]:
    """The boogie's second bar, from the b7 back down."""
    notes = _realize(chord, BOOGIE_BACK.degrees, start)
    assert notes is not None
    return [
        Candidate(BOOGIE_BACK.name, notes, t, 1.0, _quality(notes, t, []))
        for t in targets
        if 0 < abs(t - notes[-1]) <= PERFECT_5TH
    ]


def _lead_in(
    chord: Chord,
    start: int,
    targets: list[int],
    rng: random.Random,
    next_root: int | None = None,
    avoid: int | None = None,
) -> Candidate:
    """Choose a two-beat span: `start`, then a note that leads to one of `targets`.

    `next_root` is the next chord's root, if that isn't what it starts on. `avoid` is a
    pitch class that the second note can't be.
    """
    weights: dict[int, float] = {}  # by pitch class

    def add(pc: int, weight: float) -> None:
        # Not the note just played, in any octave
        if pc % 12 not in (start % 12, avoid):
            weights[pc % 12] = weights.get(pc % 12, 0) + weight

    target_pc = targets[0] % 12
    if next_root is None:
        next_root = target_pc
    if next_root == chord.root:  # the root stays, so there's nothing new to lead into
        add(chord.third, 1.0)
        add(chord.fifth, 1.0)
    else:
        add(target_pc - 1, HALF_STEP_BELOW_WEIGHT)
        add(target_pc + 1, HALF_STEP_ABOVE_WEIGHT)
        add(chord.third, THIRD_WEIGHT)
        for step in (-2, 2):
            if (target_pc + step) % 12 in chord.scale:
                add(target_pc + step, SCALE_STEP_WEIGHT)

    found = []
    for pc, weight in weights.items():
        for note, target in itertools.product(_octaves(pc), targets):
            if _playable([start, note, target]):
                leaps = [note - start, target - note]
                quality = _quality([start, note], target, leaps)
                found.append(Candidate(str(pc), [start, note], target, weight, quality))
    return _choose(found, rng)


def _ending_bar(chord: Chord, start: int, rng: random.Random) -> Candidate:
    """The last bar of a line that ends, over one chord: from its root to its root."""
    found = []
    for pattern in ENDINGS:
        notes = _realize(chord, pattern.degrees, start)
        if notes and _playable(notes):
            quality = AWKWARD if max(notes) > COMFORTABLE_HIGH else 1.0
            found.append(
                Candidate(pattern.name, notes, notes[-1], pattern.weight, quality)
            )
    return _choose(found, rng)


def _ending_approach(before: Chord, last: Chord) -> int:
    """Beat 3 of a last bar with two chords: a pitch class that leads to the last root.

    It's the last chord's 5th or, if the chord before has just played that as its root,
    a half step below the last root.
    """
    return last.fifth if last.fifth != before.root else (last.root - 1) % 12


def _ending_first_half(
    before: Chord, last: Chord, start: int, rng: random.Random
) -> Candidate:
    """Beats 1 and 2 of a last bar with two chords, leading to beat 3."""
    approach = _ending_approach(before, last)
    targets = _octaves(approach)
    if approach == last.fifth:
        return _lead_in(before, start, targets, rng, last.root, avoid=approach)
    found = []
    for note, target in itertools.product(_octaves(before.fifth), targets):
        if _playable([start, note, target]):
            quality = _quality([start, note], target, [note - start, target - note])
            found.append(Candidate("5", [start, note], target, 1.0, quality))
    return _choose(found, rng)


def _ending_second_half(chord: Chord, start: int, rng: random.Random) -> Candidate:
    """Beats 3 and 4 of a last bar with two chords: `start`, then the root."""
    found = [
        Candidate(
            "1", [start, root], root, 1.0, _quality([start], root, [root - start])
        )
        for root in _octaves(chord.root)
        if _playable([start, root])
    ]
    return _choose(found, rng)


def _next_targets(
    span: Span, nxt: Span, in_boogie: bool, rng: random.Random
) -> list[int]:
    """Where the next span can start: its root or, if the chord repeats, its 3rd or 5th."""
    chord = nxt.chord
    repeats = span.beats == nxt.beats == 4 and span.chord == chord and nxt.bar != 0
    if repeats and not in_boogie and rng.random() < REPEATED_CHORD_START_RATE:
        return _octaves(rng.choice((chord.third, chord.fifth)))
    return _octaves(chord.root)


@dataclass(frozen=True)
class PlayedSpan:
    span: Span
    pattern: str | None  # the name of a four-beat pattern
    notes: list[int]


def _compose(
    preset: Preset, key: str, choruses: int, seed: int | None, ending: bool = False
) -> list[PlayedSpan]:
    """The line, span by span, with the pattern each bar uses.

    With `ending`, it lands on the last chord's root instead of leading back to the top.
    """
    rng = random.Random(seed)
    spans = _spans(preset, key, choruses)
    first_chord = spans[0].chord
    opening = min(_octaves(first_chord.root), key=lambda m: abs(m - OPENING))
    current = opening
    played: list[PlayedSpan] = []
    name: str | None = None

    for i, span in enumerate(spans):
        to_end = len(spans) - 1 - i if ending else None  # spans left after this one
        if to_end == 1:
            targets = _octaves(spans[i + 1].chord.root)
        elif i + 1 < len(spans):
            nxt = spans[i + 1]
            targets = _next_targets(span, nxt, name == BOOGIE.name, rng)
        else:
            # End of the last chorus: lead back to the note the line started on. In
            # loop mode every chorus is a new line, and they all start there.
            targets = [opening]

        if to_end == 0 and span.beats == 4:
            chosen = _ending_bar(span.chord, current, rng)
            name, notes, next_note = chosen.name, chosen.notes, chosen.target
        elif to_end == 0 and span.beats == 2:
            name = None
            chosen = _ending_second_half(span.chord, current, rng)
            notes, next_note = chosen.notes, chosen.target
        elif to_end == 1 and span.beats == spans[i + 1].beats == 2:
            name = None
            chosen = _ending_first_half(span.chord, spans[i + 1].chord, current, rng)
            notes, next_note = chosen.notes, chosen.target
        elif span.beats == 4:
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
            chosen = _lead_in(span.chord, current, targets, rng)
            notes, next_note = chosen.notes, chosen.target
        else:
            name = None
            notes = [current]
            next_note = min(targets, key=lambda m: abs(m - notes[0]) or MAX_LEAP)

        played.append(PlayedSpan(span, name, notes))
        current = next_note

    return played


def generate(
    preset: Preset,
    key: str,
    choruses: int = 1,
    seed: int | None = None,
    ending: bool = False,
) -> list[NoteEvent]:
    """Generate a walking bassline of quarter notes for `choruses` passes through `preset`.

    It leads back to its opening note or, with `ending`, ends on the last chord's root.
    """
    if choruses < 1:
        raise ValueError("choruses must be at least 1")
    return [
        NoteEvent(p.span.chorus, p.span.bar, p.span.start_beat + offset, midi)
        for p in _compose(preset, key, choruses, seed, ending)
        for offset, midi in enumerate(p.notes)
    ]
