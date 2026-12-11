// The third-party license notices, which the third-party-notices Vite
// plugin (plugins/thirdPartyNotices.ts) generates. Types only, so the
// plugin can import this file under Node.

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
