"""API request/response schemas."""

from __future__ import annotations

from typing import Literal, Self

from pydantic import BaseModel, Field, field_validator, model_validator

from .theory import note_to_pc, parse_chord

MAX_BARS = 64
BEATS_PER_BAR = 4


class Health(BaseModel):
    status: str = "ok"


class PresetInfo(BaseModel):
    id: str
    name: str
    default_key: str
    bars_count: int


class ChordType(BaseModel):
    quality: str
    suffixes: list[str]  # what can follow the root in a chord symbol
    notes: list[int]  # semitones above the root, 0-11


class CustomChord(BaseModel):
    """A chord of a custom tune. With no symbol, the chord before it carries on."""

    symbol: str | None = Field(max_length=20)
    beats: Literal[2, 4]  # so chords start on beat 1 or 3

    @field_validator("symbol")
    @classmethod
    def known_chord(cls, v: str | None) -> str | None:
        if v is not None:
            parse_chord(v)  # raises ValueError -> 422
        return v


class BasslineRequest(BaseModel):
    """Asks for a preset's bassline, or for one over a custom tune's bars."""

    preset_id: str | None = None
    bars: list[list[CustomChord]] | None = Field(
        default=None, min_length=1, max_length=MAX_BARS
    )
    key: str
    choruses: int = Field(default=1, ge=1, le=16)
    seed: int | None = None
    ending: bool = False  # land on the last root instead of leading back to the top

    @field_validator("key")
    @classmethod
    def valid_key(cls, v: str) -> str:
        note_to_pc(v)  # raises ValueError -> 422
        return v

    @model_validator(mode="after")
    def valid_tune(self) -> Self:
        if (self.preset_id is None) == (self.bars is None):
            raise ValueError("Give either preset_id or bars")
        if self.bars is not None:
            for number, bar in enumerate(self.bars, start=1):
                if sum(chord.beats for chord in bar) != BEATS_PER_BAR:
                    raise ValueError(f"Bar {number} must have {BEATS_PER_BAR} beats")
            if self.bars[0][0].symbol is None:
                raise ValueError("The first bar needs a chord on beat 1")
        return self


class NoteEventOut(BaseModel):
    chorus: int
    bar: int
    beat: int
    midi: int
    duration_beats: int


class BasslineResponse(BaseModel):
    preset_id: str
    key: str
    seed: int
    beats_per_bar: int = 4
    form_bars: int
    choruses: int
    notes: list[NoteEventOut]


class ChartChord(BaseModel):
    symbol: str
    beats: int


class ChartSection(BaseModel):
    label: str
    start_bar: int


class ChartResponse(BaseModel):
    preset_id: str
    key: str
    sections: list[ChartSection]
    bars: list[list[ChartChord]]
