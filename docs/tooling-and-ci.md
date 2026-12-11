# Tooling and CI

## Python

- **Dependencies:** `requirements.txt` lists FastAPI, Uvicorn, Pydantic, pytest, HTTPX (needed by FastAPI's test client), Ruff, and soundfile (which brings NumPy). soundfile reads the source recordings and encodes the MP3 and Ogg Vorbis samples for `scripts/prepare_samples.py`, and decodes them for the sample tests. Install them into a local `venv/` as the main README describes. Python 3.11 or newer is required.
- **Ruff** lints and formats the Python code. It's configured in `pyproject.toml`:
  - targets Python 3.11, with an 88-character line length;
  - lints with Ruff's default rules plus bugbear (`B`, likely bugs) and pyupgrade (`UP`, modern syntax);
  - formats with double quotes;
  - skips `venv/` and `frontend/`.

  ```bash
  venv/bin/ruff check .            # lint
  venv/bin/ruff check --fix .      # lint and apply safe fixes
  venv/bin/ruff format .           # format
  venv/bin/ruff format --check .   # check formatting only
  ```

- **pytest** is configured in `pytest.ini`: tests are in `backend/tests`, and `backend/` is on the import path.

## Frontend

The frontend lives in `frontend/`, with its own `package.json`. Node.js 20 or newer is required.

| Tool | Role |
|---|---|
| **Vite** | Dev server (`npm run dev`, port 5173, proxying `/api` to `localhost:8000`) and production build (`npm run build`, output in `frontend/dist/`). The project's own plugin in `plugins/thirdPartyNotices.ts` writes `third-party-notices.json` (see [Third-party notices](third-party-notices.md)). |
| **TypeScript** | Type-checking. `npm run build` runs `tsc -b` first, so a type error fails the build. The configuration is split across `tsconfig.json`, `tsconfig.app.json` (the app in `src/`) and `tsconfig.node.json` (the Vite config, `plugins/` and `tooling/`). |
| **Vitest** | Unit tests (`npm test`), configured in `vite.config.ts` with jsdom |
| **oxlint** | Linting (`npm run lint`), configured in `.oxlintrc.json` with the React, TypeScript and oxc plugins. It runs type-aware rules through `oxlint-tsgolint`, such as catching unhandled promises, and fails on warnings as well as errors. |
| **oxfmt** | Formatting (`npm run format`, or `npm run format:check` to check only), configured in `.oxfmtrc.json`: single quotes, no semicolons, 120 columns |
| **React 19**, **Tone.js 15** | Runtime dependencies |

The lint rules, the formatter settings and how to fix common failures are described in [Frontend static analysis](frontend-static-analysis.md).

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`. A newer push to the same branch cancels a run that's still in progress. It has two jobs that run in parallel:

| Job | Steps |
|---|---|
| **Backend tests (pytest)** | Python 3.14: install `requirements.txt`, `ruff check`, `ruff format --check`, `pytest` |
| **Frontend tests (vitest + build)** | Node 24: `npm ci`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build` |

A pull request should only be merged when both jobs pass. Merging isn't blocked automatically: required status checks aren't available for this private repository on its current GitHub plan.

The repository uses SHA-256 object IDs. `actions/checkout` needs version 7 or newer to clone it, so the workflows use the v7 actions throughout.

A second workflow, `.github/workflows/claude.yml`, runs Claude Code when an issue, a pull request review or a comment mentions `@claude`. It doesn't run tests.
