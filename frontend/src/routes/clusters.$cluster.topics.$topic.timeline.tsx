import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { GitCompare } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  SeriesSwatch,
  TimelineBarChart,
  TimelineOverlayChart,
  type OverlaySeries,
} from "@/features/topics/TimelineCharts";
import { TimelineCompareBar } from "@/features/topics/TimelineCompareBar";
import { TimelineMatrix } from "@/features/topics/TimelineMatrix";
import {
  chartCeiling,
  parseCompareTopics,
  serializeCompareTopics,
  slotsMax,
  slotsTotal,
  type CompareScale,
  type CompareView,
  type Preset,
  type TimelineSeries,
} from "@/features/topics/timeline-compare";
import { useFormatters } from "@/lib/use-formatters";
import { messageQueries } from "@/lib/queries/messages";
import { topicQueries } from "@/lib/queries/topics";

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

function presetToMs(preset: Preset): number {
  switch (preset) {
    case "24h":
      return HOUR_MS * 24;
    case "30d":
      return DAY_MS * 30;
    default:
      return DAY_MS * 7;
  }
}

/** 24h range slots by hour, everything else slots by day. */
function presetToSlotMs(preset: Preset): number {
  return preset === "24h" ? HOUR_MS : DAY_MS;
}

const PRESET_OPTIONS: ReadonlyArray<{ key: Preset; label: string }> = [
  { key: "24h", label: "Last 24 hours" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
];

interface TimelineSearch {
  preset: Preset;
  partition: number;
  /** Comma-separated topics to compare with; omitted when empty. */
  compare?: string;
  view?: CompareView;
  scale?: CompareScale;
  norm?: boolean;
}

export const Route = createFileRoute("/clusters/$cluster/topics/$topic/timeline")({
  validateSearch: (s: Record<string, unknown>): TimelineSearch => ({
    preset: s.preset === "24h" || s.preset === "7d" || s.preset === "30d" ? s.preset : "7d",
    partition: typeof s.partition === "number" ? s.partition : -1,
    compare: serializeCompareTopics(parseCompareTopics(s.compare)),
    view: s.view === "overlay" ? "overlay" : undefined,
    scale: s.scale === "each" ? "each" : undefined,
    norm: s.norm === true || s.norm === "true" ? true : undefined,
  }),
  component: TopicTimelinePage,
});

function TopicTimelinePage() {
  const { cluster, topic } = Route.useParams();
  const fmt = useFormatters();
  const search = Route.useSearch();
  const { preset } = search;
  const compared = useMemo(
    () => parseCompareTopics(search.compare, topic),
    [search.compare, topic],
  );
  const comparing = compared.length > 0;
  // Partition numbers differ per topic, so a comparison always spans all of them.
  const partition = comparing ? -1 : search.partition;
  const view: CompareView = search.view ?? "multiples";
  const scale: CompareScale = search.scale ?? "shared";
  const normalize = search.norm === true;
  const scaleLabel = normalize
    ? "scaled to each topic's peak"
    : scale === "shared"
      ? "shared scale"
      : "scaled per topic";

  const navigate = Route.useNavigate();
  const setSearch = (patch: Partial<TimelineSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }) });
  const [compareOpen, setCompareOpen] = useState(false);
  // Selection belongs to one view: it is dropped when the topic, range or
  // comparison changes, including through browser back/forward.
  const viewKey = `${topic}|${preset}|${search.compare ?? ""}|${search.partition}`;
  const [selection, setSelection] = useState<{ key: string; index: number | null }>({
    key: viewKey,
    index: null,
  });
  const selected = selection.key === viewKey ? selection.index : null;
  const setSelected = (index: number | null) => setSelection({ key: viewKey, index });

  const range = useMemo(() => {
    const to_ts_ms = Date.now();
    const slot_ms = presetToSlotMs(preset);
    return {
      from_ts_ms: to_ts_ms - presetToMs(preset),
      to_ts_ms,
      slot_ms,
    };
  }, [preset]);

  const topicQuery = useQuery({
    ...topicQueries.detail(cluster, topic),
    enabled: !!cluster,
    staleTime: 10_000,
  });
  const topicListQuery = useQuery({
    ...topicQueries.list(cluster),
    enabled: !!cluster,
    staleTime: 30_000,
  });

  const names = useMemo(() => [topic, ...compared], [topic, compared]);
  const queries = useQueries({
    queries: names.map((t) => ({
      ...messageQueries.timeline(cluster, t, partition, range),
      enabled: !!cluster,
      staleTime: 10_000,
    })),
  });

  const series: TimelineSeries[] = names.map((t, i) => ({
    topic: t,
    slots: queries[i]?.data?.slots,
  }));
  const primary = queries[0];
  const slots = primary?.data?.slots ?? [];
  const total = slotsTotal(slots);
  const anyLoading = queries.some((q) => q.isLoading);

  const candidates = (topicListQuery.data ?? [])
    .map((t) => t.name)
    .filter((n) => !names.includes(n))
    .sort((a, b) => a.localeCompare(b));

  const matrix = <TimelineMatrix series={series} highlighted={selected} onSelect={setSelected} />;

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl border border-border bg-panel p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <span id="timeline-range">Range</span>
            <fieldset
              aria-labelledby="timeline-range"
              className="inline-flex min-w-0 overflow-hidden rounded-md border border-border"
            >
              {PRESET_OPTIONS.map((p, i) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    setSearch({ preset: p.key });
                    setSelected(null);
                  }}
                  aria-pressed={preset === p.key}
                  title={`Time slots: ${p.key === "24h" ? "hourly" : "daily"}`}
                  className={`px-2 py-1 text-xs ${i > 0 ? "border-l border-border" : ""} ${
                    preset === p.key ? "bg-accent-subtle text-accent" : "text-text hover:bg-hover"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </fieldset>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <label htmlFor="timeline-partition">Partition</label>
            <select
              id="timeline-partition"
              value={partition}
              disabled={comparing}
              aria-describedby={comparing ? "timeline-partition-hint" : undefined}
              onChange={(e) => {
                setSearch({ partition: Number(e.target.value) });
                setSelected(null);
              }}
              className="rounded-md border border-border bg-panel px-2 py-1 text-xs text-text"
            >
              <option value={-1}>all</option>
              {topicQuery.data?.partitions.map((p) => (
                <option key={p.partition} value={p.partition}>
                  {p.partition}
                </option>
              ))}
            </select>
            {comparing && (
              <span id="timeline-partition-hint">
                Comparison covers all partitions of each topic.
              </span>
            )}
          </div>
          <div className="ml-auto flex items-center gap-3 text-sm text-muted">
            {primary?.isLoading && "Loading…"}
            {!primary?.isLoading && !primary?.isError && (
              <span>
                approx total: <span className="font-semibold text-text">{fmt.number(total)}</span>
              </span>
            )}
            {!comparing && (
              <Button
                size="sm"
                variant="secondary"
                aria-expanded={compareOpen}
                aria-controls="timeline-compare"
                leadingIcon={<GitCompare className="h-4 w-4" />}
                onClick={() => setCompareOpen((o) => !o)}
              >
                Compare
              </Button>
            )}
          </div>
        </div>
        {(comparing || compareOpen) && (
          <div id="timeline-compare">
            <TimelineCompareBar
              current={topic}
              compared={compared}
              candidates={candidates}
              onAdd={(t) => {
                setSearch({ compare: serializeCompareTopics([...compared, t]) });
                setSelected(null);
              }}
              onRemove={(t) => {
                setSearch({ compare: serializeCompareTopics(compared.filter((c) => c !== t)) });
                setSelected(null);
              }}
              view={view}
              onView={(v) => setSearch({ view: v === "multiples" ? undefined : v })}
              scale={scale}
              onScale={(s) => setSearch({ scale: s === "shared" ? undefined : s })}
              normalize={normalize}
              onNormalize={(n) => setSearch({ norm: n ? true : undefined })}
            />
          </div>
        )}
      </div>

      {!comparing ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
          <div className="rounded-xl border border-border bg-panel p-4">
            {primary?.isLoading && <Skeleton height="h-40" />}
            {primary?.isError && (
              <SeriesError
                topic={topic}
                error={primary.error as Error}
                onRetry={() => void primary.refetch()}
              />
            )}
            {!primary?.isLoading && slots.length === 0 && !primary?.isError && (
              <div className="py-8 text-center text-sm text-muted">
                No data in the selected range.
              </div>
            )}
            {slots.length > 0 && (
              <TimelineBarChart
                slots={slots}
                ceiling={slotsMax(slots)}
                selected={selected}
                onSelect={setSelected}
                preset={preset}
              />
            )}
          </div>
          {slots.length > 0 && matrix}
        </div>
      ) : (
        <>
          {view === "multiples" ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {names.map((t, i) => {
                const q = queries[i];
                const s = series[i];
                return (
                  <div key={t} className="space-y-2 rounded-xl border border-border bg-panel p-4">
                    <div className="flex items-center gap-2 text-xs">
                      <SeriesSwatch index={i} />
                      <h2 className="truncate font-mono font-medium text-text" title={t}>
                        {t}
                      </h2>
                      <span className="ml-auto font-mono tabular-nums text-muted">
                        {s.slots ? `≈ ${fmt.number(slotsTotal(s.slots))}` : "—"}
                      </span>
                    </div>
                    {q?.isLoading && <Skeleton height="h-40" />}
                    {q?.isError && (
                      <SeriesError
                        topic={t}
                        error={q.error as Error}
                        onRetry={() => void q.refetch()}
                      />
                    )}
                    {s.slots && s.slots.length === 0 && (
                      <div className="py-8 text-center text-sm text-muted">
                        No data in the selected range.
                      </div>
                    )}
                    {s.slots && s.slots.length > 0 && (
                      <TimelineBarChart
                        slots={s.slots}
                        ceiling={chartCeiling(series, s.slots, scale, normalize)}
                        selected={selected}
                        onSelect={setSelected}
                        preset={preset}
                        chartH={90}
                        ariaLabel={`Message count per time slot for ${t}, ${scaleLabel}`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <OverlayPanel
              names={names}
              queries={queries}
              series={series}
              scale={scale}
              normalize={normalize}
              scaleLabel={scaleLabel}
              anyLoading={anyLoading}
              selected={selected}
              onSelect={setSelected}
              preset={preset}
            />
          )}
          {matrix}
        </>
      )}
    </div>
  );
}

function SeriesError({
  topic,
  error,
  onRetry,
}: {
  topic: string;
  error: Error;
  onRetry: () => void;
}) {
  const forbidden = error.message.startsWith("HTTP 403");
  return (
    <Notice
      intent={forbidden ? "warning" : "danger"}
      title={forbidden ? `No access to ${topic}` : `Failed to load ${topic}`}
      actions={
        forbidden ? undefined : (
          <Button size="sm" variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        )
      }
    >
      {forbidden ? "Your role does not allow reading this topic's messages." : error.message}
    </Notice>
  );
}

function OverlayPanel({
  names,
  queries,
  series,
  scale,
  normalize,
  scaleLabel,
  anyLoading,
  selected,
  onSelect,
  preset,
}: {
  names: string[];
  queries: ReadonlyArray<Pick<UseQueryResult<unknown, Error>, "isError">>;
  series: TimelineSeries[];
  scale: CompareScale;
  normalize: boolean;
  scaleLabel: string;
  anyLoading: boolean;
  selected: number | null;
  onSelect: (i: number | null) => void;
  preset: Preset;
}) {
  const fmt = useFormatters();
  const loaded: OverlaySeries[] = series.flatMap((s, index) =>
    s.slots && s.slots.length > 0
      ? [
          {
            topic: s.topic,
            index,
            slots: s.slots,
            ceiling: chartCeiling(series, s.slots, scale, normalize),
          },
        ]
      : [],
  );
  return (
    <div className="space-y-3 rounded-xl border border-border bg-panel p-4">
      {anyLoading && loaded.length === 0 && <Skeleton height="h-52" />}
      {loaded.length > 0 && (
        <TimelineOverlayChart
          series={loaded}
          selected={selected}
          onSelect={onSelect}
          preset={preset}
          ariaLabel={`Message count per time slot, ${loaded.map((s) => s.topic).join(", ")}, ${scaleLabel}`}
        />
      )}
      {!anyLoading && loaded.length === 0 && (
        <div className="py-8 text-center text-sm text-muted">No data in the selected range.</div>
      )}
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {names.map((t, i) => {
          const q = queries[i];
          return (
            <li key={t} className="inline-flex items-center gap-2">
              <SeriesSwatch index={i} />
              <span className="font-mono text-text">{t}</span>
              <span className="font-mono tabular-nums text-muted">
                {series[i].slots
                  ? `≈ ${fmt.number(slotsTotal(series[i].slots ?? []))}`
                  : q?.isError
                    ? "failed"
                    : "—"}
              </span>
            </li>
          );
        })}
      </ul>
      {queries.some((q) => q.isError) && (
        <Notice intent="warning" title="Some topics could not be loaded">
          They are left out of the chart and show as — in the grid. Switch to small multiples to
          retry each one.
        </Notice>
      )}
    </div>
  );
}
