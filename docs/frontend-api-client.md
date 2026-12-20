# Frontend API client (`frontend/src/api.ts`)

Typed wrappers around `fetch` for the five backend endpoints and for the third-party notices file. The rest of the frontend uses only these functions, never `fetch` directly.

## Types

These mirror the backend's [response schemas](backend-api.md):

- `Preset`: `id`, `name`, `default_key`, `bars_count`
- `NoteEvent`: `chorus`, `bar`, `beat`, `midi`, `duration_beats`
- `Bassline`: `preset_id`, `key`, `seed`, `beats_per_bar`, `form_bars`, `choruses`, `notes`
- `Chart`: `preset_id`, `key`, `sections` (each a `ChartSection`: `label`, `start_bar`) and `bars` (each a list of `ChartChord`: `symbol`, or `null` for a blank, and `beats`)
- `ChordType`: `quality`, `suffixes`, `notes`

The request type is camelCase on the frontend:

- `BasslineRequest`: `presetId`, `key`, `choruses`, an optional `seed`, and an optional `ending` (end on the root of the last chord). For a custom tune, it also has `bars`, which are sent instead of the preset id

The notices types, `NoticesFile` and `PackageNotice`, are defined in `frontend/src/thirdPartyNotices.ts` and shared with the Vite plugin that writes the file (see [Third-party notices](third-party-notices.md)).

## Functions

- `fetchHealth(signal?)` sends `GET /api/health`, bypassing the browser cache, and returns whether the reply is the API's own `{"status": "ok"}`. Only [waking the server](server-wake.md) uses it.
- `fetchPresets()` sends `GET /api/presets` and returns `Preset[]`.
- `fetchChordTypes()` sends `GET /api/chord-types` and returns `ChordType[]`.
- `fetchBassline(req)` sends `POST /api/bassline` with a JSON body, converting the request to the backend's snake_case (`preset_id`). The `seed` is included only when it's given, and `ending` only when it's true.
- `fetchChart(presetId, key)` sends `GET /api/chart` with `preset_id` and `key` as URL-encoded query parameters, so `F#` arrives intact, and returns a `Chart`.

- `fetchThirdPartyNotices()` sends `GET` for `third-party-notices.json` and returns a `NoticesFile`.

The backend calls use relative `/api` URLs, which the Vite dev server proxies to the backend. The notices file isn't served by the backend: it's a static file served with the frontend, so it's fetched from the app's base URL (`import.meta.env.BASE_URL`).

## Errors

For all of these functions, a response that isn't 2xx throws an `ApiError`. It extends `Error` and adds the HTTP `status`. Its message is `API error <status>: <detail>`:

- `<detail>` is the backend's `detail` field when the body is JSON. Validation details, which are objects, are shown as JSON.
- Otherwise it's the response's status text.

A successful response that isn't JSON, such as a host's own loading page, rejects with the browser's JSON error. Network failures reject with the browser's own error. The UI shows the message from either kind of error.
