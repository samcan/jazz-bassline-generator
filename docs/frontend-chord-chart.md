# Chord chart (`frontend/src/notation/`, `components/ChordChart.tsx`)

The lead-sheet chord chart below the controls: rhythm slashes with chord symbols, in treble clef with the key signature, four bars per line, drawn with [VexFlow](https://www.vexflow.com/). The chords come from [`GET /api/chart`](backend-api.md#get-apichart), already spelled for the key.

## Layout (`notation/chartLayout.ts`)

Pure functions with no VexFlow import, so the layout can be unit tested.

| Export | What it does |
|---|---|
| `BARS_PER_LINE`, `BEATS_PER_BAR` | 4 and 4 |
| `chordsOnBeats(bar)` | Places each chord of a bar on the beat where it starts, with `null` on the other beats: one chord goes on beat 1, two on beats 1 and 3 |
| `layoutChart(chart)` | Splits the bars into lines of 4. Each `BarLayout` gives the bar's `line` and `column`; whether it starts with a clef and key signature (the first bar of every line) or a 4/4 time signature (the first bar only); its rehearsal letter, if a labeled section starts there; its end barline (`double` before a new section, `end` after the last bar, otherwise `single`); and its chords on beats |
| `splitChordSymbol(symbol)` | Splits a symbol for drawing: `Bbmaj7` → `{ root: 'B', accidental: 'b', quality: 'maj7' }` |
| `slashId(bar, beat)`, `lineOfBar(bar)` | An id for each beat, and the line a bar is on |
| `beatCells(centers, left, right)` | The highlight cell of each beat (see [Beat highlight](#beat-highlight)) |

## Drawing (`notation/renderChart.ts`)

`renderChart(container, chart, width)` empties the container and draws the whole chart into one SVG:

- The SVG is the container's width, but at least `MIN_WIDTH` (480 px), and `TOP_MARGIN` plus `LINE_HEIGHT` (120 px) per line tall. VexFlow also sets the container's width to the SVG's; `renderChart` clears it, so the container keeps the width CSS gives it and scrolls a wider chart instead of pushing past the page.
- Each bar is a VexFlow `Stave`. The bars of a line share the width, and the first bar of a line is widened by the room its clef and key signature need.
- Each beat is a stemless rhythm slash (a slash-type `StaveNote`), with the chord symbol attached to the beat it starts on.
- `makeChordSymbol(symbol)` builds the chord symbol: the root as text, the accidental as a ♭ or ♯ glyph, and the quality as a superscript, with the ° glyph for diminished chords.
- Rehearsal letters and the double and end barlines come from the layout.
- Behind each slash it draws the beat's highlight cell (see [Beat highlight](#beat-highlight)).

It returns the SVG's height and the highlight cell of each beat, keyed by `slashKey(bar, beat)` (`"bar:beat"`).

## Component (`components/ChordChart.tsx`)

`<ChordChart chart={chart} position={position} />` shows "Loading chart…" until it has a chart, then renders it into a `div` inside a panel (`<section aria-label="Chord chart">`).

- It renders again when it gets a new chart (a different tune or key), but not for the same chart object.
- It follows the container's width with a `ResizeObserver`, so the chart re-flows when the window is resized.
- VexFlow's music font loads asynchronously, so it renders once more when `document.fonts.ready` resolves, in case the first render used a fallback font.
- `position` is the beat being played, or `null`. See below.

## Beat highlight

While the music plays, the [audio engine](frontend-audio-engine.md#chart-position) reports each beat as it's heard, and `App` passes it to the chart as `position`.

- **Cells:** for every beat, `renderChart` first draws a rectangle from the staff's top line to its bottom line, so the slash sits on top of it. `beatCells(centers, left, right)` works out where the cells go: each is centered on its slash, neighbors meet halfway between their slashes, and the outer edges mirror that spacing but stay inside the bar. Neighboring cells are `CELL_GAP` (2 px) apart. Each cell is an SVG group with the class `beat-highlight` and `data-bar` and `data-beat` attributes, drawn unfilled.
- **Highlight:** the component adds the class `current` to the cell for `position`, and CSS fills it light gold. It moves on with every beat, and disappears when the position becomes `null` (stopped). Positions outside the chart are ignored.
- **Scrolling:** when the highlight reaches a new line, the component scrolls that cell to the middle of the screen (`scrollIntoView`, smooth). The page follows the music, back to the top when a loop starts the next chorus, without jumping on every beat.
- **Re-rendering:** after the chart is drawn again (a new width or chart), the highlight goes back on the current beat.
