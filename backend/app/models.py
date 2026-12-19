"""API request/response schemas."""

from __future__ import annotations

from pydantic import BaseModel, Field, field_validator

from .theory import note_to_pc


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


class BasslineRequest(BaseModel):
    preset_id: str
    key: str
    choruses: int = Field(default=1, ge=1, le=16)
    seed: int | None = None

    @field_validator("key")
    @classmethod
    def valid_key(cls, v: str) -> str:
        note_to_pc(v)  # raises ValueError -> 422
        return v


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
