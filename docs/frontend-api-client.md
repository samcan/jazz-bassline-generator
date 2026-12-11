# Frontend API client (`frontend/src/api.ts`)

Typed wrappers around `fetch` for the two backend endpoints and for the third-party notices file. The rest of the frontend uses only these functions, never `fetch` directly.

## Types

These mirror the backend's [response schemas](backend-api.md):

- `Preset`: `id`, `name`, `default_key`, `bars_count`
- `NoteEvent`: `chorus`, `bar`, `beat`, `midi`, `duration_beats`
- `Bassline`: `preset_id`, `key`, `seed`, `beats_per_bar`, `form_bars`, `choruses`, `notes`

The request type is camelCase on the frontend:

- `BasslineRequest`: `presetId`, `key`, `choruses`, and an optional `seed`

The notices types, `NoticesFile` and `PackageNotice`, are defined in `frontend/src/thirdPartyNotices.ts` and shared with the Vite plugin that writes the file (see [Third-party notices](third-party-notices.md)).

## Functions

- `fetchPresets()` sends `GET /api/presets` and returns `Preset[]`.
- `fetchBassline(req)` sends `POST /api/bassline` with a JSON body, converting the request to the backend's snake_case (`preset_id`). The `seed` is included only when it's given.

- `fetchThirdPartyNotices()` sends `GET` for `third-party-notices.json` and returns a `NoticesFile`.

The backend calls use relative `/api` URLs, which the Vite dev server proxies to the backend. The notices file isn't served by the backend: it's a static file served with the frontend, so it's fetched from the app's base URL (`import.meta.env.BASE_URL`).

## Errors

For all three functions, a response that isn't 2xx throws an `ApiError`. It extends `Error` and adds the HTTP `status`. Its message is `API error <status>: <detail>`:

- `<detail>` is the backend's `detail` field when the body is JSON. Validation details, which are objects, are shown as JSON.
- Otherwise it's the response's status text.

Network failures reject with the browser's own error. The UI shows the message from either kind of error.
