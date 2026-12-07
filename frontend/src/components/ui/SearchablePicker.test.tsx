import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
import userEvent from "@testing-library/user-event";
import { Highlight } from "./Highlight";
import { SearchablePicker } from "./SearchablePicker";

const topics = ["orders.v1", "payments.v1", "sales.qas.v1"].map((name) => ({ name }));
type Item = (typeof topics)[number];

function Picker({
  onSelect,
  isSelected,
  disabled,
}: {
  onSelect: (i: Item) => void;
  isSelected?: (i: Item) => boolean;
  disabled?: boolean;
}) {
  return (
    <SearchablePicker
      items={topics}
      keys={["name"]}
      getKey={(i) => i.name}
      onSelect={onSelect}
      isSelected={isSelected}
      disabled={disabled}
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
    expect(screen.getByRole("status")).toHaveTextContent("1 of 3");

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

  it("selects on click inside a focusable ancestor", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    // Without preventDefault on mousedown, focus would move to this ancestor
    // and the popover would close before the click.
    render(
      <div tabIndex={-1}>
        <Picker onSelect={onSelect} />
      </div>,
    );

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
    expect(document.activeElement).toBe(document.body);
  });

  it("keeps Escape from reaching document listeners", async () => {
    const user = userEvent.setup();
    const onDocKey = vi.fn();
    document.addEventListener("keydown", onDocKey);
    render(<Picker onSelect={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Pick one" }));
    await user.keyboard("{Escape}");
    document.removeEventListener("keydown", onDocKey);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onDocKey).not.toHaveBeenCalled();
  });

  it("closes with Escape after Shift+Tab back to the trigger", async () => {
    const user = userEvent.setup();
    render(<Picker onSelect={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: "Pick one" });
    await user.click(trigger);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(trigger);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("reaches the footer with Tab and closes when focus leaves", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Picker onSelect={vi.fn()} />
        <button type="button">Elsewhere</button>
      </>,
    );
    await user.click(screen.getByRole("button", { name: "Pick one" }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Footer action" }));
    await user.tab();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps focus on the trigger when the pick disables it", async () => {
    const user = userEvent.setup();
    function Stateful() {
      const [full, setFull] = useState(false);
      return <Picker onSelect={() => setFull(true)} disabled={full} />;
    }
    render(<Stateful />);
    const trigger = screen.getByRole("button", { name: "Pick one" });
    await user.click(trigger);
    await user.keyboard("{Enter}");
    expect(trigger).toHaveAttribute("aria-disabled", "true");
    expect(document.activeElement).toBe(trigger);
    await user.click(trigger);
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
