# Meter

Parts for showing amounts and counts, in `src/meter/`. They do no formatting: the caller passes formatted labels
and, for `StackedBars` and `ChartLegend`, the Tailwind class of each series.

- `StackedBars`: one button per bar, each bar a stack of segments scaled to the tallest bar. A bar whose total is
  zero is disabled, so an empty day or hour cannot be picked. `selectedKey` marks one bar and `onSelect` returns its
  key. `barLabels` sits under every bar; when there are too many bars for that, pass `axis` (three labels: start, middle, end)
  instead. `label` names the group for assistive tech, and each bar's `label` is its accessible
  name, so it should carry the amount.
- `ShareBar`: a single bar for a part of a whole, with `role="meter"`. The fill is always `point-blue` and is
  clamped to 0–100% of `max`; a `max` of 0 draws an empty track.
- `ChartLegend`: the swatch and name for each series. Pass it once per chart, not once per bar.
- `StatTile`: a label, a value and an optional note in a tile. Long values truncate instead of wrapping.
