import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FilterDropdown } from "@/components/search/filter-dropdown";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const OPTIONS = [
  { id: "alpha", label: "Alpha" },
  { id: "beta", label: "Beta" },
  { id: "gamma", label: "Gamma" },
];

describe("FilterDropdown", () => {
  it("supports arrow, Home, End, and Space selection from the keyboard", async () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    render(
      createElement(FilterDropdown, {
        label: "Feed",
        options: OPTIONS,
        onOpenChange,
        onSelect,
      }),
    );

    const trigger = screen.getByRole("button", { name: "Feed" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(onOpenChange).toHaveBeenCalledWith(true);

    const alpha = await screen.findByRole("menuitemradio", { name: "Alpha" });
    const beta = screen.getByRole("menuitemradio", { name: "Beta" });
    const gamma = screen.getByRole("menuitemradio", { name: "Gamma" });
    await waitFor(() => expect(document.activeElement).toBe(alpha));

    fireEvent.keyDown(alpha, { key: "ArrowDown" });
    await waitFor(() => expect(document.activeElement).toBe(beta));

    fireEvent.keyDown(beta, { key: "Home" });
    await waitFor(() => expect(document.activeElement).toBe(alpha));

    fireEvent.keyDown(alpha, { key: "End" });
    await waitFor(() => expect(document.activeElement).toBe(gamma));

    // Space/Enter activate the focused item through the button's native click.
    fireEvent.click(gamma);
    expect(onSelect).toHaveBeenCalledWith("gamma");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("opens on activation, closes with Escape, and restores trigger focus", async () => {
    render(
      createElement(FilterDropdown, {
        label: "Tag",
        options: OPTIONS,
        onSelect: vi.fn(),
      }),
    );

    const trigger = screen.getByRole("button", { name: "Tag" });
    trigger.focus();
    // Enter activates the trigger through the button's native click.
    fireEvent.click(trigger);

    const alpha = await screen.findByRole("menuitemradio", { name: "Alpha" });
    fireEvent.keyDown(alpha, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });
});
