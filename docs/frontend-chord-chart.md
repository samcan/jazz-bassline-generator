# Chord chart layout (`frontend/src/notation/chartLayout.ts`)

Layout logic for the lead-sheet chord chart: rhythm slashes with chord symbols, in treble clef with the key signature, four bars per line. The chords come from [`GET /api/chart`](backend-api.md#get-apichart), already spelled for the key.

## Layout (`notation/chartLayout.ts`)

Pure functions with no VexFlow import, so the layout can be unit tested.

| Export | What it does |
|---|---|
| `BARS_PER_LINE`, `BEATS_PER_BAR` | 4 and 4 |
| `chordsOnBeats(bar)` | Places each chord of a bar on the beat where it starts, with `null` on the other beats: one chord goes on beat 1, two on beats 1 and 3 |
| `layoutChart(chart)` | Splits the bars into lines of 4. Each `BarLayout` gives the bar's `line` and `column`; whether it starts with a clef and key signature (the first bar of every line) or a 4/4 time signature (the first bar only); its rehearsal letter, if a labeled section starts there; its end barline (`double` before a new section, `end` after the last bar, otherwise `single`); and its chords on beats |
| `splitChordSymbol(symbol)` | Splits a symbol for drawing: `Bbmaj7` → `{ root: 'B', accidental: 'b', quality: 'maj7' }` |
| `slashId(bar, beat)`, `lineOfBar(bar)` | An id for each beat, and the line a bar is on |
