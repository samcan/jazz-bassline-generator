"""FastAPI app serving presets and generated basslines."""

from __future__ import annotations

import random
from dataclasses import asdict

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .generator import generate
from .models import BasslineRequest, BasslineResponse, NoteEventOut, PresetInfo
from .presets import get_preset, list_presets

app = FastAPI(title="Jazz Bassline Generator")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/presets", response_model=list[PresetInfo])
def presets() -> list[PresetInfo]:
    return [
        PresetInfo(
            id=p.id, name=p.name, default_key=p.default_key, bars_count=p.bars_count
        )
        for p in list_presets()
    ]


@app.post("/api/bassline", response_model=BasslineResponse)
def bassline(req: BasslineRequest) -> BasslineResponse:
    try:
        preset = get_preset(req.preset_id)
    except KeyError:
        raise HTTPException(
            status_code=404, detail=f"Unknown preset: {req.preset_id}"
        ) from None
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
