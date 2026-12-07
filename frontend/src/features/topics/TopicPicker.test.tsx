import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TopicPicker } from "./TopicPicker";

const topics = ["orders.v1", "payments.v1", "sales.qas.v1"];

afterEach(cleanup);

describe("TopicPicker", () => {
  it("filters with a fuzzy query and adds the picked topic", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<TopicPicker candidates={topics} onAdd={onAdd} />);

    await user.click(screen.getByRole("button", { name: "Add topic to comparison" }));
    expect(screen.getAllByRole("option")).toHaveLength(3);

    await user.type(screen.getByRole("combobox"), "sales qas");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByText("1 of 3")).toBeTruthy();

    await user.keyboard("{Enter}");
    expect(onAdd).toHaveBeenCalledWith("sales.qas.v1");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("moves the active option with the arrow keys", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<TopicPicker candidates={topics} onAdd={onAdd} />);

    await user.click(screen.getByRole("button", { name: "Add topic to comparison" }));
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onAdd).toHaveBeenCalledWith("payments.v1");
  });

  it("shows an empty state and closes on Escape, returning focus", async () => {
    const user = userEvent.setup();
    render(<TopicPicker candidates={topics} onAdd={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: "Add topic to comparison" });

    await user.click(trigger);
    await user.type(screen.getByRole("combobox"), "zzzz");
    expect(screen.getByText("No matching topics")).toBeTruthy();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
