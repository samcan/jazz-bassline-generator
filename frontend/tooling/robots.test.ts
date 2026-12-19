// @vitest-environment node
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('robots.txt asks every crawler to stay away from the whole site', () => {
  const text = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8')
  const rules = text.split('\n').filter((line) => line && !line.startsWith('#'))
  expect(rules).toEqual(['User-agent: *', 'Disallow: /'])
})
