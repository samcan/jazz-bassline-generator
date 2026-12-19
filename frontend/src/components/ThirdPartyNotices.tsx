import { useRef, useState } from 'react'
import { fetchThirdPartyNotices } from '../api'
import type { NoticesFile } from '../thirdPartyNotices'
import IconButton from './IconButton'

type Load =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; notices: NoticesFile }

export interface ThirdPartyNoticesProps {
  load?: () => Promise<NoticesFile>
}

/**
 * A small "Third-party notices" link that opens a modal listing the
 * open-source packages bundled into the app (the icons and fonts too), and the sample libraries the
 * instrument sounds come from, with their license texts.
 * The notices are downloaded the first time the modal opens.
 */
export default function ThirdPartyNotices({ load = fetchThirdPartyNotices }: ThirdPartyNoticesProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [state, setState] = useState<Load>({ status: 'idle' })

  const open = () => {
    dialog.current?.showModal()
    if (state.status === 'idle' || state.status === 'error') {
      setState({ status: 'loading' })
      load()
        .then((notices) => setState({ status: 'ready', notices }))
        .catch((e) => setState({ status: 'error', message: e instanceof Error ? e.message : String(e) }))
    }
  }

  return (
    <>
      <button type="button" className="notices-link" onClick={open}>
        Third-party notices
      </button>
      <dialog ref={dialog} className="notices" aria-labelledby="notices-title">
        <div className="notices-head">
          <h2 id="notices-title">Third-party notices</h2>
          <IconButton icon="close" label="Close" className="notices-close" onClick={() => dialog.current?.close()} />
        </div>
        {/* Focusable, so keyboard users can scroll it with the arrow and Page keys. */}
        <div className="notices-body" tabIndex={0} role="region" aria-label="License notices">
          <p>This app includes the following open-source software.</p>
          {state.status === 'loading' && <p role="status">Loading notices…</p>}
          {state.status === 'error' && (
            <p className="error" role="alert">
              Couldn't load the notices. ({state.message})
            </p>
          )}
          {state.status === 'ready' &&
            state.notices.packages.map((pkg) => (
              <section key={`${pkg.name}@${pkg.version}`} className="notice">
                <h3>
                  {pkg.name} <span className="notice-version">{pkg.version}</span>
                </h3>
                <p className="notice-license">License: {pkg.license}</p>
                {pkg.licenseText ? (
                  <pre>{pkg.licenseText}</pre>
                ) : (
                  <p className="notice-missing">This package doesn't include a license file.</p>
                )}
              </section>
            ))}
          {state.status === 'ready' && state.notices.samples.length > 0 && (
            <section className="notices-group" aria-labelledby="notices-samples-title">
              <h3 id="notices-samples-title">Instrument samples</h3>
              <p>The bass and drum sounds are recordings from these sample libraries.</p>
              {state.notices.samples.map((lib) => (
                <section key={lib.folder} className="notice">
                  <h4>{lib.library}</h4>
                  <p className="notice-authors">By {lib.authors}</p>
                  <p className="notice-license">License: {lib.license}</p>
                  <pre>{lib.licenseText}</pre>
                </section>
              ))}
            </section>
          )}
        </div>
      </dialog>
    </>
  )
}
