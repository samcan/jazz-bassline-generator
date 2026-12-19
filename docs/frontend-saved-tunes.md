# Saved tunes (`frontend/src/tune/storage.ts`, `components/TuneTools.tsx`, `NameDialog.tsx`)

The user's own tunes are kept in the browser's `localStorage`. They exist only in that browser on that device, and clearing its data deletes them. Nothing about them is stored on the server.

A `SavedTune` has an `id`, a `name` and its settings: the `form` (bars and section letters), `key`, `tempo`, `choruses` and `loop`. The mixer isn't saved, because volumes depend more on the speakers than on the tune.

## Using them

Saved tunes are in the "My tunes" group of the Tune menu, below the presets. Choosing one loads its chords, key, tempo and choruses or loop setting. The buttons above the chart depend on the open tune, with its status beside them:

| Status | Buttons |
|---|---|
| Built-in tune | Save as |
| Not saved yet: a new tune, or an edited preset | Save |
| Saved, or Unsaved changes | Save, Save as, Rename, Delete tune |

- **Save** updates the tune. For one that was never saved, it asks for a name.
- **Save as** makes a new tune. It also works on a preset that wasn't edited, to keep its key and tempo.
- **Rename** changes only the name; edits that aren't saved yet stay unsaved.
- **Delete tune** asks first, then goes back to the first preset.
- Names must be different from each other (ignoring case) and have at most 40 characters.
- **Unsaved changes:** choosing another tune or starting a new one asks before discarding changes to the chords, bars, sections or key, and the browser asks before the page is closed. A different tempo or number of choruses shows as "Unsaved changes" but isn't asked about, since it changes all the time while practicing.

`TuneTools` draws the buttons, `NameDialog` is the modal that asks for a name and shows what's wrong with it, and `App` connects them to the storage. Tunes saved or deleted in another tab appear in the menu right away.

## Storage

All tunes are in one entry, `jazz-bassline-generator.tunes`, as JSON: `{ "version": 1, "tunes": [...] }`.

| Export | What it does |
|---|---|
| `readTunes()` | All saved tunes by name, and whether some of the data was `damaged`. It never fails: if the storage is blocked, there are no tunes |
| `putTune(tune)` | Saves a tune, replacing the one with the same id, and returns all of them |
| `removeTune(id)` | Deletes a tune and returns the others |
| `nameProblem(name, tunes, id)` | Why a name can't be used (empty, or another tune has it), or `null` |
| `sameMusic(a, b)`, `sameSettings(a, b)` | Whether two versions have the same chords, sections and key, or the same everything |

- **Several tabs:** saving and deleting start from what is stored at that moment, so tunes saved in another tab are kept.
- **Failures:** if the storage is full or blocked, `putTune` and `removeTune` throw a `StorageError` whose message is written for the user. What was saved before stays as it was.
- **Damaged data:** every tune is checked when it's read, and one that isn't valid is left out. Before the entry is next written, the old text is copied to `jazz-bassline-generator.tunes.damaged`, so saving doesn't destroy it.
