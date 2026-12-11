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
