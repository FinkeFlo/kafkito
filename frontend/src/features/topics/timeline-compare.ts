import type { MessageTimelineSlot } from "@/lib/api";

export const MAX_COMPARE_TOPICS = 6;

export type Preset = "24h" | "7d" | "30d";

export function slotLabel(
  slot: MessageTimelineSlot,
  preset: Preset,
  zone: "utc" | "local",
): string {
  const d = new Date(slot.from_ts_ms);
  if (preset === "24h") {
    return zone === "utc"
      ? `${d.getUTCHours().toString().padStart(2, "0")}:00`
      : `${d.getHours().toString().padStart(2, "0")}:00`;
  }
  const y = zone === "utc" ? d.getUTCFullYear() : d.getFullYear();
  const m = (zone === "utc" ? d.getUTCMonth() : d.getMonth()) + 1;
  const day = zone === "utc" ? d.getUTCDate() : d.getDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export type CompareView = "multiples" | "overlay";
export type CompareScale = "shared" | "each";

/**
 * Parses the `compare` search param (comma-separated topic names; Kafka topic
 * names cannot contain commas). Drops blanks, duplicates and the topic that is
 * already shown, and caps the list at MAX_COMPARE_TOPICS.
 */
export function parseCompareTopics(raw: unknown, current?: string): string[] {
  // The router JSON-parses search values, so a name such as 2024 or true
  // arrives as a number or boolean in a hand-written URL.
  if (typeof raw === "number" || typeof raw === "boolean") raw = String(raw);
  if (typeof raw !== "string") return [];
  const seen = new Set<string>(current ? [current] : []);
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const name = part.trim();
    if (name === "" || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
    if (out.length === MAX_COMPARE_TOPICS) break;
  }
  return out;
}

export function serializeCompareTopics(topics: readonly string[]): string | undefined {
  return topics.length > 0 ? topics.join(",") : undefined;
}

/** One topic's slots; `undefined` while loading or after an error. */
export interface TimelineSeries {
  topic: string;
  slots: MessageTimelineSlot[] | undefined;
}

export function slotsTotal(slots: readonly MessageTimelineSlot[]): number {
  return slots.reduce((sum, s) => sum + s.approx_count, 0);
}

export function slotsMax(slots: readonly MessageTimelineSlot[]): number {
  return Math.max(1, ...slots.map((s) => s.approx_count));
}

/**
 * Upper bound of the Y axis for one series. Normalized mode always scales a
 * series to its own maximum (so the value is a share of that maximum); the
 * shared scale uses the maximum across every loaded series.
 */
export function chartCeiling(
  series: readonly TimelineSeries[],
  own: readonly MessageTimelineSlot[],
  scale: CompareScale,
  normalize: boolean,
): number {
  if (normalize || scale === "each") return slotsMax(own);
  return Math.max(1, ...series.map((s) => (s.slots ? slotsMax(s.slots) : 1)));
}

export interface MatrixRow {
  from_ts_ms: number;
  to_ts_ms: number;
  /** One entry per series; `null` when that series has no data. */
  counts: (number | null)[];
}

export interface Matrix {
  rows: MatrixRow[];
  totals: (number | null)[];
}

/** Aligns series by slot start; every series shares one range and slot width. */
export function buildMatrix(series: readonly TimelineSeries[]): Matrix {
  const byStart = new Map<number, MatrixRow>();
  series.forEach((s, col) => {
    for (const slot of s.slots ?? []) {
      let row = byStart.get(slot.from_ts_ms);
      if (!row) {
        row = {
          from_ts_ms: slot.from_ts_ms,
          to_ts_ms: slot.to_ts_ms,
          counts: series.map(() => null),
        };
        byStart.set(slot.from_ts_ms, row);
      }
      row.counts[col] = slot.approx_count;
    }
  });
  const rows = [...byStart.values()].sort((a, b) => a.from_ts_ms - b.from_ts_ms);
  const totals = series.map((s) => (s.slots ? slotsTotal(s.slots) : null));
  return { rows, totals };
}
