import type { ReactNode } from 'react'
import IconButton from './IconButton'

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
            <IconButton
              icon="undo"
              label="Undo"
              className="chart-button"
              aria-disabled={!canUndo}
              onClick={() => canUndo && onUndo()}
            />
          ) : (
            <IconButton
              icon="new-tune"
              label="New tune"
              className="chart-button"
              disabled={!canCreate}
              onClick={onNew}
            />
          )}
          <IconButton
            icon={editing ? 'done' : 'edit'}
            label={editing ? 'Done' : 'Edit chart'}
            className="chart-button"
            disabled={!canEdit}
            onClick={editing ? onDone : onEdit}
          />
        </div>
      </div>
    </>
  )
}
