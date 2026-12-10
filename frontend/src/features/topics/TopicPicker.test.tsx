import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TopicPicker } from "./TopicPicker";

afterEach(cleanup);

describe("TopicPicker", () => {
  it("adds the picked topic by its name", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<TopicPicker candidates={["orders.v1", "sales.qas.v1"]} onAdd={onAdd} />);

    await user.click(screen.getByRole("button", { name: "Add topic to comparison" }));
    await user.type(
      screen.getByRole("combobox", { name: "Search topics to compare" }),
      "sales qas",
    );
    await user.keyboard("{Enter}");
    expect(onAdd).toHaveBeenCalledWith("sales.qas.v1");
  });

  it("shows the picker in a modal dialog and closes it with Escape", async () => {
    const user = userEvent.setup();
    render(<TopicPicker candidates={["orders.v1"]} onAdd={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Add topic to comparison" }));
    expect(screen.getByRole("dialog", { name: "Add topic to comparison" })).toHaveAttribute(
      "aria-modal",
      "true",
    );
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
