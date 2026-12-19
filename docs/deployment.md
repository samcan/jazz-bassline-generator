# Deployment plan

How the app will go from running locally to a small online demo (issue #18). The demo is live, but the plan isn't finished: unticked items are still open. At launch, this document becomes the deployment guide.

- **The app:** <https://jazz-bassline-generator-ww0h.onrender.com/>
- **The API:** <https://jazz-bassline-generator.onrender.com>, which the app reaches through its own address, under `/api`

**Progress (December 18, 2026):** the hosting trial (phase 0) worked. The message for a sleeping server (most of phase 2) is built; see [Waking the server](server-wake.md). The repository is public, `main` is protected (phase 4), and every merge to `main` deploys (phase 5). Phases 1 to 5 all have open items, and the launch checks (phase 6) haven't started.

## Decisions

| Topic | Decision | Status |
|---|---|---|
| Audience | A demo for a few people, with no password. A `robots.txt` asks crawlers to stay away. | Decided |
| Budget | Free, or low-cost with a hard limit | Decided |
| Sleeping when idle | Fine, as long as the page says that the server is waking up | Decided |
| Releases | Every merge to `main` goes live once CI passes. No staging site. | Decided |
| Monitoring | None for now: no uptime check, error tracking or analytics | Decided |
| Launch scope | Issues #9, #10 and #26 don't need to ship first | Decided |
| Host | Render's free plan | Decided |
| Payment card | None on file | Assumed |
| Address | A free `onrender.com` address, no custom domain | Decided |
| Repository | Public (phase 4) | Done |
| License for our own code | MIT suggested; the owner chooses | Open |
| Devices to test | iPhone Safari, Android Chrome, and desktop Chrome, Firefox and Safari | Assumed |

## Hosting

Two free Render services, both deployed from `main`:

| Service | Serves | Sleeps? |
|---|---|---|
| Static site | `frontend/dist`: the page, scripts, fonts and samples | No |
| Python web service | `/api`, run by Uvicorn | After 15 idle minutes |

The static site forwards `/api/*` to the web service with a rewrite rule. The browser sees one address, so the frontend keeps its relative URLs and needs no CORS.

The two are separate so that the page can load while the server sleeps and show our own message. If the server also delivered the page, visitors would get Render's loading screen instead.

### Limits

As of December 2026, from Render's documentation on [free services](https://render.com/docs/free) and [bandwidth](https://render.com/docs/outbound-bandwidth):

- A sleeping web service takes about one minute to wake.
- 750 server hours a month, enough to run one service nonstop.
- 5 GB of bandwidth a month for both services together. A first visit downloads about 3.2 MB, so that's roughly 1,500 first visits.
- 0.1 CPU and 512 MB of memory.
- **With no payment card, going over a limit costs nothing:** Render suspends the services, or stops new builds, until the next month. Adding a card turns extra bandwidth into a charge, so don't add one without deciding on a new budget.

Render advises against using free services for production. That's acceptable for this demo.

## Phases

Each phase has its own unit tests. At the end of each one, the full check in `AGENTS.md` must pass, and the phase is committed with its documentation. Phases that change the user interface also need `npm run a11y`, with its findings reported to the owner.

### Phase 0: Try the hosting

A throwaway trial to settle the unknowns that the design depends on. It produces no app code, so it has no unit tests. The owner creates the Render account.

- [ ] Sign up without a payment card.
- [x] Render can clone this repository. It uses SHA-256 object IDs, which some Git tools don't support.
- [x] The static site's rewrite forwards `/api/*` to the web service, including `POST` requests with a body.
- [x] Record what `/api` returns through the rewrite while the service sleeps: the status, the body, and how long it waits. **Result:** one request to `/api/health`, probably while the service was asleep, was held for 16 seconds and then answered normally (status 200, the expected JSON). The message from phase 2 is built to cope with network errors, 5xx errors, HTML pages and no reply. A 4xx reply would show an error instead of waiting, and would need a fix.
- [x] Requesting a 16-chorus Rhythm Changes line is fast enough on 0.1 CPU. **Result:** 0.7 to 0.9 seconds, against about 60 ms on the development machine.

**If it fails:** stop and choose again with the owner. Vercel's Hobby plan is the backup; the backend would need adapting to run as functions.

### Phase 1: Backend readiness

- [x] Split the requirements into runtime (`backend/requirements.txt`) and development (`requirements.txt`, which includes the runtime file). pytest, HTTPX, Ruff and soundfile are development only.
- [x] Pin the versions in both files. The packages that these depend on, such as Starlette, are not pinned.
- [ ] Pin the Python version to match CI (3.14).
- [x] Add `GET /api/health`, which returns a small JSON body that the frontend can recognize: `{"status": "ok"}`.
- [ ] Read settings from environment variables. Allow the localhost CORS origins and serve `/docs`, `/redoc` and `/openapi.json` only in development.
- [ ] Define the production start command: Uvicorn without `--reload`, listening on `0.0.0.0` and the host's `PORT`, with proxy headers.
- [x] Update the docs for the new requirements files. CI and the README still install `requirements.txt`, which covers both.

**Tests:** the health endpoint (done); the requirements files (done); CORS and the API docs on in development and off in production.

### Phase 2: Sleeping server and network problems

- [x] Show "Waking up the API server…" over the controls and chart when the server doesn't answer promptly: on page load, and later if it has gone back to sleep when someone presses Play or changes the tune or key.
- [x] Keep checking for about 90 seconds, then show an error with a "Try again" button.
- [x] Count the server as awake only when the API itself answers: the expected JSON from `/api/health`, or a reply to the request. Render may answer with its own loading page.
- [x] Repeat a request once after a network or server error, when the server is awake. Don't repeat 4xx errors. This covers the tunes, the chart and the first request after Play.
- [ ] Give every API request a timeout. Today only the health checks have one: a repeated request, or a later chorus in loop mode, can wait forever.
- [ ] In loop mode, retry fetching the next chorus. Today one failed request stops the music. If no new chorus arrives in time, repeat the last one instead of stopping.
- [ ] Fix the stuck Play button: if `engine.preload()` rejects, `App.tsx` only logs it and the button stays on "Loading…". Show an error instead.
- [x] Replace "Is the backend running?" with wording for visitors.
- [ ] Add a React error boundary, so a crash shows a message and not a blank page.
- [x] Announce the message to screen readers.

**Tests done:** repeated requests, waiting and giving up, with fake timers; replies that don't count as a healthy server; the message appears and clears; "Try again" works.

**Tests to add:** request timeouts; loop mode survives a failed request; a failed preload shows an error; the error boundary.

### Phase 3: Site files and download size

- [x] Add `frontend/public/robots.txt`, which disallows everything for all crawlers. It's a request, not a lock: the address can still appear in search results if another site links to it.
- [ ] Import `vexflow/bravura` in place of `vexflow`, which bundles fonts that the chart doesn't use. A trial build went from 914 kB to 611 kB gzipped. Compare the chart before and after.
- [ ] Add a page description, and an empty favicon entry that avoids a 404. No image files.
- [ ] Caching: long-term for the hashed files in `assets/`; always revalidate `index.html`; a shorter time for `samples/`, whose names don't change when their contents do.
- [ ] Security headers: a content security policy, `X-Content-Type-Options`, `Referrer-Policy`, and protection against framing. Tone.js and VexFlow may need `blob:` workers, `data:` fonts and inline styles, so test the policy with playback and the chart.

**Tests:** `robots.txt` disallows everything (done); the page has its description and favicon entry; the chart tests pass with the new import. If the headers are kept in a file, check their values too.

### Phase 4: Make the repository public

The repository became public in December 2026, before the items under "Before" were finished. They still need doing.

A first look in December 2026 found no secrets, home-folder paths or personal email addresses in the history. Commits use GitHub's no-reply address, and every sample ever committed is credited as CC0. That was a simple pattern search, so the scan below is still needed.

Before:

- [ ] Choose a license for our own code and add it as `LICENSE` in the root. Without one, people can see the code but have no permission to reuse it. Say in the README that the samples and npm packages keep their own licenses.
- [ ] Scan the whole history, on every branch, with a dedicated tool such as Gitleaks. If it finds a secret, revoke it first; deleting it from the code isn't enough.
- [ ] Read through the issues, pull requests, comments and Actions logs. [They become public too](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility).
- [ ] Delete the old branches that aren't needed (`font-trial`, `walking-bass-backup`), if the owner agrees.
- [ ] Review `.github/workflows/claude.yml`. Anyone will be able to write `@claude` in an issue or comment, and the workflow uses the `CLAUDE_CODE_OAUTH_TOKEN` secret. Confirm in the action's official documentation that only people with write access can trigger it, never set `allowed_non_write_users`, and consider limiting the job to the owner.
- [ ] Pin the GitHub Actions to commit hashes, and give the CI workflow read-only permissions.

After:

- [x] Check that the footer's "Source" link works while signed out of GitHub.
- [x] Protect `main`: require a pull request and both CI jobs. See [Tooling and CI](tooling-and-ci.md#continuous-integration).
- [ ] Require approval before workflows run on pull requests from outside contributors.
- [ ] Turn on secret scanning with push protection, and Dependabot alerts.
- [x] Update `docs/tooling-and-ci.md`, which said that merging couldn't be blocked.

**Tests:** `LICENSE` exists; the Claude workflow doesn't set `allowed_non_write_users`; the CI workflow has read-only permissions.

### Phase 5: Deploy from `main`

- [ ] Describe both services in a `render.yaml` file, so that the setup is reviewed and versioned. Confirm that it supports the rewrite and the headers; otherwise set them in the dashboard and record them here.
- [x] Build the static site from the repository root, not from `frontend/`: the third-party notices are built from `THIRD_PARTY_LICENSES.md`, which is in the root.
- [ ] Use `backend/requirements.txt` for the web service, and `/api/health` as its health check.
- [x] Set both services to deploy [after CI checks pass](https://render.com/docs/deploys). Until this was set, the site was rebuilt without waiting for CI.
- [ ] Add a CI job that serves the built site with the API, loads the page in headless Chromium, presses Play and checks that the beat highlight moves.
- [x] Merge a small change, and check that it goes live.
- [ ] Check that a deploy waits for CI, and that a commit with failing checks doesn't go live.

The services deploy separately, so for a short time the new page can meet the old API, or the reverse. API changes need to work with the previous frontend.

**Tests:** `render.yaml` uses the right commands, paths and deploy setting; the browser test above.

### Phase 6: Launch

- [ ] Test on every device in the table above: samples load, the sound is in time, the chart follows the beat, and playback works after the server has slept. Firefox on Android crackles after repeated plays (issue #39).
- [ ] On phones, also test the iPhone's silent switch, and what happens when the screen locks during a tune.
- [ ] Check the live site: HTTPS, `robots.txt`, the headers, the third-party notices, and the "Waking up the API server…" message.
- [ ] Practice a rollback. Free services can return to the two most recent deploys.
- [ ] Turn this document into the deployment guide: how to deploy, roll back, read the logs and check usage.
- [ ] Update the README and the docs that describe the app as local, and correct "Node.js 20+" (the tools need 20.19 or 22.12, and the accessibility check 22.18).
- [ ] Close issue #18.

**Tests:** unit tests for anything fixed during device testing.

## Later, if needed

- Keep a phone's screen awake while playing.
- Automatic dependency updates with Dependabot.
- An always-on server, from about $7 a month.
- A custom domain. It must serve the app from the top level: `/api` and `/samples/` are fixed paths.
- Monitoring. A frequent uptime check would keep the server awake and use up its hours.
- Rate limiting, if the API is abused.
