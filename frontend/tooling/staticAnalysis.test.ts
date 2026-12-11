// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const root = new URL('..', import.meta.url)
const readJson = (name: string) => JSON.parse(readFileSync(new URL(name, root), 'utf8'))

describe('oxlint setup', () => {
  const pkg = readJson('package.json')
  const config = readJson('.oxlintrc.json')

  it('lint script runs type-aware rules and fails on warnings', () => {
    expect(pkg.scripts.lint).toMatch(/^oxlint\b/)
    expect(pkg.scripts.lint).toContain('--type-aware')
    expect(pkg.scripts.lint).toContain('--deny-warnings')
  })

  it('has the type-aware add-on installed as a dev dependency', () => {
    expect(pkg.devDependencies).toHaveProperty('oxlint')
    expect(pkg.devDependencies).toHaveProperty('oxlint-tsgolint')
  })

  it.each(['typescript/await-thenable', 'typescript/no-floating-promises', 'typescript/no-misused-promises'])(
    'turns on %s as an error',
    (rule) => {
      expect(config.rules[rule]).toBe('error')
    },
  )

  it('keeps the React hooks rule as an error', () => {
    expect(config.rules['react/rules-of-hooks']).toBe('error')
  })
})

describe('oxfmt setup', () => {
  const pkg = readJson('package.json')
  const config = readJson('.oxfmtrc.json')

  it('has format and format:check scripts', () => {
    expect(pkg.devDependencies).toHaveProperty('oxfmt')
    expect(pkg.scripts.format).toBe('oxfmt')
    expect(pkg.scripts['format:check']).toBe('oxfmt --check')
  })

  it('keeps the project style: single quotes, no semicolons, 120 columns', () => {
    expect(config).toMatchObject({ singleQuote: true, semi: false, printWidth: 120 })
  })
})

describe('CI workflow', () => {
  const workflow = readFileSync(new URL('../.github/workflows/ci.yml', root), 'utf8')

  it.each(['npm run lint', 'npm run format:check', 'npm test', 'npm run build'])('runs %s', (step) => {
    expect(workflow).toContain(`run: ${step}`)
  })
})
