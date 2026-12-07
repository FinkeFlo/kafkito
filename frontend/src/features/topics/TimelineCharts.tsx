import { useEffect, useRef, useState } from "react";
import type { MessageTimelineSlot } from "@/lib/api";
import { useFormatters } from "@/lib/use-formatters";
import { useTimeZone } from "@/lib/use-timezone";
import { slotLabel, type Preset } from "./timeline-compare";

export function TimelineBarChart({
  slots,
  ceiling,
  selected,
  onSelect,
  preset,
  ariaLabel = "Message count per time slot",
  chartH = 140,
}: {
  slots: MessageTimelineSlot[];
  /** Count that maps to the full chart height. */
  ceiling: number;
  selected: number | null;
  onSelect: (i: number | null) => void;
  preset: Preset;
  ariaLabel?: string;
  chartH?: number;
}) {
  const fmt = useFormatters();
  const [zone] = useTimeZone();
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);

  // Measure the actual available width so the chart always fills its card
  // instead of a hardcoded reference width.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setContainerWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const barGap = 2;
  const available = containerWidth || 600;
  const barW = Math.max(2, available / slots.length - barGap);
  const chartW = Math.max(available, slots.length * (barW + barGap));
  // Show at most ~10 x-axis labels; skip the rest to avoid overlap on
  // ranges with many slots (e.g. 30 daily slots).
  const labelStep = Math.max(1, Math.ceil(slots.length / 15));

  return (
    <div ref={containerRef} className="relative w-full overflow-x-auto">
      <svg
        width={chartW}
        height={chartH + 26}
        role="img"
        aria-label={ariaLabel}
        data-testid="timeline-chart"
      >
        {slots.map((b, i) => {
          const h = Math.round((b.approx_count / ceiling) * (chartH - 8));
          const x = i * (barW + barGap);
          const y = chartH - h;
          const isSelected = selected === i;
          const isHovered = hovered === i;
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: pointer-only shortcut that highlights the slot in the Time grid table, which carries the same data for keyboard and screen-reader users.
            <g
              key={b.from_ts_ms}
              onClick={() => onSelect(isSelected ? null : i)}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              className="cursor-pointer"
            >
              <rect
                data-testid="timeline-bar"
                x={x}
                y={y}
                width={barW}
                height={Math.max(1, h)}
                rx={2}
                fill="var(--color-accent)"
                opacity={isSelected || isHovered ? 1 : 0.65}
                // The outline marks the selection by shape, not by opacity alone.
                stroke={isSelected ? "var(--color-text)" : undefined}
                strokeWidth={isSelected ? 1.5 : undefined}
                data-selected={isSelected || undefined}
                className="transition-opacity"
              />
              {/* Count label: only on the same cadence as the x-axis date
                  labels (so dense 24h/30d ranges don't get cluttered), and
                  only for slots that actually have messages. */}
              {i % labelStep === 0 && b.approx_count > 0 && (
                <text
                  data-testid="timeline-bar-count"
                  x={x + barW / 2}
                  y={Math.max(10, y - 4)}
                  textAnchor="middle"
                  fontSize={9}
                  fill="var(--color-text)"
                >
                  {fmt.count(b.approx_count)}
                </text>
              )}
              {i % labelStep === 0 && (
                <text
                  x={x + barW / 2}
                  y={chartH + 14}
                  textAnchor="middle"
                  fontSize={9}
                  fill="var(--color-muted)"
                >
                  {slotLabel(b, preset, zone).slice(-5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hovered !== null &&
        (() => {
          const b = slots[hovered];
          const x = hovered * (barW + barGap) + barW / 2;
          return (
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-md border border-border bg-panel px-2 py-1 text-xs text-text shadow-lg"
              style={{ left: x, top: chartH / 2 }}
            >
              <div className="font-medium">{slotLabel(b, preset, zone)}</div>
              <div className="text-muted">{fmt.number(b.approx_count)} messages</div>
            </div>
          );
        })()}
    </div>
  );
}

export interface OverlaySeries {
  topic: string;
  /** Position among all compared topics, so style stays stable while others load. */
  index: number;
  slots: MessageTimelineSlot[];
  /** Count that maps to the full chart height for this series. */
  ceiling: number;
}

// Series are told apart by dash pattern and marker shape, not by colour:
// the design system has a single accent. The first series (the topic being
// viewed) is the accent; the rest use the text colour.
const DASHES = [undefined, "6 3", "2 3", "8 3 2 3", "1 4", "10 4", "4 2 1 2"];
const MARKERS = ["circle", "square", "triangle", "diamond", "cross", "plus", "ring"] as const;
type MarkerShape = (typeof MARKERS)[number];

function seriesStroke(index: number): string {
  return index === 0 ? "var(--color-accent)" : "var(--color-text)";
}

export function SeriesSwatch({ index }: { index: number }) {
  return (
    <svg width={28} height={12} aria-hidden="true" className="shrink-0">
      <line
        x1={0}
        x2={28}
        y1={6}
        y2={6}
        stroke={seriesStroke(index)}
        strokeWidth={2}
        strokeDasharray={DASHES[index % DASHES.length]}
      />
      <Marker shape={MARKERS[index % MARKERS.length]} x={14} y={6} stroke={seriesStroke(index)} />
    </svg>
  );
}

function Marker({
  shape,
  x,
  y,
  stroke,
}: {
  shape: MarkerShape;
  x: number;
  y: number;
  stroke: string;
}) {
  const r = 3.5;
  const common = { stroke, strokeWidth: 1.5 };
  switch (shape) {
    case "circle":
      return <circle cx={x} cy={y} r={r} fill={stroke} {...common} />;
    case "ring":
      return <circle cx={x} cy={y} r={r} fill="var(--color-panel)" {...common} />;
    case "square":
      return <rect x={x - r} y={y - r} width={2 * r} height={2 * r} fill={stroke} {...common} />;
    case "triangle":
      return (
        <polygon
          points={`${x},${y - r} ${x + r},${y + r} ${x - r},${y + r}`}
          fill={stroke}
          {...common}
        />
      );
    case "diamond":
      return (
        <polygon
          points={`${x},${y - r} ${x + r},${y} ${x},${y + r} ${x - r},${y}`}
          fill={stroke}
          {...common}
        />
      );
    case "cross":
      return (
        <path
          d={`M${x - r},${y - r} L${x + r},${y + r} M${x + r},${y - r} L${x - r},${y + r}`}
          fill="none"
          {...common}
        />
      );
    default:
      return (
        <path
          d={`M${x - r},${y} L${x + r},${y} M${x},${y - r} L${x},${y + r}`}
          fill="none"
          {...common}
        />
      );
  }
}

export function TimelineOverlayChart({
  series,
  selected,
  onSelect,
  preset,
  ariaLabel,
}: {
  series: OverlaySeries[];
  selected: number | null;
  onSelect: (i: number | null) => void;
  preset: Preset;
  ariaLabel: string;
}) {
  const fmt = useFormatters();
  const [zone] = useTimeZone();
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const chartH = 200;
  const padX = 12;
  const padTop = 12;
  const w = width || 600;
  const slotCount = series[0]?.slots.length ?? 0;
  const step = slotCount > 1 ? (w - 2 * padX) / (slotCount - 1) : 0;
  const xAt = (i: number) => (slotCount > 1 ? padX + i * step : w / 2);
  const yAt = (count: number, ceiling: number) =>
    padTop + (1 - count / ceiling) * (chartH - padTop);
  const labelStep = Math.max(1, Math.ceil(slotCount / 15));
  const colW = slotCount > 1 ? step : w;
  const labelSlots = series[0]?.slots ?? [];

  return (
    <div ref={containerRef} className="relative w-full">
      <svg
        width={w}
        height={chartH + 26}
        role="img"
        aria-label={ariaLabel}
        data-testid="timeline-overlay-chart"
      >
        <line
          x1={padX}
          x2={w - padX}
          y1={chartH}
          y2={chartH}
          stroke="var(--color-border)"
          strokeWidth={1}
        />
        {labelSlots.map((b, i) =>
          i % labelStep === 0 ? (
            <text
              key={b.from_ts_ms}
              x={xAt(i)}
              y={chartH + 16}
              textAnchor="middle"
              fontSize={9}
              fill="var(--color-muted)"
            >
              {slotLabel(b, preset, zone).slice(-5)}
            </text>
          ) : null,
        )}
        {(hovered ?? selected) !== null && (
          <line
            x1={xAt((hovered ?? selected) as number)}
            x2={xAt((hovered ?? selected) as number)}
            y1={padTop}
            y2={chartH}
            stroke="var(--color-border-hover)"
            strokeWidth={1}
          />
        )}
        {series.map((s) => {
          const si = s.index;
          const stroke = seriesStroke(si);
          const shape = MARKERS[si % MARKERS.length];
          const points = s.slots.map((b, i) => `${xAt(i)},${yAt(b.approx_count, s.ceiling)}`);
          return (
            <g key={s.topic} data-testid="timeline-series" data-topic={s.topic}>
              <polyline
                points={points.join(" ")}
                fill="none"
                stroke={stroke}
                strokeWidth={2}
                strokeDasharray={DASHES[si % DASHES.length]}
                strokeLinejoin="round"
              />
              {s.slots.map((b, i) => (
                <Marker
                  key={b.from_ts_ms}
                  shape={shape}
                  x={xAt(i)}
                  y={yAt(b.approx_count, s.ceiling)}
                  stroke={stroke}
                />
              ))}
            </g>
          );
        })}
        {labelSlots.map((b, i) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: pointer-only shortcut that highlights the slot in the matrix, which carries the same data for keyboard and screen-reader users.
          <rect
            key={b.from_ts_ms}
            x={xAt(i) - colW / 2}
            y={0}
            width={colW}
            height={chartH}
            fill="transparent"
            className="cursor-pointer"
            onClick={() => onSelect(selected === i ? null : i)}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
          />
        ))}
      </svg>
      {hovered !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-panel px-2 py-1 text-xs text-text shadow-lg"
          style={{ left: Math.min(Math.max(xAt(hovered), 80), w - 80) }}
        >
          <div className="font-medium">{slotLabel(labelSlots[hovered], preset, zone)}</div>
          {series.map((s) => (
            <div key={s.topic} className="flex items-center gap-2 text-muted">
              <SeriesSwatch index={s.index} />
              <span className="font-mono">{s.topic}</span>
              <span className="ml-auto pl-3 font-mono tabular-nums text-text">
                {fmt.number(s.slots[hovered]?.approx_count ?? 0)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
