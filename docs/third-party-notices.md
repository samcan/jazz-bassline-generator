# Third-party notices

The app shows the license notices of the open-source packages it ships to the browser, and of the sample libraries its instrument sounds come from. A small **Third-party notices** link in the page footer opens them in a modal.

## Which packages are listed

Only npm packages whose code ends up in the built JavaScript bundle are listed, including indirect dependencies such as `scheduler` (from `react-dom`) and `standardized-audio-context` (from `tone`), and the two font packages (`@fontsource/fascinate-inline` and `@fontsource/poiret-one`, SIL Open Font License), whose CSS and font files are bundled, and the icon package (`@material-symbols/svg-400`, Apache License 2.0). Build tools and test libraries, such as Vite, Vitest and TypeScript, aren't shipped, so they aren't listed.

The list is built automatically, so it stays correct when dependencies are added, removed or updated. Nothing needs to be edited by hand.

## How the list is built

`frontend/plugins/thirdPartyNotices.ts` is a Vite plugin, registered in `frontend/vite.config.ts`. It produces `third-party-notices.json`:

```json
{
  "packages": [
    {
      "name": "react",
      "version": "19.3.1",
      "license": "MIT",
      "licenseText": "MIT License\n\nCopyright (c) Meta Platforms, Inc. and affiliates. …"
    }
  ],
  "samples": [
    {
      "library": "Meatbass",
      "authors": "Karoryfer Lecolds",
      "license": "CC0 1.0 Universal",
      "folder": "bass",
      "licenseText": "Creative Commons Legal Code\n\nCC0 1.0 Universal …"
    }
  ]
}
```

`samples` lists the instrument sample libraries; see [Sample libraries](#sample-libraries) below.

- **`npm run build`**: when the bundle is written, the plugin takes the ID of every module in each output chunk, keeps those under `node_modules/`, and works out which package each belongs to. It handles scoped packages (`@scope/name`), nested `node_modules`, and Windows paths. It writes `dist/third-party-notices.json` next to `index.html`.
- **`npm run dev`**: there's no bundle, so the dev server serves `/third-party-notices.json` by following the `dependencies` and `optionalDependencies` in `frontend/package.json`, the way Node finds packages. This can list a few more packages than the build, if the bundle leaves some out.

For each package the plugin reads the following:

| Field | Where it comes from |
|---|---|
| `name`, `version` | the package's `package.json` |
| `license` | `license` in `package.json`; for older packages, the types in `licenses`, joined with `OR`; `UNKNOWN` if neither is there |
| `licenseText` | the package's license file: `LICENSE`, `LICENCE` or `COPYING`, with or without an extension such as `.md` or `.txt`. A plain `LICENSE` is preferred over `COPYING` and over a name with an extension. `null` if there is none. |

Packages are sorted by name, and listed once per name and version.

The types of the file are in `frontend/src/thirdPartyNotices.ts`, which both the plugin and the app import.

## The modal

`frontend/src/components/ThirdPartyNotices.tsx` renders the footer link and the modal. `App.tsx` puts it in a `<footer>` after `<main>`.

- The modal is a native `<dialog>` opened with `showModal()`, so the browser handles the backdrop, moving keyboard focus into the dialog, closing it with Esc, and giving focus back to the link.
- The × button, labelled "Close" for screen readers, closes it.
- The body scrolls, and the header with the close button stays in place. The body is focusable (`tabIndex={0}`, a region named "License notices"), so keyboard users can Tab to it after the close button and scroll it with the arrow and Page keys; it shows a gold outline when focused.
- `fetchThirdPartyNotices()` in `frontend/src/api.ts` downloads the file the first time the modal opens. While it loads, the modal says so. If it fails, the modal shows an error and tries again the next time it opens. After it loads, it isn't downloaded again.
- Each package shows its name, version and license, and its license text in a preformatted block. If a package has no license file, the modal says so.
- After the packages, an **Instrument samples** section (its own `<section>`, labelled by its heading) lists each sample library: its name, "By" its authors, its license, and the license text. It's left out if the file lists no sample libraries.
- It's styled with CSS in `frontend/src/App.css`, using the app's color variables. The × is one of the app's [icons](frontend-ui.md#icons).

## Tests

- `frontend/plugins/thirdPartyNotices.test.ts` tests the package lookup, the license-file search and the dependency walk, using a fake `node_modules` created in a temporary folder. It tests reading the sample credits and the checks on the samples folders, with a fake credits file and samples folder, and checks that the committed samples credit both libraries with their license text. It also runs a real `vite build` and checks that `react`, `react-dom` and `tone` are listed with their license text, that build and test tools are not, and that both sample libraries are listed.
- `frontend/src/components/ThirdPartyNotices.test.tsx` tests opening, the package list, the Instrument samples section after it (and its absence when there are no libraries), closing with × and with Esc, focus, the loading and error messages, and that the file is downloaded only once.
- jsdom doesn't support `<dialog>`, so `frontend/src/setupTests.ts` adds a stand-in that behaves the way browsers do.

## Sample libraries

The recorded bass and drums come from CC0 sample libraries, credited in `THIRD_PARTY_LICENSES.md` at the repository root. The plugin builds the `samples` list from that file and the samples folder, in both `npm run build` and `npm run dev`, so nothing is written by hand:

- **The credits:** `parseSampleCredits()` reads each `## <library>` section of `THIRD_PARTY_LICENSES.md` that has a License line pointing to a samples folder, such as ``- **License:** CC0 1.0 Universal (`frontend/public/samples/bass/LICENSE`)``. The heading is the library's name, the `**Authors:**` (or `**Author:**`) line gives `authors`, the License line gives `license` and `folder`. Other sections are skipped.
- **The license text:** `sampleNotices()` reads the `LICENSE` file in `frontend/public/samples/<folder>/`.
- **Checks:** every folder in `frontend/public/samples/` must be credited and have a `LICENSE` file, and every credit must name a folder that exists. Otherwise the build fails with a message naming the folder, so new samples can't be added without credit.

The libraries are listed in the order of `THIRD_PARTY_LICENSES.md`, and the modal shows them in their own section after the packages.
