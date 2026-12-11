"""Walking-bass line generator.

Each chord entry in a bar is a "span". For every span:
  * beat 1 is a target chord tone (usually the root),
  * the last beat approaches the next span's target (chromatic, scale step or dominant),
  * any beats in between walk through chord/scale tones.
"""

from __future__ import annotations

import random
from dataclasses import dataclass

from .presets import Preset, chords_in_key
from .theory import Chord

LOW = 28  # E1, open E string
HIGH = 55  # G3
CENTER = 40
MAX_LEAP = 12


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


def _fill_middle(
    start: int, end: int, count: int, chord: Chord, rng: random.Random
) -> list[int]:
    """Walk `count` notes from `start` toward `end` using the chord's scale."""
    if count == 0:
        return []
    pool = [m for m in range(LOW, HIGH + 1) if m % 12 in chord.scale]
    chord_tones = set(chord.chord_tones)

    for _ in range(40):
        notes: list[int] = []
        prev = start
        ok = True
        for i in range(count):
            remaining = count - i
            options = [m for m in pool if m != prev and abs(m - prev) <= 5]
            if i == count - 1:
                options = [m for m in options if m != end and abs(end - m) <= MAX_LEAP]
            if not options:
                ok = False
                break
            weights = []
            for m in options:
                w = 2.0 if m % 12 in chord_tones else 1.0
                # Prefer moving toward the approach note, a little at a time.
                ideal = prev + (end - prev) / (remaining + 1)
                w *= 1.0 / (1.0 + abs(m - ideal))
                if abs(m - prev) <= 2:
                    w *= 1.5
                weights.append(w)
            prev = rng.choices(options, weights=weights)[0]
            notes.append(prev)
        if ok:
            return notes
    # Fallback: step toward the end, avoiding repeats.
    notes, prev = [], start
    for _ in range(count):
        step = 1 if end > prev else -1
        nxt = prev + step if LOW <= prev + step <= HIGH else prev - step
        notes.append(nxt)
        prev = nxt
    return notes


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

    for i, span in enumerate(spans):
        if i + 1 < len(spans):
            nxt = spans[i + 1]
            force_root = nxt.bar == 0 and nxt.start_beat == 0
            next_pc = _choose_target_pc(nxt.chord, rng, force_root)
        else:
            # End of the last chorus: lead back to the top of the form.
            next_pc = first_chord.root
        next_target = _place_target(next_pc, current_target, rng)

        line = [current_target]
        if span.beats >= 2:
            approach = _choose_approach(
                next_target,
                span.chord,
                avoid=current_target if span.beats == 2 else None,
                near=current_target,
                rng=rng,
            )
            middle = _fill_middle(
                current_target, approach, span.beats - 2, span.chord, rng
            )
            line += middle + [approach]

        for offset, midi in enumerate(line):
            events.append(
                NoteEvent(span.chorus, span.bar, span.start_beat + offset, midi)
            )
        current_target = next_target

    return events
