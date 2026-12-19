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
    Health,
    NoteEventOut,
    PresetInfo,
)
from .presets import Preset, chart_in_key, get_preset, list_presets
from .theory import note_to_pc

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


def _preset_or_404(preset_id: str) -> Preset:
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
    preset = _preset_or_404(req.preset_id)
    seed = req.seed if req.seed is not None else random.randrange(2**31)
    notes = generate(preset, req.key, req.choruses, seed)
    return BasslineResponse(
        preset_id=preset.id,
        key=req.key,
        seed=seed,
        form_bars=preset.bars_count,
        choruses=req.choruses,
        notes=[NoteEventOut(**asdict(n)) for n in notes],
    )
