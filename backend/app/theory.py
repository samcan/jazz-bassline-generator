"""Basic jazz harmony: note names, chord symbols, chord tones, scales, transposition."""

from __future__ import annotations

import re
from dataclasses import dataclass

NATURAL_PCS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

# Chord-symbol suffix -> canonical quality.
QUALITY_ALIASES = {
    "": "maj",
    "maj": "maj",
    "M": "maj",
    "m": "m",
    "min": "m",
    "-": "m",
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
    "m(maj7)": "m(maj7)",
    "mMaj7": "m(maj7)",
    "mmaj7": "m(maj7)",
    "mM7": "m(maj7)",
    "minmaj7": "m(maj7)",
    "-maj7": "m(maj7)",
    "maj9": "maj9",
    "M9": "maj9",
    "^9": "maj9",
    "9": "9",
    "13": "13",
    "m9": "m9",
    "min9": "m9",
    "-9": "m9",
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

# Every note of each chord, as semitones above the root: 1, 3, 5 and 7 (or their
# equivalents) first, then any 9th, 11th and 13th, an octave down.
CHORD_INTERVALS = {
    "maj": (0, 4, 7),
    "m": (0, 3, 7),
    "maj7": (0, 4, 7, 11),
    "6": (0, 4, 7, 9),
    "7": (0, 4, 7, 10),
    "m7": (0, 3, 7, 10),
    "m6": (0, 3, 7, 9),
    "m(maj7)": (0, 3, 7, 11),
    "m7b5": (0, 3, 6, 10),
    "dim7": (0, 3, 6, 9),
    "maj9": (0, 4, 7, 11, 2),
    "9": (0, 4, 7, 10, 2),
    "13": (0, 4, 7, 10, 2, 9),
    "m9": (0, 3, 7, 10, 2),
    "7b9": (0, 4, 7, 10, 1),
    "7alt": (0, 4, 8, 10, 1, 3, 6),  # #5, b9, #9 and b5
    "sus7": (0, 5, 7, 10),
}
# The bass patterns need four chord tones. A triad gets its 6th as the fourth.
TRIAD_FOURTH_TONE = 9

# Scale used for passing tones over each quality.
SCALE_INTERVALS = {
    "maj": (0, 2, 4, 5, 7, 9, 11),  # Ionian
    "m": (0, 2, 3, 5, 7, 9, 11),  # melodic minor
    "maj7": (0, 2, 4, 5, 7, 9, 11),  # Ionian
    "6": (0, 2, 4, 5, 7, 9, 11),  # Ionian
    "7": (0, 2, 4, 5, 7, 9, 10),  # Mixolydian
    "m7": (0, 2, 3, 5, 7, 9, 10),  # Dorian
    "m6": (0, 2, 3, 5, 7, 9, 11),  # melodic minor
    "m(maj7)": (0, 2, 3, 5, 7, 9, 11),  # melodic minor
    "m7b5": (0, 1, 3, 5, 6, 8, 10),  # Locrian
    "dim7": (0, 2, 3, 5, 6, 8, 9, 11),  # whole-half diminished
    "maj9": (0, 2, 4, 5, 7, 9, 11),  # Ionian
    "9": (0, 2, 4, 5, 7, 9, 10),  # Mixolydian
    "13": (0, 2, 4, 5, 7, 9, 10),  # Mixolydian
    "m9": (0, 2, 3, 5, 7, 9, 10),  # Dorian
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
    def notes(self) -> tuple[int, ...]:
        """Pitch classes of every note: R, 3, 5, 7, then any 9th, 11th and 13th."""
        return tuple((self.root + i) % 12 for i in CHORD_INTERVALS[self.quality])

    @property
    def chord_tones(self) -> tuple[int, ...]:
        """The four the bass outlines: R, 3, 5, 7 (or 6, also added to a triad)."""
        intervals = (*CHORD_INTERVALS[self.quality], TRIAD_FOURTH_TONE)[:4]
        return tuple((self.root + i) % 12 for i in intervals)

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


LETTERS = "CDEFGAB"
FLAT_KEYS = {"F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb"}
# Spellings that are correct but awkward on a chord chart.
_AWKWARD = {"Cb", "Fb", "E#", "B#"}


def _split_root(symbol: str) -> tuple[str, str, str]:
    m = _CHORD_RE.match(symbol.strip())
    if not m:
        raise ValueError(f"Invalid chord symbol: {symbol!r}")
    return m.group(1), m.group(2), m.group(3)


def _spell_pc(letter: str, pc: int) -> str | None:
    """Spell `pc` on `letter` with one accidental at most, or None if impossible."""
    diff = (pc - NATURAL_PCS[letter]) % 12
    accidental = {0: "", 1: "#", 11: "b"}.get(diff)
    return None if accidental is None else letter + accidental


def spell_note(name: str, from_key: str, to_key: str) -> str:
    """Transpose a note name from one key to another, keeping its scale-degree letter.

    Falls back to a plain enharmonic (flats in flat keys, sharps otherwise)
    instead of double accidentals or Cb/Fb/E#/B#.
    """
    letter, accidental, rest = _split_root(name)
    if rest:
        raise ValueError(f"Invalid note name: {name!r}")
    from_letter = _split_root(from_key)[0]
    to_letter = _split_root(to_key)[0]
    distance = (LETTERS.index(letter) - LETTERS.index(from_letter)) % 7
    new_letter = LETTERS[(LETTERS.index(to_letter) + distance) % 7]
    shift = note_to_pc(to_key) - note_to_pc(from_key)
    pc = (note_to_pc(letter + accidental) + shift) % 12

    spelled = _spell_pc(new_letter, pc)
    if spelled is None or spelled in _AWKWARD:
        prefer_flats = to_key in FLAT_KEYS or to_key == "C"
        spelled = pc_to_name(pc, prefer_flats)
    return spelled


def spell_chord(symbol: str, from_key: str, to_key: str) -> str:
    """Transpose a chord symbol between keys with key-appropriate spelling.

    'Bdim7' in F -> 'F#dim7' in C; 'D7' in Bb -> 'F#7' in D.
    """
    letter, accidental, suffix = _split_root(symbol)
    parse_chord(symbol)  # validate the quality
    return spell_note(letter + accidental, from_key, to_key) + suffix
