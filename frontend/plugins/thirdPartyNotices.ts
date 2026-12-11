// Vite plugin that collects the license notices of the third-party npm
// packages shipped to the browser, and serves them as
// /third-party-notices.json.
//
// - `vite build`: the packages are those whose modules end up in the
//   bundle, so build tools and test libraries are never listed.
// - `vite dev`: there is no bundle, so the packages are found by following
//   the runtime `dependencies` of package.json.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

export const NOTICES_FILE = 'third-party-notices.json'

export interface PackageNotice {
  name: string
  version: string
  /** SPDX expression from package.json, e.g. "MIT". */
  license: string
  /** Full text of the package's license file, or null if it has none. */
  licenseText: string | null
}

export interface NoticesFile {
  packages: PackageNotice[]
}

const NODE_MODULES = '/node_modules/'

function normalize(id: string): string {
  // Rollup marks virtual modules with \0 and adds queries such as
  // ?commonjs-proxy; Windows paths use backslashes.
  return id.replace(/^\0/, '').replace(/\?.*$/, '').replaceAll('\\', '/')
}

/**
 * The directory of the npm package a module id belongs to, or null if the
 * module is not in node_modules. Nested node_modules resolve to the
 * innermost package.
 */
export function packageDirFromId(id: string): string | null {
  const file = normalize(id)
  const at = file.lastIndexOf(NODE_MODULES)
  if (at === -1) return null
  const rest = file.slice(at + NODE_MODULES.length).split('/')
  const nameParts = rest[0]?.startsWith('@') ? 2 : 1
  if (rest.length <= nameParts || rest.slice(0, nameParts).some((p) => !p)) {
    return null
  }
  return file.slice(0, at + NODE_MODULES.length) + rest.slice(0, nameParts).join('/')
}

/** The npm package name a module id belongs to, e.g. "@scope/pkg". */
export function packageNameFromId(id: string): string | null {
  const dir = packageDirFromId(id)
  if (dir === null) return null
  return dir.slice(dir.lastIndexOf(NODE_MODULES) + NODE_MODULES.length)
}

const LICENSE_FILE = /^(licen[cs]e|copying)([.-].*)?$/i

/**
 * The path of a package's license file, or null if it has none. Prefers
 * LICENSE over COPYING, and a plain name over one with an extension.
 */
export function findLicenseFile(dir: string): string | null {
  const candidates = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && LICENSE_FILE.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
  return candidates.length > 0 ? path.join(dir, candidates[0]) : null
}

function rank(fileName: string): number {
  const copying = /^copying/i.test(fileName) ? 2 : 0
  const extension = fileName.includes('.') ? 1 : 0
  return copying + extension
}

interface PackageJson {
  name?: string
  version?: string
  license?: string | { type?: string }
  licenses?: { type?: string }[]
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
}

function readPackageJson(dir: string): PackageJson {
  return JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))
}

function licenseName(pkg: PackageJson): string {
  if (typeof pkg.license === 'string') return pkg.license
  if (pkg.license?.type) return pkg.license.type
  const types = (pkg.licenses ?? []).map((l) => l.type).filter(Boolean)
  return types.length > 0 ? types.join(' OR ') : 'UNKNOWN'
}

/** The notice of the package in `dir`. */
export function readNotice(dir: string): PackageNotice {
  const pkg = readPackageJson(dir)
  const licenseFile = findLicenseFile(dir)
  return {
    name: pkg.name ?? path.basename(dir),
    version: pkg.version ?? '',
    license: licenseName(pkg),
    licenseText: licenseFile ? readFileSync(licenseFile, 'utf8').trim() : null,
  }
}

/** Notices sorted by name, then version, one per name and version. */
export function noticesFromDirs(dirs: Iterable<string>): NoticesFile {
  const byKey = new Map<string, PackageNotice>()
  for (const dir of new Set(dirs)) {
    const notice = readNotice(dir)
    byKey.set(`${notice.name}@${notice.version}`, notice)
  }
  const packages = [...byKey.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
  )
  return { packages }
}

/** Notices of the packages that the given bundled module ids belong to. */
export function noticesFromModuleIds(ids: Iterable<string>): NoticesFile {
  const dirs: string[] = []
  for (const id of ids) {
    const dir = packageDirFromId(id)
    if (dir !== null && existsSync(path.join(dir, 'package.json'))) dirs.push(dir)
  }
  return noticesFromDirs(dirs)
}

/** Node's lookup: the nearest node_modules/<name> at or above `fromDir`. */
function resolvePackageDir(name: string, fromDir: string): string | null {
  let dir = fromDir
  for (;;) {
    const candidate = path.join(dir, 'node_modules', name)
    if (existsSync(path.join(candidate, 'package.json'))) return candidate
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

/**
 * Notices of the runtime dependencies of the project in `root`, followed
 * transitively. Optional dependencies that are not installed are skipped.
 */
export function noticesFromDependencies(root: string): NoticesFile {
  const found = new Set<string>()
  const visit = (dir: string) => {
    const pkg = readPackageJson(dir)
    const names = Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })
    for (const name of names) {
      const depDir = resolvePackageDir(name, dir)
      if (depDir === null || found.has(depDir)) continue
      found.add(depDir)
      visit(depDir)
    }
  }
  visit(root)
  return noticesFromDirs(found)
}

export default function thirdPartyNotices(): Plugin {
  let root = process.cwd()
  return {
    name: 'third-party-notices',
    configResolved(config) {
      root = config.root
    },
    configureServer(server) {
      server.middlewares.use(`/${NOTICES_FILE}`, (_req, res) => {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(noticesFromDependencies(root)))
      })
    },
    generateBundle(_options, bundle) {
      const ids = Object.values(bundle).flatMap((output) =>
        output.type === 'chunk' ? output.moduleIds : [],
      )
      this.emitFile({
        type: 'asset',
        fileName: NOTICES_FILE,
        source: JSON.stringify(noticesFromModuleIds(ids), null, 2),
      })
    },
  }
}
