import { assert, describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ResetOffsetsModal } from "./ResetOffsetsModal";
import type { GroupDetail } from "@/lib/api";

const resetGroupOffsets = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/api")>();
  return { ...actual, resetGroupOffsets };
});

function detailWith(parts: number[]): GroupDetail {
  return {
    group_id: "g1",
    state: "Empty",
    protocol_type: "consumer",
    coordinator_id: 1,
    members: [],
    topics: 1,
    lag: 0,
    lag_known: true,
    offsets: parts.map((p) => ({
      topic: "t1",
      partition: p,
      offset: 0,
      log_end: 100,
      lag: 100,
    })),
  };
}

function renderModal(parts: number[]) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <ResetOffsetsModal cluster="C" detail={detailWith(parts)} onClose={() => {}} />
    </QueryClientProvider>,
  );
}

describe("ResetOffsetsModal partition picker a11y", () => {
  beforeEach(() => {
    resetGroupOffsets.mockReset();
    resetGroupOffsets.mockResolvedValue({
      group: "g1",
      topic: "t1",
      dry_run: true,
      results: [],
    });
  });
  it.each([0, 1, 2])("renders partition %i checkbox with a discoverable accessible name", (p) => {
    renderModal([0, 1, 2]);

    const checkbox = screen.getByRole("checkbox", {
      name: new RegExp(`^p${p}$`),
    });

    expect(checkbox).toBeInTheDocument();
    // The id+htmlFor binding is the WCAG 4.1.2 fix: a label must reference
    // the input via htmlFor for assistive tech to compute the accessible name.
    expect(checkbox.id).toBe(`reset-offsets-partition-${p}`);
    // The checkbox must remain in the a11y tree. Tailwind's `hidden`
    // (display:none) removes it; `sr-only` keeps it visible to AT.
    expect(checkbox).not.toHaveClass("hidden");
  });

  it("selects every partition by default and enables Review reset", () => {
    renderModal([0, 1, 2]);

    for (const p of [0, 1, 2]) {
      expect(screen.getByRole("checkbox", { name: new RegExp(`^p${p}$`) })).toBeChecked();
    }
    expect(screen.getByText(/3 of 3 selected/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /review reset/i })).toBeEnabled();
  });
});

describe("ResetOffsetsModal review step", () => {
  beforeEach(() => {
    resetGroupOffsets.mockReset();
    resetGroupOffsets.mockImplementation((_c, _g, body: { dry_run: boolean }) =>
      Promise.resolve({
        group: "g1",
        topic: "t1",
        dry_run: body.dry_run,
        results: [{ partition: 0, old_offset: 10, new_offset: 0, end_offset: 100 }],
      }),
    );
  });

  it("swaps the body for a summary in the same dialog and gates commit on the group name", async () => {
    const user = userEvent.setup();
    renderModal([0, 1]);

    await user.click(screen.getByRole("button", { name: /review reset/i }));

    // One dialog only: the review replaces the form instead of stacking a second modal.
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.queryByRole("combobox", { name: /strategy/i })).not.toBeInTheDocument();
    expect(screen.getByText("p0, p1")).toBeInTheDocument();

    const input = screen.getByRole("textbox", { name: /type the group name/i });
    await waitFor(() => expect(input).toHaveFocus());
    const commit = screen.getByRole("button", { name: /commit reset/i });
    expect(commit).toBeDisabled();
    await user.type(input, "g");
    expect(commit).toBeDisabled();
    await user.type(input, "1");
    expect(commit).toBeEnabled();

    await user.click(commit);
    const done = await screen.findByRole("button", { name: "Done" });
    expect(done).toHaveAccessibleDescription(/offsets committed for 1 partition/i);
    const body = resetGroupOffsets.mock.calls.at(-1)?.[2];
    expect(body?.dry_run).toBe(false);
    expect(body?.partitions).toEqual([0, 1]);
  });

  it("Escape and Back return to the configuration with the inputs kept", async () => {
    const user = userEvent.setup();
    renderModal([0, 1]);

    await user.selectOptions(screen.getByRole("combobox", { name: /strategy/i }), "latest");
    await user.click(screen.getByRole("button", { name: /review reset/i }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("combobox", { name: /strategy/i })).toHaveValue("latest");

    await user.click(screen.getByRole("button", { name: /review reset/i }));
    await user.click(screen.getByRole("button", { name: /back/i }));
    expect(screen.getByRole("combobox", { name: /strategy/i })).toHaveValue("latest");
  });
});

describe("ResetOffsetsModal partition errors", () => {
  const ok = (partition: number) => ({ partition, old_offset: 10, new_offset: 0, end_offset: 100 });
  const failed = (partition: number) => ({
    partition,
    old_offset: -1,
    new_offset: -1,
    end_offset: 100,
    error: "no committed offset to shift from",
  });

  function respond(preview: object[], commit: object[]) {
    resetGroupOffsets.mockReset();
    resetGroupOffsets.mockImplementation((_c, _g, body: { dry_run: boolean }) =>
      Promise.resolve({
        group: "g1",
        topic: "t1",
        dry_run: body.dry_run,
        results: body.dry_run ? preview : commit,
      }),
    );
  }

  async function commitWithPhrase(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole("button", { name: /review reset/i }));
    await user.type(screen.getByRole("textbox", { name: /type the group name/i }), "g1");
    await user.click(screen.getByRole("button", { name: /commit reset/i }));
    return screen.findByRole("button", { name: "Done" });
  }

  it("reports a partial commit instead of a plain success", async () => {
    respond([ok(0), ok(1)], [ok(0), failed(1)]);
    const user = userEvent.setup();
    renderModal([0, 1]);

    const done = await commitWithPhrase(user);
    expect(done).toHaveAccessibleDescription(
      /committed for 1 of 2 partitions\. 1 failed; see the errors below/i,
    );
    expect(screen.getByText("no committed offset to shift from")).toBeInTheDocument();
  });

  it("reports that nothing was committed when every partition failed", async () => {
    respond([ok(0)], [failed(0)]);
    const user = userEvent.setup();
    renderModal([0]);

    const done = await commitWithPhrase(user);
    expect(done).toHaveAccessibleDescription(/no offsets were committed/i);
    expect(screen.getByText("Not committed")).toBeInTheDocument();
  });

  it("blocks the commit when the preview says no selected partition can be reset", async () => {
    respond([failed(0), failed(1)], []);
    const user = userEvent.setup();
    renderModal([0, 1]);

    await screen.findAllByText("no committed offset to shift from", undefined, { timeout: 2000 });
    await user.click(screen.getByRole("button", { name: /review reset/i }));

    expect(screen.getByText("None of the selected partitions can be reset")).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: /type the group name/i }), "g1");
    const commit = screen.getByRole("button", { name: /commit reset/i });
    expect(commit).toBeDisabled();
    expect(commit).toHaveAccessibleDescription(/none of the selected partitions can be reset/i);
  });
});

describe("ResetOffsetsModal timestamp strategy", () => {
  beforeEach(() => {
    resetGroupOffsets.mockReset();
    resetGroupOffsets.mockResolvedValue({
      group: "g1",
      topic: "t1",
      dry_run: true,
      results: [],
    });
  });

  it("renders a date & time picker with relative quick buttons instead of a raw epoch field", async () => {
    const user = userEvent.setup();
    const { container } = renderModal([0]);

    await user.selectOptions(screen.getByRole("combobox", { name: /strategy/i }), "timestamp");

    const picker = container.querySelector<HTMLInputElement>('input[type="datetime-local"]');
    assert(picker);
    expect(picker.value).not.toBe("");
    expect(screen.getByRole("button", { name: "-1h" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "-6h" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "-24h" })).toBeInTheDocument();
    // The picker resolves to a human-readable UTC instant; the raw epoch ms
    // (internal wire format) is intentionally not surfaced to users.
    expect(screen.getByText(/resolves to/i)).toBeInTheDocument();
    expect(screen.queryByText(/epoch ms/i)).not.toBeInTheDocument();
  });

  it("auto-previews with a numeric timestamp_ms derived from the picker value", async () => {
    const user = userEvent.setup();
    const { container } = renderModal([0]);

    await user.selectOptions(screen.getByRole("combobox", { name: /strategy/i }), "timestamp");
    const picker = container.querySelector<HTMLInputElement>('input[type="datetime-local"]');
    assert(picker);
    await user.clear(picker);
    await user.type(picker, "2026-06-15T14:45:00");

    // No Preview button: the dry-run fires automatically (debounced).
    await waitFor(
      () => expect(resetGroupOffsets.mock.calls.at(-1)?.[2]?.strategy).toBe("timestamp"),
      { timeout: 2000 },
    );
    const lastCall = resetGroupOffsets.mock.calls.at(-1);
    assert(lastCall);
    const body = lastCall[2];
    expect(typeof body.timestamp_ms).toBe("number");
    expect(body.timestamp_ms).toBe(new Date("2026-06-15T14:45:00").getTime());
    expect(body.dry_run).toBe(true);
  });

  it("auto-previews the approximate consumer lag (end - new) for all partitions by default and as a total", async () => {
    resetGroupOffsets.mockResolvedValue({
      group: "g1",
      topic: "t1",
      dry_run: true,
      results: [
        { partition: 0, old_offset: 50, new_offset: 80, end_offset: 100 },
        { partition: 1, old_offset: 10, new_offset: 30, end_offset: 100 },
      ],
    });
    renderModal([0, 1]);

    // All partitions are selected by default, so the projected new lag shows
    // immediately without toggling anything.
    // p0 lag = 100 - 80 = 20, p1 lag = 100 - 30 = 70, total = 90.
    await waitFor(() =>
      expect(screen.getByText(/total group lag after reset/i)).toBeInTheDocument(),
    );
    expect(screen.getByText("20")).toBeInTheDocument();
    expect(screen.getByText("70")).toBeInTheDocument();
    expect(screen.getByText("90")).toBeInTheDocument();
  });
});
