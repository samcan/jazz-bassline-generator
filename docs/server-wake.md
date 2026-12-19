# Waking the server (`frontend/src/serverWake.ts`)

The API is planned to run on Render's free plan, which [stops a web service](https://render.com/docs/free) after 15 minutes without traffic and takes about a minute to start it again at the next request. `ServerWake` notices that the server is asleep, waits for it, and then repeats the request, so the page can say what's happening instead of showing an error. The message itself is [`WakeGate`](frontend-ui.md#wakegate-the-server-message).

`App` uses it to load the tunes and charts, and for the first request after Play (the engine's `sendFirst` option). It doesn't cover the later choruses of loop mode: while music plays, regular requests keep the server awake.

Locally, stopping the backend shows the same message.

## What counts as awake

Render's documentation says that browsers see a loading page while a service wakes up, but not what a `fetch` request receives. So the app doesn't rely on any particular reply. The server is awake only when the API itself answers:

- `GET /api/health` returns exactly `{"status": "ok"}` (see [HTTP API](backend-api.md)), or
- the request gets its result, or is refused by the API with a 4xx error.

A network error, a 5xx error, a reply that isn't JSON (even with status 200) and no reply at all could each mean that the server is asleep.

## `ServerWake`

- `run(request)` sends a request and returns its result.
  1. If the API answers within 2 seconds, that's the end of it. 4xx errors are passed on and never repeated.
  2. Otherwise it starts checking `/api/health`.
  3. If the host was holding the request, and it's answered in the meantime, that answer is used.
  4. If not, the request is sent once more when the server is awake. If it fails again, that error is passed on, so a real server error is still reported.
- `getStatus()` and `subscribe(listener)` give the status, in the form React's `useSyncExternalStore` expects:
  - `awake`: also the state at the start, when nothing suggests otherwise.
  - `waking`: a health check has failed, or the first has gone unanswered for half a second. A brief problem, or a request that is only slow, never gets this far.
  - `failed`: the server hasn't answered for about 90 seconds, and checking has stopped.
- `retry()` starts checking again after `failed`. Requests that were waiting are still waiting, and carry on when the server is awake.

Every request may be sent twice, so it must be safe to repeat. All of the API's are: they read or compute, and store nothing.

## Timing

| Constant | Value | Meaning |
|---|---|---|
| `SLOW_MS` | 2 s | How long a request can go unanswered before the health checks start |
| `NOTICE_MS` | 0.5 s | How long the first check can go unanswered before the status is `waking` |
| `POLL_INTERVAL_MS` | 3 s | From the start of one check to the start of the next |
| `POLL_TIMEOUT_MS` | 10 s | When an unanswered check is abandoned |
| `GIVE_UP_MS` | 90 s | When checking stops |
| `HELD_MS` | 10 s | How long a held request gets to finish after the server wakes, before it's sent again |

Requests that need the server at the same time share one wait, so there is only ever one series of checks.
