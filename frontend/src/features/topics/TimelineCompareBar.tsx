import { X } from "lucide-react";
import { useId } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { SeriesSwatch } from "./TimelineCharts";
import { MAX_COMPARE_TOPICS, type CompareScale, type CompareView } from "./timeline-compare";

export function TimelineCompareBar({
  current,
  compared,
  candidates,
  onAdd,
  onRemove,
  view,
  onView,
  scale,
  onScale,
  normalize,
  onNormalize,
}: {
  current: string;
  compared: string[];
  /** Topic names that can still be added (already excludes chosen ones). */
  candidates: string[];
  onAdd: (topic: string) => void;
  onRemove: (topic: string) => void;
  view: CompareView;
  onView: (v: CompareView) => void;
  scale: CompareScale;
  onScale: (s: CompareScale) => void;
  normalize: boolean;
  onNormalize: (n: boolean) => void;
}) {
  const addId = useId();
  const normId = useId();
  const noteId = `${addId}-note`;
  const full = compared.length >= MAX_COMPARE_TOPICS;
  const none = !full && candidates.length === 0;
  const hintId = `${addId}-hint`;

  return (
    <div className="flex flex-wrap items-center justify-end gap-3 text-xs text-muted">
      <span id={`${addId}-label`}>Topics</span>
      <ul aria-labelledby={`${addId}-label`} className="flex flex-wrap items-center gap-1.5">
        <li
          title="Current topic, always shown"
          className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-panel px-2 text-text"
        >
          <SeriesSwatch index={0} />
          <span className="font-mono">{current}</span>
          <span>· this topic</span>
        </li>
        {compared.map((t, i) => (
          <li
            key={t}
            className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-panel pl-2 pr-1 text-text"
          >
            <SeriesSwatch index={i + 1} />
            <span className="font-mono">{t}</span>
            <IconButton
              size="sm"
              aria-label={`Remove ${t} from comparison`}
              icon={<X className="h-3.5 w-3.5" />}
              onClick={() => onRemove(t)}
              className="h-6 w-6"
            />
          </li>
        ))}
      </ul>
      <select
        aria-label="Add topic to comparison"
        aria-describedby={full || none ? hintId : undefined}
        disabled={full || candidates.length === 0}
        value=""
        onChange={(e) => {
          if (e.target.value) onAdd(e.target.value);
        }}
        className="h-9 rounded-md border border-border bg-panel px-2 text-xs text-text"
      >
        <option value="">+ Add topic</option>
        {candidates.map((t) => (
          <option key={t} value={t} className="font-mono">
            {t}
          </option>
        ))}
      </select>
      {full && (
        <span id={hintId}>
          Up to {MAX_COMPARE_TOPICS} topics can be compared; remove one to add another.
        </span>
      )}
      {none && <span id={hintId}>No other topics on this cluster to compare with.</span>}
      {compared.length > 0 && (
        <div className="ml-auto flex flex-col items-end gap-1">
          <div className="flex flex-wrap items-center justify-end gap-3">
            <SegmentedControl<CompareView>
              label="Chart layout"
              value={view}
              onChange={onView}
              itemClassName="px-2"
              options={[
                { value: "multiples", content: "Small multiples" },
                { value: "overlay", content: "Overlay" },
              ]}
            />
            {!normalize && (
              <SegmentedControl<CompareScale>
                label="Y scale"
                value={scale}
                onChange={onScale}
                itemClassName="px-2"
                options={[
                  {
                    value: "shared",
                    content: "Shared Y axis",
                    title: "Same Y axis for all topics: compares absolute volume",
                  },
                  {
                    value: "each",
                    content: "Separate Y axes",
                    title: "Each topic uses its own Y axis: compares shape",
                  },
                ]}
              />
            )}
            <label htmlFor={normId} className="inline-flex items-center gap-1.5 text-text">
              <input
                id={normId}
                aria-describedby={noteId}
                type="checkbox"
                checked={normalize}
                onChange={(e) => onNormalize(e.target.checked)}
              />
              Normalize to peak
            </label>
          </div>
          <p id={noteId} className="text-right" data-testid="timeline-scale-note">
            {normalize
              ? "Each topic is scaled to its own peak (100%); labels and the grid show message counts."
              : scale === "shared"
                ? "All topics share one Y axis, so heights compare absolute volume."
                : "Each topic uses its own Y axis, so heights compare shape, not volume."}
          </p>
        </div>
      )}
    </div>
  );
}
