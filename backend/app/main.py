"""FastAPI app serving presets, chord charts and generated basslines."""

from __future__ import annotations

import random
from dataclasses import asdict

from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware

from .generator import generate
from .models import (
    BasslineRequest,
    BasslineResponse,
    ChartChord,
    ChartResponse,
    ChartSection,
    ChordType,
    Health,
    NoteEventOut,
    PresetInfo,
)
from .presets import Preset, chart_in_key, custom_preset, get_preset, list_presets
from .theory import CHORD_INTERVALS, QUALITY_ALIASES, note_to_pc

app = FastAPI(title="Jazz Bassline Generator")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", response_model=Health)
def health(response: Response) -> Health:
    """Says that the server is awake. The frontend polls it while a host wakes it."""
    response.headers["Cache-Control"] = "no-store"
    return Health()


@app.get("/api/presets", response_model=list[PresetInfo])
def presets() -> list[PresetInfo]:
    return [
        PresetInfo(
            id=p.id, name=p.name, default_key=p.default_key, bars_count=p.bars_count
        )
        for p in list_presets()
    ]


@app.get("/api/chord-types", response_model=list[ChordType])
def chord_types() -> list[ChordType]:
    """Every chord type the app knows, so the chart can check what is typed."""
    return [
        ChordType(
            quality=quality,
            suffixes=[s for s, q in QUALITY_ALIASES.items() if q == quality],
            notes=list(notes),
        )
        for quality, notes in CHORD_INTERVALS.items()
    ]


def _preset_or_404(preset_id: str | None) -> Preset:
    try:
        return get_preset(preset_id)
    except KeyError:
        raise HTTPException(
            status_code=404, detail=f"Unknown preset: {preset_id}"
        ) from None


@app.get("/api/chart", response_model=ChartResponse)
def chart(preset_id: str, key: str) -> ChartResponse:
    try:
        note_to_pc(key)
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err)) from None
    preset = _preset_or_404(preset_id)
    return ChartResponse(
        preset_id=preset.id,
        key=key,
        sections=[ChartSection(label=lbl, start_bar=s) for lbl, s in preset.sections],
        bars=[
            [ChartChord(symbol=sym, beats=beats) for sym, beats in bar]
            for bar in chart_in_key(preset, key)
        ],
    )


@app.post("/api/bassline", response_model=BasslineResponse)
def bassline(req: BasslineRequest) -> BasslineResponse:
    if req.bars is not None:
        bars = [[(chord.symbol, chord.beats) for chord in bar] for bar in req.bars]
        preset = custom_preset(bars, req.key)
    else:
        preset = _preset_or_404(req.preset_id)
    seed = req.seed if req.seed is not None else random.randrange(2**31)
    notes = generate(preset, req.key, req.choruses, seed, req.ending)
    return BasslineResponse(
        preset_id=preset.id,
        key=req.key,
        seed=seed,
        form_bars=preset.bars_count,
        choruses=req.choruses,
        notes=[NoteEventOut(**asdict(n)) for n in notes],
    )
