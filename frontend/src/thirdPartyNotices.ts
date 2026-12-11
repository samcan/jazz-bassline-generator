// The third-party license notices, which the third-party-notices Vite
// plugin (plugins/thirdPartyNotices.ts) generates: the npm packages bundled
// into the app, and the instrument sample libraries. Types only, so the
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

/** A sample library whose recordings are in public/samples/<folder>/. */
export interface SampleNotice {
  /** e.g. "Black and Blue Basses" */
  library: string
  /** e.g. "Karoryfer Samples" */
  authors: string
  /** e.g. "CC0 1.0 Universal" */
  license: string
  /** The folder under public/samples/, e.g. "bass". */
  folder: string
  /** Full text of the LICENSE file in that folder. */
  licenseText: string
}

export interface NoticesFile {
  packages: PackageNotice[]
  samples: SampleNotice[]
}
