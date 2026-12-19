export interface ChartToolbarProps {
  editing: boolean
  /** False while the chart or the chord types are loading, or a play request is. */
  canEdit: boolean
  canUndo: boolean
  onEdit: () => void
  onDone: () => void
  onUndo: () => void
}

/** The buttons above the chart. */
export default function ChartToolbar({ editing, canEdit, canUndo, onEdit, onDone, onUndo }: ChartToolbarProps) {
  return (
    <div className="chart-toolbar">
      {editing && (
        <p className="chart-hint">Choose a beat and type a chord. Leave it empty to carry on the last one.</p>
      )}
      <div className="chart-buttons">
        {editing && (
          // aria-disabled rather than disabled, which would drop the keyboard focus after the last undo.
          <button type="button" className="chart-button" aria-disabled={!canUndo} onClick={() => canUndo && onUndo()}>
            Undo
          </button>
        )}
        <button type="button" className="chart-button" disabled={!canEdit} onClick={editing ? onDone : onEdit}>
          {editing ? 'Done' : 'Edit chart'}
        </button>
      </div>
    </div>
  )
}
