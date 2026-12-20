# HTTP API (`backend/app/main.py`, `backend/app/models.py`)

A small FastAPI app. `main.py` defines the routes, and `models.py` defines the Pydantic request and response schemas. Run it with:

```bash
venv/bin/uvicorn app.main:app --reload --app-dir backend
```

FastAPI's interactive docs are at http://localhost:8000/docs while it runs.

## CORS

CORS allows requests from `http://localhost:5173` and `http://127.0.0.1:5173` (the Vite dev server). In normal development the frontend goes through Vite's `/api` proxy, so CORS only matters if the frontend calls the backend's port directly.

## `GET /api/health`

Says that the server is awake. It does no work, and it's sent with `Cache-Control: no-store` so that a cached copy can't stand in for a sleeping server.

```json
{ "status": "ok" }
```

The frontend recognizes a running server by this exact body, because a free host may answer with its own page while the server wakes up.

## `GET /api/presets`

Lists the available chord forms.

```json
[
  { "id": "blues-f", "name": "Blues", "default_key": "F", "bars_count": 12 },
  { "id": "rhythm-bb", "name": "Rhythm Changes", "default_key": "Bb", "bars_count": 32 }
]
```

## `GET /api/chord-types`

Lists every chord type the app knows, so that the frontend can check a chord symbol without asking the server. It comes from the tables in [the theory module](backend-theory.md#qualities), shortened here:

```json
[
  { "quality": "maj", "suffixes": ["", "maj", "M"], "notes": [0, 4, 7] },
  { "quality": "13", "suffixes": ["13"], "notes": [0, 4, 7, 10, 2, 9] }
]
```

- `suffixes` are the spellings that can follow the root. The empty one is a plain major triad, such as `C`.
- `notes` are all the notes of the chord, in semitones above the root, with extensions an octave down.

## `GET /api/chart`

Returns a preset's chord chart in a key, with the chords spelled for that key. It takes two query parameters: `preset_id`, which must name a preset, and `key`, a note name as for the bassline. For example, `GET /api/chart?preset_id=rhythm-bb&key=D` returns (`ChartResponse`, shortened):

```json
{
  "preset_id": "rhythm-bb",
  "key": "D",
  "sections": [
    { "label": "A", "start_bar": 0 },
    { "label": "A", "start_bar": 8 },
    { "label": "B", "start_bar": 16 },
    { "label": "A", "start_bar": 24 }
  ],
  "bars": [
    [{ "symbol": "D6", "beats": 2 }, { "symbol": "B7", "beats": 2 }]
  ]
}
```

- `bars` has one entry per bar: the chords in it, each with the beats it lasts (`ChartChord`). The symbols come from [`chart_in_key`](backend-presets.md#functions).
- `sections` lists the rehearsal sections (`ChartSection`). The blues has one, with an empty label.

## `POST /api/bassline`

Generates a walking bassline over a preset, or over the bars of a custom tune.

**Request body** (`BasslineRequest`):

| Field | Type | Required | Rules |
|---|---|---|---|
| `preset_id` | string | this or `bars` | Must name a preset |
| `bars` | array | this or `preset_id` | The chords of a custom tune, 1–64 bars (see below) |
| `key` | string | yes | A note name such as `F`, `Bb` or `C#` |
| `choruses` | integer | no, default 1 | 1–16 |
| `seed` | integer | no | Random if omitted |
| `ending` | boolean | no, default false | Whether the line [ends on the last chord's root](backend-generator.md#ending-on-the-root), instead of leading back to the top |

**Custom tunes.** `bars` has the same form as in the chart: for each bar, its chords with the beats they last. Each chord lasts 2 or 4 beats, and a bar has 4 beats, so chords start on beat 1 or 3. A `symbol` of `null` is a blank, where the chord before it carries on; the first bar needs a chord on beat 1. The chords are played as given, never transposed to `key`.

```json
{
  "key": "Bb",
  "bars": [
    [{ "symbol": "Cm9", "beats": 2 }, { "symbol": "F13", "beats": 2 }],
    [{ "symbol": "Bb", "beats": 4 }],
    [{ "symbol": null, "beats": 4 }]
  ]
}
```

**Response** (`BasslineResponse`, whose `preset_id` is `custom` for a custom tune):

```json
{
  "preset_id": "blues-f",
  "key": "F",
  "seed": 123456789,
  "beats_per_bar": 4,
  "form_bars": 12,
  "choruses": 1,
  "notes": [
    { "chorus": 0, "bar": 0, "beat": 0, "midi": 41, "duration_beats": 1 }
  ]
}
```

- `notes` holds one event per beat (48 per chorus for the blues, 128 for Rhythm Changes). `midi` is the pitch as a MIDI note number, within 28–55 (E1–G3).
- `seed` is always returned. Sending it back with the same preset, key, chorus count and `ending` reproduces the same line.

## Errors

| Status | When |
|---|---|
| 404 | Unknown `preset_id`. The body is `{"detail": "Unknown preset: <id>"}`. |
| 422 | Validation failed: a missing field or query parameter, an invalid key (e.g. `H` or an empty string), `choruses` outside 1–16 or not a number, an `ending` that isn't a boolean, both or neither of `preset_id` and `bars`, or a custom tune with an unknown chord, a bar without 4 beats, no first chord or more than 64 bars. FastAPI's standard validation body lists the problems. |

The key is validated with the theory module's `note_to_pc`, so the API accepts exactly the note names the generator can use.
