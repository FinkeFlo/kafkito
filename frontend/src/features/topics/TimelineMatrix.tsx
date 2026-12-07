import { Timestamp } from "@/components/ui/Timestamp";
import { useFormatters } from "@/lib/use-formatters";
import { SeriesSwatch } from "./TimelineCharts";
import { buildMatrix, type TimelineSeries } from "./timeline-compare";

/** Slots as rows, topics as columns, with a total row. */
export function TimelineMatrix({
  series,
  highlighted,
  onSelect,
}: {
  series: TimelineSeries[];
  highlighted: number | null;
  onSelect: (i: number | null) => void;
}) {
  const fmt = useFormatters();
  const { rows, totals } = buildMatrix(series);
  const cell = (n: number | null) => (n === null ? "—" : fmt.number(n));
  return (
    <div className="rounded-xl border border-border bg-panel p-4">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Time grid</h2>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-focusable so the grid can be scrolled without a pointer (axe: scrollable-region-focusable). */}
      <section aria-label="Time grid values" tabIndex={0} className="max-h-96 overflow-auto">
        <table className="w-full font-mono text-xs tabular-nums" data-testid="timeline-matrix">
          <thead className="sticky top-0 bg-panel text-[10px] uppercase tracking-wider text-muted">
            <tr>
              <th scope="col" className="px-2 py-1.5 text-left">
                from
              </th>
              {series.map((s, i) => (
                <th key={s.topic} scope="col" className="px-2 py-1.5 text-right normal-case">
                  <span className="inline-flex items-center justify-end gap-1.5">
                    <SeriesSwatch index={i} />
                    <span className="max-w-40 truncate" title={s.topic}>
                      {s.topic}
                    </span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr
                key={r.from_ts_ms}
                onClick={() => onSelect(highlighted === i ? null : i)}
                className={
                  "cursor-pointer " +
                  (highlighted === i ? "bg-subtle font-semibold" : "hover:bg-subtle")
                }
              >
                <td className="whitespace-nowrap px-2 py-1">
                  <Timestamp value={r.from_ts_ms} />
                </td>
                {r.counts.map((n, c) => (
                  <td key={series[c].topic} className="px-2 py-1 text-right">
                    {cell(n)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-border font-semibold">
            <tr>
              <th scope="row" className="px-2 py-1.5 text-left">
                total
              </th>
              {totals.map((n, c) => (
                <td key={series[c].topic} className="px-2 py-1.5 text-right">
                  {cell(n)}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </section>
    </div>
  );
}
