// Accessibility check: `npm run a11y` (which builds the app first).
//
// Serves the built app with `vite preview`, starts the backend if it isn't
// already running on port 8000, opens the page in headless Chromium with
// Playwright and runs axe-core in seven states: stopped, playing with the
// drums muted, editing the chart with an unknown chord typed, naming a
// tune to save, with the third-party notices open, and with the messages for a
// sleeping API server and for one that never wakes. Then simulates color
// blindness on the text colors axe measured and on the palette's gradient and
// look-alike pairs (tooling/colorblind.ts). Prints a Markdown report and saves
// it to a11y-report.md.
//
// The check is for information: it exits 0 whatever it finds. It exits 1
// only if it can't run, e.g. when Chromium isn't installed.

import AxeBuilder from '@axe-core/playwright'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Page } from 'playwright'
import { preview } from 'vite'
import { formatReport, type StateResult } from './a11yReport.ts'
import { checkColorBlindness, formatColorBlindness, pairsFromAxe, paletteFromCss, resolvePairs } from './colorblind.ts'

const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO = path.resolve(FRONTEND, '..')
const BACKEND_URL = 'http://localhost:8000'
const VIEWPORT = { width: 1280, height: 900 }
const REPORT_FILE = path.join(FRONTEND, 'a11y-report.md')

async function backendIsUp(): Promise<boolean> {
  try {
    return (await fetch(`${BACKEND_URL}/api/presets`)).ok
  } catch {
    return false
  }
}

/** Starts the backend unless one is already running; returns the process it started, if any. */
async function startBackend(): Promise<ChildProcess | null> {
  if (await backendIsUp()) return null
  const uvicorn = path.join(REPO, 'venv', 'bin', 'uvicorn')
  if (!existsSync(uvicorn))
    throw new Error(`The backend isn't running and ${uvicorn} doesn't exist; see Setup in README.md.`)
  const backend = spawn(uvicorn, ['app.main:app', '--app-dir', 'backend', '--port', '8000'], {
    cwd: REPO,
    stdio: 'ignore',
  })
  for (let i = 0; i < 60; i++) {
    if (await backendIsUp()) return backend
    await new Promise((r) => setTimeout(r, 250))
  }
  backend.kill()
  throw new Error('The backend did not start within 15 seconds.')
}

let axeVersion = '?'
// axe's color-contrast results (passes and violations) per state, for the color-blindness check.
const contrastResults: Parameters<typeof pairsFromAxe>[0] = []

async function check(page: Page, state: string): Promise<StateResult> {
  const { violations, incomplete, passes, testEngine } = await new AxeBuilder({ page }).analyze()
  axeVersion = testEngine.version
  contrastResults.push({ state, rules: [...passes, ...violations] })
  return { state, violations, incomplete }
}

async function main(): Promise<void> {
  const backend = await startBackend()
  const server = await preview({ root: FRONTEND, logLevel: 'warn', preview: { port: 4173 } })
  let browser
  try {
    browser = await chromium.launch().catch((e: unknown) => {
      throw new Error(
        `Playwright's headless Chromium could not start. Install it with` +
          ` \`npx playwright install --only-shell chromium\`, and on Ubuntu or WSL its system libraries with` +
          ` \`sudo npx playwright install-deps chromium\` (see "Accessibility checks" in README.md).\n\n${String(e)}`,
      )
    })
    const url = server.resolvedUrls?.local[0] ?? 'http://localhost:4173/'
    const page = await (await browser.newContext({ viewport: VIEWPORT })).newPage() // axe needs a context
    await page.goto(url, { waitUntil: 'networkidle' })
    await page.getByLabel('Tune').locator('option').first().waitFor({ state: 'attached' })
    await page.getByRole('button', { name: 'Play' }).waitFor()
    await page.evaluate('document.fonts.ready.then(() => true)') // a string: this file is typed without the DOM

    const results = [await check(page, 'stopped')]
    await page.getByRole('button', { name: 'Play' }).click()
    await page.getByRole('button', { name: 'Stop' }).waitFor()
    await page.getByRole('button', { name: 'Mute drums' }).click()
    results.push(await check(page, 'playing, drums muted'))
    await page.getByRole('button', { name: 'Stop' }).click()
    await page.getByRole('button', { name: 'Edit chart' }).click()
    await page.getByRole('button', { name: /^Bar 2, beat 1:/ }).click()
    await page.getByRole('textbox', { name: 'Chord for' }).fill('Cfoo')
    await page.keyboard.press('Enter')
    await page.getByText("isn't a chord").waitFor()
    results.push(await check(page, 'editing the chart'))
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Done' }).click()
    await page.getByRole('button', { name: 'Save as' }).click()
    await page.getByRole('textbox', { name: 'Name' }).fill('')
    await page.keyboard.press('Enter')
    await page.getByText('Give the tune a name.').waitFor()
    results.push(await check(page, 'naming a tune'))
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Third-party notices' }).click()
    await page
      .getByRole('dialog')
      .getByRole('heading', { name: /instrument samples/i })
      .waitFor()
    results.push(await check(page, 'notices open'))

    // A sleeping server, with a clock we control to skip the 90-second wait.
    const asleep = await page.context().newPage()
    await asleep.clock.install()
    await asleep.route('**/api/**', (route) => route.fulfill({ status: 503, body: '' }))
    await asleep.goto(url)
    await asleep.getByText('Waking up the API server…').waitFor()
    results.push(await check(asleep, 'server waking'))
    for (let i = 0; i < 40; i++) await asleep.clock.runFor(3000)
    await asleep.getByRole('button', { name: 'Try again' }).waitFor()
    results.push(await check(asleep, 'server not responding'))

    const palette = resolvePairs(paletteFromCss(readFileSync(path.join(FRONTEND, 'src', 'App.css'), 'utf8')))
    const colorBlindness = formatColorBlindness(
      checkColorBlindness(pairsFromAxe(contrastResults), palette.contrast, palette.distinct),
    )
    const report = formatReport(
      results,
      {
        url,
        axeVersion,
        browser: `Chromium ${browser.version()}`,
        viewport: `${VIEWPORT.width}×${VIEWPORT.height}`,
      },
      colorBlindness,
    )
    writeFileSync(REPORT_FILE, report)
    console.log(report)
    console.log(`Saved to ${path.relative(process.cwd(), REPORT_FILE)}.`)
  } finally {
    await browser?.close()
    await server.close()
    backend?.kill()
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
