import { describe, expect, it } from "vitest";
import {
  MAX_COMPARE_TOPICS,
  buildMatrix,
  chartCeiling,
  parseCompareTopics,
  serializeCompareTopics,
  type TimelineSeries,
} from "./timeline-compare";

const slot = (from: number, n: number) => ({
  from_ts_ms: from,
  to_ts_ms: from + 10,
  approx_count: n,
});

describe("parseCompareTopics", () => {
  it("returns an empty list for missing or non-string input", () => {
    expect(parseCompareTopics(undefined)).toEqual([]);
    expect(parseCompareTopics(["a"])).toEqual([]);
  });

  it("accepts names the router parsed as numbers or booleans", () => {
    expect(parseCompareTopics(2024)).toEqual(["2024"]);
    expect(parseCompareTopics(true)).toEqual(["true"]);
  });

  it("drops blanks, duplicates and the current topic", () => {
    expect(parseCompareTopics("a, b,,a,cur", "cur")).toEqual(["a", "b"]);
  });

  it("caps the list", () => {
    const raw = Array.from({ length: 10 }, (_, i) => `t${i}`).join(",");
    expect(parseCompareTopics(raw)).toHaveLength(MAX_COMPARE_TOPICS);
  });

  it("round-trips through serialize", () => {
    expect(serializeCompareTopics([])).toBeUndefined();
    expect(parseCompareTopics(serializeCompareTopics(["a", "b"]))).toEqual(["a", "b"]);
  });
});

describe("chartCeiling", () => {
  const a = [slot(0, 100), slot(10, 5)];
  const b = [slot(0, 3), slot(10, 1)];
  const series: TimelineSeries[] = [
    { topic: "a", slots: a },
    { topic: "b", slots: b },
    { topic: "c", slots: undefined },
  ];

  it("uses the global maximum on the shared scale", () => {
    expect(chartCeiling(series, b, "shared", false)).toBe(100);
  });

  it("uses the own maximum per topic and when normalized", () => {
    expect(chartCeiling(series, b, "each", false)).toBe(3);
    expect(chartCeiling(series, b, "shared", true)).toBe(3);
  });
});

describe("buildMatrix", () => {
  it("aligns slots by start and leaves missing series as null", () => {
    const m = buildMatrix([
      { topic: "a", slots: [slot(0, 4), slot(10, 6)] },
      { topic: "b", slots: undefined },
      { topic: "c", slots: [slot(0, 1), slot(10, 0)] },
    ]);
    expect(m.rows.map((r) => r.counts)).toEqual([
      [4, null, 1],
      [6, null, 0],
    ]);
    expect(m.totals).toEqual([10, null, 1]);
  });
});
