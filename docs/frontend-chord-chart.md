# Chord chart (`frontend/src/notation/`, `components/ChordChart.tsx`)

The lead-sheet chord chart below the controls: rhythm slashes with chord symbols, in treble clef with the key signature, four bars per line (two on narrow screens), drawn with [VexFlow](https://www.vexflow.com/). The chords come from [`GET /api/chart`](backend-api.md#get-apichart), already spelled for the key.

## Layout (`notation/chartLayout.ts`)

Pure functions with no VexFlow import, so the layout can be unit tested.

| Export | What it does |
|---|---|
| `BARS_PER_LINE`, `BEATS_PER_BAR` | 4 and 4 |
| `NARROW_BARS_PER_LINE`, `FOUR_BAR_MIN_WIDTH` | 2 bars per line on a chart narrower than 480 px |
| `barsPerLineFor(width)` | 4 bars per line for a chart at least `FOUR_BAR_MIN_WIDTH` wide, otherwise 2 |
| `chordsOnBeats(bar)` | Places each chord of a bar on the beat where it starts, with `null` on the other beats: one chord goes on beat 1, two on beats 1 and 3 |
| `layoutChart(chart, barsPerLine = 4)` | Splits the bars into lines of `barsPerLine`. A section always starts a new line, so the line before it can be shorter, and so can the last one. Each `BarLayout` gives the bar's `line` and `column`; whether it starts with a clef and key signature (the first bar of every line) or a 4/4 time signature (the first bar only); its rehearsal letter, if a labeled section starts there; its end barline (`double` before a new section, `end` after the last bar, otherwise `single`); and its chords on beats |
| `splitChordSymbol(symbol)` | Splits a symbol for drawing: `Bbmaj7` → `{ root: 'B', accidental: 'b', quality: 'maj7' }` |
| `slashId(bar, beat)` | An id for each beat |
| `shareWidths(total, mins)` | Shares a line's width among its bars: equal shares when every bar fits in one, otherwise each bar that needs more gets its minimum and the others share the rest |
| `beatCells(centers, left, right)` | The highlight cell of each beat (see [Beat highlight](#beat-highlight)) |

## Drawing (`notation/renderChart.ts`)

`renderChart(container, chart, width)` empties the container and draws the whole chart into one SVG:

- It lays out 4 bars per line, or 2 if the container is narrower than 480 px (`barsPerLineFor`).
- `barSpace(bar, key)` works out how wide each bar must be: the room before its first slash (clef, key and time signature), the width VexFlow's formatter needs for the slashes and chord symbols (`Formatter.preCalculateMinTotalWidth`), and the 22 px it keeps clear at the end of a bar (`Stave.defaultPadding`). A bar with two chord symbols needs more room than a bar with one, and a key signature with many sharps or flats takes room from its line. So slashes never run past the barline.
- The bars of a line share its width with `shareWidths`: equally when they all fit, and otherwise each bar gets at least its minimum. The first bar of a line is wider by the room its clef and key signature take. The bars of a short line keep their usual width instead of stretching across the chart.
- **Fitting a narrow screen:** if the widest line needs more than the container's width, the whole chart is drawn smaller (`ctx.scale`, which sets the SVG's `viewBox`), down to `MIN_SCALE` (80%). If it still doesn't fit at 80%, the SVG is wider than the container, which scrolls sideways. At 360 px wide (a small phone), the blues in F fits at about 85%; Rhythm Changes and keys with many flats scroll a little.
- The SVG is `TOP_MARGIN` plus `LINE_HEIGHT` (120 px) per line tall, times the scale. VexFlow also sets the container's width to the SVG's; `renderChart` clears it, so the container keeps the width CSS gives it and scrolls a wider chart instead of pushing past the page.
- Each bar is a VexFlow `Stave`.
- Each beat is a stemless rhythm slash (a slash-type `StaveNote`), with the chord symbol attached to the beat it starts on.
- `makeChordSymbol(symbol)` builds the chord symbol: the root as text, the accidental as a full-size ♭ or ♯ glyph, and the quality as a superscript. The `m`, `min` or `-` of a minor chord stays at full size on the baseline, and only the rest is raised: E♭m⁶, Cm⁷. The flat or sharp of an altered note, as in `m7b5` or `7b9`, is a small raised glyph. So are the ° of a diminished chord (`dim7` or `o7`) and the ø of a half-diminished one (`ø`), as is usual in notation.
- Rehearsal letters and the double and end barlines come from the layout.
- Behind each slash it draws the beat's highlight cell (see [Beat highlight](#beat-highlight)).

It returns the SVG's height, the line each bar is on, the bars per line and the scale it used, and the highlight cell of each beat, keyed by `slashKey(bar, beat)` (`"bar:beat"`).

**Speed.** The whole chart is drawn again after each edit. For the longest tune, 64 bars with two chords each, that took about 46 ms in Chromium on a desktop computer, and 200–300 ms with the processor slowed down 4 to 6 times to imitate a phone. Most of that is VexFlow drawing. Redrawing only the changed lines would be faster, but wasn't worth the complexity.

## Component (`components/ChordChart.tsx`)

`<ChordChart chart={chart} position={position} />` shows "Loading chart…" until it has a chart, then renders it into a `div` inside a panel (`<section aria-label="Chord chart">`).

- It renders again when it gets a new chart (a different tune or key), but not for the same chart object.
- It follows the container's width with a `ResizeObserver`, so the chart re-flows when the window is resized, switching between 4 and 2 bars per line.
- VexFlow's music font loads asynchronously, so it renders once more when `document.fonts.ready` resolves, in case the first render used a fallback font.
- `position` is the beat being played, or `null`. See below.

While the chart is being edited (`editing`), the component lays the [editing spots](frontend-chart-editing.md#on-the-chart) over it. Both are inside `.chart-scroll`, so they scroll sideways together. `toolbar` is shown above the chart.

## Beat highlight

While the music plays, the [audio engine](frontend-audio-engine.md#chart-position) reports each beat as it's heard, and `App` passes it to the chart as `position`.

- **Cells:** for every beat, `renderChart` first draws a rectangle from the staff's top line to its bottom line, so the slash sits on top of it. `beatCells(centers, left, right)` works out where the cells go: each is centered on its slash, neighbors meet halfway between their slashes, and the outer edges mirror that spacing but stay inside the bar. Neighboring cells are `CELL_GAP` (2 px) apart. Each cell is an SVG group with the class `beat-highlight` and `data-bar` and `data-beat` attributes, drawn unfilled.
- **Highlight:** the component adds the class `current` to the cell for `position`, and CSS fills it light gold. It moves on with every beat, and disappears when the position becomes `null` (stopped). Positions outside the chart are ignored.
- **Scrolling:** when the highlight reaches a new line, the component scrolls that cell to the middle of the screen (`scrollIntoView`, smooth). The page follows the music, back to the top when a loop starts the next chorus, without jumping on every beat.
- **Re-rendering:** after the chart is drawn again (a new width or chart), the highlight goes back on the current beat. If the chart reflowed to a different number of bars per line, it scrolls to the current line again.
