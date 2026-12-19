# Saved tunes (`frontend/src/tune/storage.ts`)

The user's own tunes are kept in the browser's `localStorage`. They exist only in that browser on that device, and clearing its data deletes them. Nothing about them is stored on the server.

A `SavedTune` has an `id`, a `name` and its settings: the `form` (bars and section letters), `key`, `tempo`, `choruses` and `loop`. The mixer isn't saved, because volumes depend more on the speakers than on the tune.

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
