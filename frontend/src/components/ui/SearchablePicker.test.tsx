import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Highlight } from "./Highlight";
import { SearchablePicker } from "./SearchablePicker";

const topics = ["orders.v1", "payments.v1", "sales.qas.v1"].map((name) => ({ name }));
type Item = (typeof topics)[number];

function Picker({
  onSelect,
  isSelected,
}: {
  onSelect: (i: Item) => void;
  isSelected?: (i: Item) => boolean;
}) {
  return (
    <SearchablePicker
      items={topics}
      keys={["name"]}
      getKey={(i) => i.name}
      onSelect={onSelect}
      isSelected={isSelected}
      renderOption={(i, { rangesFor }) => <Highlight text={i.name} ranges={rangesFor("name")} />}
      renderTrigger={() => <span>Pick</span>}
      triggerLabel="Pick one"
      triggerClassName="trigger"
      popoverLabel="Pick one"
      searchLabel="Search items"
      searchPlaceholder="Search…"
      listLabel="Items"
      emptyText="Nothing matches"
      title="Choose"
      renderFooter={(close) => (
        <button type="button" onClick={close}>
          Footer action
        </button>
      )}
    />
  );
}

afterEach(cleanup);

describe("SearchablePicker", () => {
  it("filters with a fuzzy query and selects the active option with Enter", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Picker onSelect={onSelect} />);

    await user.click(screen.getByRole("button", { name: "Pick one" }));
    expect(screen.getAllByRole("option")).toHaveLength(3);

    await user.type(screen.getByRole("combobox"), "sales qas");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByText("1 of 3")).toBeTruthy();

    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledWith({ name: "sales.qas.v1" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("moves the active option with the arrow keys and wraps", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Picker onSelect={onSelect} />);

    await user.click(screen.getByRole("button", { name: "Pick one" }));
    await user.keyboard("{ArrowUp}{Enter}");
    expect(onSelect).toHaveBeenCalledWith({ name: "sales.qas.v1" });
  });

  it("selects on click", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Picker onSelect={onSelect} />);

    await user.click(screen.getByRole("button", { name: "Pick one" }));
    await user.click(screen.getByRole("option", { name: "payments.v1" }));
    expect(onSelect).toHaveBeenCalledWith({ name: "payments.v1" });
  });

  it("shows an empty state and closes on Escape, returning focus", async () => {
    const user = userEvent.setup();
    render(<Picker onSelect={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: "Pick one" });

    await user.click(trigger);
    await user.type(screen.getByRole("combobox"), "zzzz");
    expect(screen.getByText("Nothing matches")).toBeTruthy();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes on an outside click without stealing focus", async () => {
    const user = userEvent.setup();
    render(<Picker onSelect={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Pick one" }));
    await user.click(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("starts on the current item and marks it selected", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Picker onSelect={onSelect} isSelected={(i) => i.name === "payments.v1"} />);

    await user.click(screen.getByRole("button", { name: "Pick one" }));
    expect(screen.getByRole("option", { name: "payments.v1" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledWith({ name: "payments.v1" });
  });

  it("lets the footer close the popover", async () => {
    const user = userEvent.setup();
    render(<Picker onSelect={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Pick one" }));
    await user.click(screen.getByRole("button", { name: "Footer action" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
