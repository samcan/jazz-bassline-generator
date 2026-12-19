import IconButton from './IconButton'

/** preset: a built-in tune. new: never saved. edited: saved, but changed since. */
export type TuneStatus = 'preset' | 'new' | 'edited' | 'saved'

export interface TuneToolsProps {
  status: TuneStatus
  /** False until the chart has loaded. */
  canSave: boolean
  onSave: () => void
  onSaveAs: () => void
  onRename: () => void
  onDelete: () => void
}

const STATUS_TEXT: Record<TuneStatus, string> = {
  preset: 'Built-in tune',
  new: 'Not saved yet',
  edited: 'Unsaved changes',
  saved: 'Saved',
}

/** Saves, renames and deletes the user's own tunes. A built-in tune can only be saved as a new one. */
export default function TuneTools({ status, canSave, onSave, onSaveAs, onRename, onDelete }: TuneToolsProps) {
  const isSaved = status === 'saved'
  const inList = isSaved || status === 'edited'
  return (
    <div className="tune-tools" role="group" aria-label="Tune tools">
      <span className="tune-status" role="status" aria-label="Tune status">
        {STATUS_TEXT[status]}
      </span>
      {status !== 'preset' && (
        // aria-disabled rather than disabled, which would drop the keyboard focus after saving.
        <IconButton
          icon="save"
          label="Save"
          className="chart-button"
          aria-disabled={isSaved}
          onClick={() => !isSaved && onSave()}
        />
      )}
      {status !== 'new' && (
        <IconButton icon="save-as" label="Save as" className="chart-button" disabled={!canSave} onClick={onSaveAs} />
      )}
      {inList && (
        <>
          <IconButton icon="rename" label="Rename" className="chart-button" onClick={onRename} />
          <IconButton icon="delete" label="Delete tune" className="chart-button" onClick={onDelete} />
        </>
      )}
    </div>
  )
}
