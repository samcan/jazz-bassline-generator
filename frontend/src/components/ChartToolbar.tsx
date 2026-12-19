import type { ReactNode } from 'react'

export interface ChartToolbarProps {
  editing: boolean
  /** False while the chart or the chord types are loading, or a play request is. */
  canEdit: boolean
  canCreate: boolean
  canUndo: boolean
  onNew: () => void
  onEdit: () => void
  onDone: () => void
  onUndo: () => void
  /** The buttons that save the tune. */
  tuneTools?: ReactNode
  /** The tools for the selected bar, shown while editing. */
  children?: ReactNode
}

/** The buttons above the chart. While editing, they stay in view as the page scrolls. */
export default function ChartToolbar({
  editing,
  canEdit,
  canCreate,
  canUndo,
  onNew,
  onEdit,
  onDone,
  onUndo,
  tuneTools,
  children,
}: ChartToolbarProps) {
  return (
    <>
      {editing && tuneTools}
      {editing && (
        <p className="chart-hint">Choose a beat and type a chord. Leave it empty to carry on the last one.</p>
      )}
      <div className={editing ? 'chart-toolbar editing' : 'chart-toolbar'}>
        {editing ? children : tuneTools}
        <div className="chart-buttons">
          {editing ? (
            // aria-disabled rather than disabled, which would drop the keyboard focus after the last undo.
            <button type="button" className="chart-button" aria-disabled={!canUndo} onClick={() => canUndo && onUndo()}>
              Undo
            </button>
          ) : (
            <button type="button" className="chart-button" disabled={!canCreate} onClick={onNew}>
              New tune
            </button>
          )}
          <button type="button" className="chart-button" disabled={!canEdit} onClick={editing ? onDone : onEdit}>
            {editing ? 'Done' : 'Edit chart'}
          </button>
        </div>
      </div>
    </>
  )
}
