// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  CREDITS_FILE,
  NOTICES_FILE,
  type NoticesFile,
  findLicenseFile,
  noticesFromDependencies,
  noticesFromModuleIds,
  packageDirFromId,
  packageNameFromId,
  parseSampleCredits,
  sampleNotices,
} from './thirdPartyNotices.ts'

const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

describe('packageNameFromId', () => {
  it.each([
    ['/app/node_modules/react/index.js', 'react'],
    ['/app/node_modules/@scope/pkg/dist/a.js', '@scope/pkg'],
    ['/app/node_modules/a/node_modules/b/lib/b.js', 'b'],
    ['/app/node_modules/a/node_modules/@s/c/c.js', '@s/c'],
    ['\0/app/node_modules/react/index.js?commonjs-proxy', 'react'],
    ['C:\\app\\node_modules\\react-dom\\client.js', 'react-dom'],
    ['C:\\app\\node_modules\\@scope\\pkg\\index.js', '@scope/pkg'],
  ])('%s -> %s', (id, name) => {
    expect(packageNameFromId(id)).toBe(name)
  })

  it.each(['/app/src/App.tsx', '\0vite/preload-helper.js', '/app/node_modules/', '/app/node_modules/@scope/'])(
    '%s is not in a package',
    (id) => {
      expect(packageNameFromId(id)).toBeNull()
    },
  )

  it('gives the innermost package directory', () => {
    expect(packageDirFromId('C:\\app\\node_modules\\a\\node_modules\\b\\x.js')).toBe(
      'C:/app/node_modules/a/node_modules/b',
    )
  })
})

describe('with a fake node_modules', () => {
  let root: string

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'notices-'))
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  function writePackage(dir: string, pkg: object, files: Record<string, string> = {}) {
    mkdirSync(dir, { recursive: true })
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg))
    for (const [name, text] of Object.entries(files)) {
      writeFileSync(path.join(dir, name), text)
    }
  }

  describe('findLicenseFile', () => {
    it.each([
      [['LICENSE'], 'LICENSE'],
      [['LICENSE.md'], 'LICENSE.md'],
      [['LICENCE'], 'LICENCE'],
      [['license.txt'], 'license.txt'],
      [['LICENSE-MIT'], 'LICENSE-MIT'],
      [['LICENSE.md', 'LICENSE'], 'LICENSE'],
      [['COPYING', 'LICENSE.txt'], 'LICENSE.txt'],
      [['COPYING'], 'COPYING'],
    ])('in %j finds %s', (names, expected) => {
      writePackage(root, {}, Object.fromEntries(names.map((n) => [n, 'text'])))
      expect(findLicenseFile(root)).toBe(path.join(root, expected))
    })

    it('returns null when there is no license file', () => {
      writePackage(root, {}, { 'README.md': 'readme', 'index.js': '' })
      mkdirSync(path.join(root, 'LICENSES'))
      expect(findLicenseFile(root)).toBeNull()
    })
  })

  describe('noticesFromModuleIds', () => {
    it('lists each package once, sorted, with its license text', () => {
      const nm = path.join(root, 'node_modules')
      writePackage(
        path.join(nm, 'zeta'),
        { name: 'zeta', version: '2.0.0', license: 'MIT' },
        { LICENSE: '  MIT text\n' },
      )
      writePackage(
        path.join(nm, '@s', 'alpha'),
        { name: '@s/alpha', version: '1.0.0', license: { type: 'ISC' } },
        { 'LICENSE.md': 'ISC text' },
      )
      writePackage(path.join(nm, 'bare'), {
        name: 'bare',
        version: '0.1.0',
        licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }],
      })

      const notices = noticesFromModuleIds([
        path.join(nm, 'zeta', 'a.js'),
        path.join(nm, 'zeta', 'b.js'),
        path.join(nm, '@s', 'alpha', 'index.js'),
        path.join(nm, 'bare', 'index.js'),
        path.join(root, 'src', 'main.ts'),
        path.join(nm, 'missing', 'index.js'),
      ])

      expect(notices.packages).toEqual([
        { name: '@s/alpha', version: '1.0.0', license: 'ISC', licenseText: 'ISC text' },
        { name: 'bare', version: '0.1.0', license: 'MIT OR Apache-2.0', licenseText: null },
        { name: 'zeta', version: '2.0.0', license: 'MIT', licenseText: 'MIT text' },
      ])
    })

    it('says UNKNOWN when package.json names no license', () => {
      const dir = path.join(root, 'node_modules', 'anon')
      writePackage(dir, { name: 'anon', version: '1.0.0' })
      expect(noticesFromModuleIds([path.join(dir, 'i.js')]).packages[0].license).toBe('UNKNOWN')
    })
  })

  describe('noticesFromDependencies', () => {
    it('follows runtime dependencies transitively, not devDependencies', () => {
      const nm = path.join(root, 'node_modules')
      writePackage(root, {
        name: 'app',
        dependencies: { a: '1' },
        devDependencies: { dev: '1' },
        optionalDependencies: { gone: '1' },
      })
      writePackage(path.join(nm, 'a'), { name: 'a', version: '1.0.0', dependencies: { b: '1' } })
      // b is nested under a, and depends on c, which is hoisted.
      writePackage(path.join(nm, 'a', 'node_modules', 'b'), {
        name: 'b',
        version: '1.0.0',
        dependencies: { c: '1' },
      })
      writePackage(path.join(nm, 'c'), { name: 'c', version: '1.0.0', dependencies: { a: '1' } })
      writePackage(path.join(nm, 'dev'), { name: 'dev', version: '1.0.0' })

      const names = noticesFromDependencies(root).packages.map((p) => p.name)
      expect(names).toEqual(['a', 'b', 'c'])
    })
  })
})

const CREDITS = `# Third-party licenses

Intro text.

## Drum Library v1

- **Authors:** Drum Co and Someone Else
- **License:** CC0 1.0 Universal (\`frontend/public/samples/drums/LICENSE\`)
- **Files used:** some.

| File | Original |
|---|---|

## Bass Library

- **Author:** Bass Co
- **License:** CC0 1.0 Universal (\`frontend/public/samples/bass/LICENSE\`)

## Something else

- **License:** MIT
`

describe('parseSampleCredits', () => {
  it('reads each sample library: name, authors, license and folder', () => {
    expect(parseSampleCredits(CREDITS)).toEqual([
      {
        library: 'Drum Library v1',
        authors: 'Drum Co and Someone Else',
        license: 'CC0 1.0 Universal',
        folder: 'drums',
      },
      { library: 'Bass Library', authors: 'Bass Co', license: 'CC0 1.0 Universal', folder: 'bass' },
    ])
  })

  it('needs an Authors line', () => {
    const noAuthors = '## Lib\n\n- **License:** CC0 (`samples/x/LICENSE`)\n'
    expect(() => parseSampleCredits(noAuthors)).toThrow('"Lib" has no Authors line')
  })
})

describe('sampleNotices', () => {
  let dir: string
  let samples: string
  let credits: string

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'samples-'))
    samples = path.join(dir, 'samples')
    credits = path.join(dir, CREDITS_FILE)
    writeFileSync(credits, CREDITS)
    for (const folder of ['drums', 'bass']) {
      mkdirSync(path.join(samples, folder), { recursive: true })
      writeFileSync(path.join(samples, folder, 'LICENSE'), `\n${folder} license text\n`)
    }
    writeFileSync(path.join(samples, 'README.md'), 'not a folder')
  })

  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it("adds each folder's license text, in the order of the credits file", () => {
    const notices = sampleNotices(samples, credits)
    expect(notices.map((n) => [n.library, n.folder, n.licenseText])).toEqual([
      ['Drum Library v1', 'drums', 'drums license text'],
      ['Bass Library', 'bass', 'bass license text'],
    ])
  })

  it('refuses a sample folder without a credit', () => {
    mkdirSync(path.join(samples, 'piano'))
    expect(() => sampleNotices(samples, credits)).toThrow('Sample folder "piano" isn\'t credited')
  })

  it('refuses a sample folder without a LICENSE file', () => {
    rmSync(path.join(samples, 'bass', 'LICENSE'))
    expect(() => sampleNotices(samples, credits)).toThrow('Sample folder "bass" has no LICENSE file')
  })

  it('refuses a credit for a folder that does not exist', () => {
    rmSync(path.join(samples, 'bass'), { recursive: true })
    expect(() => sampleNotices(samples, credits)).toThrow('credits sample folder "bass", which doesn\'t exist')
  })
})

describe('the committed samples', () => {
  it('credit every sample folder, with its license text', () => {
    const notices = sampleNotices(path.join(FRONTEND, 'public', 'samples'), path.join(FRONTEND, '..', CREDITS_FILE))
    expect(notices.map((n) => [n.library, n.authors, n.license, n.folder])).toEqual([
      ['Virtuosity Drums v0.925', 'Versilian Studios LLC and Karoryfer Lecolds', 'CC0 1.0 Universal', 'drums'],
      ['Meatbass', 'Karoryfer Lecolds', 'CC0 1.0 Universal', 'bass'],
    ])
    for (const notice of notices)
      expect(notice.licenseText).toMatch(/^Creative Commons Legal Code\s+CC0 1\.0 Universal/)
  })
})

describe('vite build', () => {
  it('emits notices for the bundled packages only', async () => {
    const frontend = FRONTEND
    const result = await build({ root: frontend, logLevel: 'silent', build: { write: false } })
    const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => ('output' in r ? r.output : []))
    const asset = outputs.find((o) => o.fileName === NOTICES_FILE)
    expect(asset?.type).toBe('asset')
    const source = asset?.type === 'asset' ? asset.source : ''
    const notices: NoticesFile = JSON.parse(typeof source === 'string' ? source : new TextDecoder().decode(source))
    const names = notices.packages.map((p) => p.name)

    expect(names).toEqual(expect.arrayContaining(['react', 'react-dom', 'tone']))
    for (const tool of ['vite', 'vitest', 'typescript', '@testing-library/react', 'jsdom']) {
      expect(names).not.toContain(tool)
    }
    for (const notice of notices.packages) {
      expect(notice.version).not.toBe('')
      expect(notice.license).not.toBe('UNKNOWN')
    }
    const react = notices.packages.find((p) => p.name === 'react')
    expect(react?.license).toBe('MIT')
    expect(react?.licenseText).toMatch(/Permission is hereby granted/)
    expect(notices.samples.map((s) => s.folder)).toEqual(['drums', 'bass'])
    const icons = notices.packages.find((p) => p.name === '@material-symbols/svg-400')
    expect(icons?.license).toBe('Apache-2.0')
    expect(icons?.licenseText).toMatch(/Apache License\s+Version 2\.0/)
    for (const font of ['@fontsource/fascinate-inline', '@fontsource/poiret-one']) {
      const notice = notices.packages.find((p) => p.name === font)
      expect(notice?.license, font).toBe('OFL-1.1')
      expect(notice?.licenseText).toMatch(/SIL Open Font License, Version 1\.1/)
    }
  }, 120_000)
})

describe('vite dev', () => {
  it('lists the bundled fonts, which are runtime dependencies', () => {
    const names = noticesFromDependencies(FRONTEND).packages.map((p) => p.name)
    expect(names).toEqual(expect.arrayContaining(['@fontsource/fascinate-inline', '@fontsource/poiret-one']))
  })
})
