"""Chord forms, built in or custom. Each bar is a list of (chord symbol, beats) in 4/4."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from .theory import Chord, note_to_pc, parse_chord, spell_chord, transpose

Bar = tuple[tuple[str, int], ...]

CUSTOM_ID = "custom"


@dataclass(frozen=True)
class Preset:
    id: str
    name: str
    default_key: str
    bars: tuple[Bar, ...]
    # (rehearsal label, first bar index); "" for an unlabeled section
    sections: tuple[tuple[str, int], ...] = (("", 0),)

    @property
    def bars_count(self) -> int:
        return len(self.bars)


def _bars(*bars: str) -> tuple[Bar, ...]:
    """Build bars from strings like 'Cm7 F7' (two chords = 2 beats each)."""
    out = []
    for bar in bars:
        symbols = bar.split()
        if 4 % len(symbols):
            raise ValueError(f"Bar {bar!r} can't divide 4 beats evenly")
        beats = 4 // len(symbols)
        out.append(tuple((s, beats) for s in symbols))
    return tuple(out)


# Chord charts are laid out four bars per row, like a lead sheet.
# fmt: off
JAZZ_BLUES = Preset(
    id="blues-f",
    name="Blues",
    default_key="F",
    bars=_bars(
        "F7", "F7", "F7", "F7",
        "Bb7", "Bb7", "F7", "F7",
        "C7", "Bb7", "F7", "F7",
    ),
)

# From "Jazz Theory" by Dr. Keith Kelly, Eric Rasmussen and Adam Roberts.
_RHYTHM_A1 = (
    "Bb6 Gm7", "Cm7 F7", "Bb6 G7", "Cm7 F7",
    "Bb6 Bb7", "Eb6 Ebm6", "Dm7 Gm7", "Cm7 F7",
)
_RHYTHM_A2 = (
    "Bb6 Gm7", "Cm7 F7", "Bb6 G7", "Cm7 F7",
    "Bb6 Bb7", "Eb6 Ebm6", "Dm7 Gm7", "Bb6",
)
_RHYTHM_B = (
    "D7", "D7", "G7", "G7",
    "C7", "C7", "F7", "F7",
)
# fmt: on

RHYTHM_CHANGES = Preset(
    id="rhythm-bb",
    name="Rhythm Changes",
    default_key="Bb",
    bars=_bars(*_RHYTHM_A1, *_RHYTHM_A2, *_RHYTHM_B, *_RHYTHM_A2),
    sections=(("A", 0), ("A", 8), ("B", 16), ("A", 24)),
)

PRESETS: dict[str, Preset] = {p.id: p for p in (JAZZ_BLUES, RHYTHM_CHANGES)}


def list_presets() -> list[Preset]:
    return list(PRESETS.values())


def get_preset(preset_id: str) -> Preset:
    try:
        return PRESETS[preset_id]
    except KeyError:
        raise KeyError(f"Unknown preset: {preset_id!r}") from None


def custom_preset(bars: Sequence[Sequence[tuple[str | None, int]]], key: str) -> Preset:
    """A form from chords entered in `key`, so that they aren't transposed.

    Where the symbol is None, the chord before it carries on. The first one can't be.
    """
    current: str | None = None
    filled = []
    for bar in bars:
        out: list[tuple[str, int]] = []
        for symbol, beats in bar:
            if symbol is None and out:
                out[-1] = (out[-1][0], out[-1][1] + beats)  # the same chord, longer
                continue
            current = symbol if symbol is not None else current
            if current is None:
                raise ValueError("The first bar needs a chord on beat 1")
            out.append((current, beats))
        filled.append(tuple(out))
    return Preset(id=CUSTOM_ID, name="Custom", default_key=key, bars=tuple(filled))


def chords_in_key(preset: Preset, key: str) -> list[list[tuple[Chord, int]]]:
    """Parse the preset's chords and transpose them from its default key to `key`."""
    shift = (note_to_pc(key) - note_to_pc(preset.default_key)) % 12
    return [
        [(transpose(parse_chord(sym), shift), beats) for sym, beats in bar]
        for bar in preset.bars
    ]


def chart_in_key(preset: Preset, key: str) -> list[list[tuple[str, int]]]:
    """The preset's chord symbols, transposed and spelled for `key`."""
    note_to_pc(key)  # validate
    return [
        [(spell_chord(sym, preset.default_key, key), beats) for sym, beats in bar]
        for bar in preset.bars
    ]
