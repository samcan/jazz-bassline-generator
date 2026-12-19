# Tooling and CI

## Python

- **Dependencies:** `backend/requirements.txt` lists what the API needs to run: FastAPI, Uvicorn and Pydantic. A host installs only that file. `requirements.txt` in the root is for development: it includes the backend's file and adds pytest, HTTPX (needed by FastAPI's test client), Ruff, and soundfile (which brings NumPy). soundfile reads the source recordings and encodes the MP3 and Ogg Vorbis samples for `scripts/prepare_samples.py`, and decodes them for the sample tests. Both files pin exact versions, so that local setups, CI and the host match; the packages that those depend on, such as Starlette, are not pinned. To update one, change its version and run the full check. Install them into a local `venv/` as the main README describes. Python 3.11 or newer is required.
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
| **Playwright**, **axe-core** (`@axe-core/playwright`) | The accessibility check (`npm run a11y`), run by hand, not in CI; see below |
| **React 19**, **Tone.js 15** | Runtime dependencies |

The lint rules, the formatter settings and how to fix common failures are described in [Frontend static analysis](frontend-static-analysis.md).

### Accessibility check

`npm run a11y` builds the app, then runs `tooling/a11y.ts` with Node.js (22.18 or newer, which runs TypeScript directly):

1. It serves `dist/` with Vite's `preview()` on port 4173, which proxies `/api` to `localhost:8000` like the dev server.
2. If no backend answers on port 8000, it starts one (`venv/bin/uvicorn`), and stops it at the end; one that was already running is left alone.
3. It opens the page in headless Chromium through Playwright, at 1280×900, and runs axe-core with `@axe-core/playwright` in seven states: stopped; playing with the drums muted; editing the chart with an unknown chord typed; naming a tune to save; with the third-party notices open; and with the messages for a sleeping API server and for one that never wakes.
4. `tooling/colorblind.ts` checks color blindness. It takes the text and background colors axe measured for every text element (its `color-contrast` passes and violations), and the palette pairs from `:root` in `App.css` that axe can't measure because they're on a gradient: the title, Play and Stop text, the tagline and status line. It simulates each color as seen with protanopia, deuteranopia and tritanopia (the Machado, Oliveira & Fernandes 2009 matrices at full severity, in linear RGB) and achromatopsia (luminance only), and recomputes the WCAG contrast ratio against each element's AA minimum. It also compares pairs told apart by color (Play vs Stop, a mute button on vs off, the focus outline, slider fill and current-beat highlight against the panel) with the CIEDE2000 color difference, flagging any below 10 along with the other cues that tell them apart.
5. `tooling/a11yReport.ts` turns the results into a Markdown report: a count per state, then each axe rule with the elements it found, most serious first, then the color-blindness section (a table per deficiency, text that drops below AA, and the look-alike pairs). An element found in only some states names them. The report is printed and saved to `frontend/a11y-report.md` (ignored by git).

All the accessibility checks should be run when building: `npm test`, whose `src/style.test.ts` fails if a palette contrast pair drops below AA, and `npm run a11y`. The developer decides how to address each finding in the report: fix it, accept it with a reason, or raise an issue.

It is for information and exits 0 whatever it finds. It exits 1 only when it can't run, for example when Playwright's headless Chromium isn't installed. `npm install` doesn't download it; install it once with `npx playwright install --only-shell chromium` (Chrome Headless Shell, into Playwright's cache in the user's home folder, not the project), and on Ubuntu or WSL its system libraries with `sudo npx playwright install-deps chromium`. A new version of the `playwright` package needs the install command run again. See the README for details. CI installs the two npm packages with the other dev dependencies (about 22 MB), but never downloads Chromium or runs the check.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`. A newer push to the same branch cancels a run that's still in progress. It has two jobs that run in parallel:

| Job | Steps |
|---|---|
| **Backend tests (pytest)** | Python 3.14: install `requirements.txt` (which includes `backend/requirements.txt`), `ruff check`, `ruff format --check`, `pytest` |
| **Frontend tests (vitest + build)** | Node 24: `npm ci`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build` |

A ruleset on GitHub, "Protect main", enforces this for `main`:

- Changes need a pull request, and both jobs must pass before it can be merged. No approving review is required.
- `main` can't be force-pushed or deleted.
- Nobody can bypass the rules, including the owner.

The ruleset finds the jobs by name, so if a job in `ci.yml` is renamed, update the ruleset too. Otherwise merging waits for a check that never runs.

Every merge to `main` is deployed to Render once CI passes. See the [deployment plan](deployment.md).

The repository uses SHA-256 object IDs. `actions/checkout` needs version 7 or newer to clone it, so the workflows use the v7 actions throughout.

A second workflow, `.github/workflows/claude.yml`, runs Claude Code when an issue, a pull request review or a comment mentions `@claude`. It doesn't run tests.
