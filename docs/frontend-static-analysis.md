# Frontend static analysis

The TypeScript and React code in `frontend/` is checked by three tools: oxlint, oxfmt and the TypeScript compiler. All three run in CI on every pull request, and all three can be run locally before opening one.

## Running the checks locally

From `frontend/`:

```bash
npm run lint           # oxlint, type-aware, fails on warnings
npm run format:check   # oxfmt, fails if any file isn't formatted
npm run build          # tsc -b type-check, then the Vite build
```

To fix formatting, run `npm run format`. It rewrites files in place.

## Linting: oxlint

[oxlint](https://oxc.rs/docs/guide/usage/linter) is configured in `frontend/.oxlintrc.json`. It uses the `react`, `typescript` and `oxc` plugins along with oxlint's default correctness rules. On top of those:

| Rule | Level | What it catches |
| --- | --- | --- |
| `react/rules-of-hooks` | error | Hooks called conditionally or outside components |
| `react/only-export-components` | warn | Files that export non-components, which breaks fast refresh |
| `typescript/no-floating-promises` | error | A promise that is neither awaited nor handled |
| `typescript/no-misused-promises` | error | An async function passed where a plain callback is expected, such as an `onClick` handler |
| `typescript/await-thenable` | error | `await` on a value that isn't a promise |

The last three rules are **type-aware**: they need TypeScript's type information. oxlint gets it from the `oxlint-tsgolint` add-on, which is turned on by the `--type-aware` flag in the `lint` script.

The script also passes `--deny-warnings`, so a warning fails the check just like an error does.

### Fixing common failures

- **`no-floating-promises`**: `await` the promise, or add `.catch(...)`. If the promise really is meant to run unattended and handles its own errors, mark that with `void`, as in `void engine.start()`.
- **`no-misused-promises`** on an event handler: wrap the async function, as in `onPlay={() => void onPlay()}`. Only do this when the async function catches its own errors.
- To turn off a rule for one line, add `// oxlint-disable-next-line <rule>` with a comment saying why. Use this sparingly.

## Formatting: oxfmt

[oxfmt](https://oxc.rs/docs/guide/usage/formatter) is the Oxc project's Prettier-compatible formatter. It's configured in `frontend/.oxfmtrc.json`:

- single quotes
- no semicolons
- a print width of 120 columns

It formats TypeScript, CSS, JSON and HTML. It skips files in `.gitignore` (such as `dist/` and `node_modules/`) and `package-lock.json`, which npm writes.

## Type checking: tsc

`npm run build` runs `tsc -b` before the Vite build, so a type error fails the build. The settings are in `frontend/tsconfig.app.json` (app code in `src/`) and `frontend/tsconfig.node.json` (the Vite config, `plugins/` and `tooling/`).

## In CI

The `frontend` job in `.github/workflows/ci.yml` runs these steps in order:

1. `npm run lint`
2. `npm run format:check`
3. `npm test`
4. `npm run build`

## Guarding the setup

`frontend/tooling/staticAnalysis.test.ts` is a Vitest test that checks the setup itself: the lint and format scripts and their flags, the rules that must stay errors, the formatter style, and the CI steps. If someone loosens the checks, for example by removing `--deny-warnings`, this test fails.
