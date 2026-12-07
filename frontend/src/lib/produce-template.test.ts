import { describe, expect, it, vi } from "vitest";
import { templateValue } from "./produce-template";

describe("templateValue", () => {
  it("returns the stored text byte-for-byte", async () => {
    const fetchFull = vi.fn();
    const compact = '{"prices":[{"a":1},{"a":2}]}';
    const out = await templateValue(
      "c",
      "t",
      { partition: 0, offset: 1, value: compact, value_truncated: false },
      fetchFull,
    );
    expect(out).toBe(compact);
    expect(fetchFull).not.toHaveBeenCalled();
  });

  it("returns an empty string for a missing value", async () => {
    expect(await templateValue("c", "t", { partition: 0, offset: 1 })).toBe("");
  });

  it("fetches the full value for a truncated record", async () => {
    const full = '{"big":"ä' + "x".repeat(10) + '"}';
    const fetchFull = vi
      .fn()
      .mockResolvedValue(btoa(String.fromCharCode(...new TextEncoder().encode(full))));
    const out = await templateValue(
      "c",
      "t",
      { partition: 2, offset: 9, value: '{"big":"', value_truncated: true },
      fetchFull,
    );
    expect(out).toBe(full);
    expect(fetchFull).toHaveBeenCalledWith("c", "t", 2, 9);
  });

  it("refuses a truncated binary record", async () => {
    const fetchFull = vi.fn();
    await expect(
      templateValue(
        "c",
        "t",
        { partition: 0, offset: 1, value_truncated: true, value_encoding: "binary" },
        fetchFull,
      ),
    ).rejects.toThrow("binary");
    expect(fetchFull).not.toHaveBeenCalled();
  });

  it("propagates fetch failures", async () => {
    const fetchFull = vi.fn().mockRejectedValue(new Error("HTTP 413"));
    await expect(
      templateValue("c", "t", { partition: 0, offset: 1, value_truncated: true }, fetchFull),
    ).rejects.toThrow("HTTP 413");
  });
});
