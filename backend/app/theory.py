"""Basic jazz harmony: note names, chord symbols, chord tones, scales, transposition."""

from __future__ import annotations

import re
from dataclasses import dataclass

NATURAL_PCS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

# Chord-symbol suffix -> canonical quality.
QUALITY_ALIASES = {
    "maj7": "maj7",
    "M7": "maj7",
    "^7": "maj7",
    "6": "6",
    "7": "7",
    "m7": "m7",
    "-7": "m7",
    "min7": "m7",
    "m6": "m6",
    "-6": "m6",
    "m7b5": "m7b5",
    "-7b5": "m7b5",
    "ø": "m7b5",
    "dim7": "dim7",
    "o7": "dim7",
    "7b9": "7b9",
    "7alt": "7alt",
    "7sus": "sus7",
    "7sus4": "sus7",
    "sus7": "sus7",
}

# Chord tones as semitone intervals above the root (R, 3, 5, 7 or equivalent).
CHORD_INTERVALS = {
    "maj7": (0, 4, 7, 11),
    "6": (0, 4, 7, 9),
    "7": (0, 4, 7, 10),
    "m7": (0, 3, 7, 10),
    "m6": (0, 3, 7, 9),
    "m7b5": (0, 3, 6, 10),
    "dim7": (0, 3, 6, 9),
    "7b9": (0, 4, 7, 10),
    "7alt": (0, 4, 8, 10),
    "sus7": (0, 5, 7, 10),
}

# Scale used for passing tones over each quality.
SCALE_INTERVALS = {
    "maj7": (0, 2, 4, 5, 7, 9, 11),  # Ionian
    "6": (0, 2, 4, 5, 7, 9, 11),  # Ionian
    "7": (0, 2, 4, 5, 7, 9, 10),  # Mixolydian
    "m7": (0, 2, 3, 5, 7, 9, 10),  # Dorian
    "m6": (0, 2, 3, 5, 7, 9, 11),  # melodic minor
    "m7b5": (0, 1, 3, 5, 6, 8, 10),  # Locrian
    "dim7": (0, 2, 3, 5, 6, 8, 9, 11),  # whole-half diminished
    "7b9": (0, 1, 3, 4, 6, 7, 9, 10),  # half-whole diminished
    "7alt": (0, 1, 3, 4, 6, 8, 10),  # altered
    "sus7": (0, 2, 4, 5, 7, 9, 10),  # Mixolydian
}

QUALITIES = tuple(CHORD_INTERVALS)

_NOTE_RE = re.compile(r"^([A-G])([#b]?)$")
_CHORD_RE = re.compile(r"^([A-G])([#b]?)(.*)$")


def note_to_pc(name: str) -> int:
    """'Bb' -> 10, 'C#' -> 1."""
    m = _NOTE_RE.match(name.strip())
    if not m:
        raise ValueError(f"Invalid note name: {name!r}")
    letter, accidental = m.groups()
    offset = {"": 0, "#": 1, "b": -1}[accidental]
    return (NATURAL_PCS[letter] + offset) % 12


def pc_to_name(pc: int, prefer_flats: bool = True) -> str:
    names = FLAT_NAMES if prefer_flats else SHARP_NAMES
    return names[pc % 12]


@dataclass(frozen=True)
class Chord:
    root: int  # pitch class 0-11
    quality: str

    def __post_init__(self) -> None:
        if self.quality not in CHORD_INTERVALS:
            raise ValueError(f"Unknown chord quality: {self.quality!r}")
        if not 0 <= self.root < 12:
            raise ValueError(f"Root must be a pitch class 0-11, got {self.root}")

    @property
    def chord_tones(self) -> tuple[int, ...]:
        """Pitch classes of R, 3, 5, 7 (in that order)."""
        return tuple((self.root + i) % 12 for i in CHORD_INTERVALS[self.quality])

    @property
    def scale(self) -> tuple[int, ...]:
        """Pitch classes of the chord's scale, starting on the root."""
        return tuple((self.root + i) % 12 for i in SCALE_INTERVALS[self.quality])

    @property
    def third(self) -> int:
        return self.chord_tones[1]

    @property
    def fifth(self) -> int:
        return self.chord_tones[2]

    def symbol(self, prefer_flats: bool = True) -> str:
        return pc_to_name(self.root, prefer_flats) + self.quality


def parse_chord(symbol: str) -> Chord:
    """Parse a chord symbol such as 'Bb7', 'Em7b5' or 'C#dim7'."""
    m = _CHORD_RE.match(symbol.strip())
    if not m:
        raise ValueError(f"Invalid chord symbol: {symbol!r}")
    letter, accidental, suffix = m.groups()
    quality = QUALITY_ALIASES.get(suffix)
    if quality is None:
        raise ValueError(f"Unsupported chord quality in {symbol!r}")
    return Chord(note_to_pc(letter + accidental), quality)


def transpose(chord: Chord, semitones: int) -> Chord:
    return Chord((chord.root + semitones) % 12, chord.quality)
