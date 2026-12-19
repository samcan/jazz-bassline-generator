// Google's Material Symbols (Apache License 2.0), bundled from npm as they are. Only the icons imported here
// end up in the app. The plugin that builds the third-party notices credits the package.
import addColumnLeft from '@material-symbols/svg-400/outlined/add_column_left.svg?raw'
import addColumnRight from '@material-symbols/svg-400/outlined/add_column_right.svg?raw'
import cancel from '@material-symbols/svg-400/outlined/cancel.svg?raw'
import check from '@material-symbols/svg-400/outlined/check.svg?raw'
import close from '@material-symbols/svg-400/outlined/close.svg?raw'
import deleteIcon from '@material-symbols/svg-400/outlined/delete.svg?raw'
import driveFileRename from '@material-symbols/svg-400/outlined/drive_file_rename.svg?raw'
import edit from '@material-symbols/svg-400/outlined/edit.svg?raw'
import musicNoteAdd from '@material-symbols/svg-400/outlined/music_note_add.svg?raw'
import playArrow from '@material-symbols/svg-400/outlined/play_arrow.svg?raw'
import progressActivity from '@material-symbols/svg-400/outlined/progress_activity.svg?raw'
import refresh from '@material-symbols/svg-400/outlined/refresh.svg?raw'
import save from '@material-symbols/svg-400/outlined/save.svg?raw'
import saveAs from '@material-symbols/svg-400/outlined/save_as.svg?raw'
import stop from '@material-symbols/svg-400/outlined/stop.svg?raw'
import undo from '@material-symbols/svg-400/outlined/undo.svg?raw'
import volumeOff from '@material-symbols/svg-400/outlined/volume_off.svg?raw'
import volumeUp from '@material-symbols/svg-400/outlined/volume_up.svg?raw'

export const ICONS = {
  'add-after': addColumnRight,
  'add-before': addColumnLeft,
  close,
  delete: deleteIcon,
  'delete-bar': cancel,
  done: check,
  edit,
  loading: progressActivity,
  muted: volumeOff,
  'new-tune': musicNoteAdd,
  play: playArrow,
  rename: driveFileRename,
  retry: refresh,
  save,
  'save-as': saveAs,
  stop,
  undo,
  unmuted: volumeUp,
}

export type IconName = keyof typeof ICONS
