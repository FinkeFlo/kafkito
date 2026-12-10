import { clsx } from "clsx";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useFuzzy, type HighlightRange } from "@/lib/fuzzy";
import { Modal } from "./Modal";
import { SearchInput } from "./SearchInput";

export interface PickerOptionState {
  active: boolean;
  selected: boolean;
  /** Highlight ranges into the given searched key; empty without a query. */
  rangesFor: (key: string) => HighlightRange[];
}

export interface SearchablePickerProps<T> {
  items: T[];
  /** Keys of `T` searched with the shared fuzzy matcher. */
  keys: readonly (keyof T & string)[];
  getKey: (item: T) => string;
  renderOption: (item: T, state: PickerOptionState) => ReactNode;
  onSelect: (item: T) => void;
  /** Marks the current value: it gets the selected style and is active on open. */
  isSelected?: (item: T) => boolean;
  /** Trigger button content; `className` and the chevron are the caller's. */
  renderTrigger: () => ReactNode;
  triggerLabel: string;
  /** Style the disabled state with `aria-disabled:` variants. */
  triggerClassName: string;
  /**
   * Rendered as `aria-disabled`, not `disabled`, so the trigger keeps focus
   * when a pick disables it (for example, the last free slot was taken).
   */
  disabled?: boolean;
  describedBy?: string;
  popoverLabel: string;
  searchLabel: string;
  searchPlaceholder: string;
  listLabel: string;
  emptyText: string;
  /** Small caption above the search box. */
  title?: string;
  /** Rendered under the list; call `close` to dismiss the popover. */
  renderFooter?: (close: () => void) => ReactNode;
  className?: string;
  /**
   * `modal` shows the picker in a centered dialog so long option labels fit;
   * `popover` (default) anchors a small panel to the trigger.
   */
  presentation?: "popover" | "modal";
}

export function SearchablePicker<T>({
  items,
  keys,
  getKey,
  renderOption,
  onSelect,
  isSelected,
  renderTrigger,
  triggerLabel,
  triggerClassName,
  disabled,
  describedBy,
  popoverLabel,
  searchLabel,
  searchPlaceholder,
  listLabel,
  emptyText,
  title,
  renderFooter,
  className,
  presentation = "popover",
}: SearchablePickerProps<T>) {
  const asModal = presentation === "modal";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optionId = (i: number) => `${baseId}-opt-${i}`;

  const fuzzy = useFuzzy(items, { keys, query });
  const visible = fuzzy.results;
  const filtering = query.trim() !== "";
  const active = Math.min(activeIdx, Math.max(visible.length - 1, 0));

  const close = (returnFocus: boolean) => {
    setOpen(false);
    setQuery("");
    setActiveIdx(0);
    if (returnFocus) triggerRef.current?.focus();
  };

  const openPopover = () => {
    const idx = isSelected ? items.findIndex(isSelected) : -1;
    setActiveIdx(Math.max(idx, 0));
    setOpen(true);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: close only touches state setters and a ref
  useEffect(() => {
    if (!open || asModal) return;
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!popoverRef.current?.contains(target) && !triggerRef.current?.contains(target)) {
        close(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open, asModal]);

  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    document.getElementById(`${baseId}-opt-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, baseId]);

  const choose = (item: T) => {
    onSelect(item);
    close(true);
  };

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (visible.length) setActiveIdx((active + 1) % visible.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (visible.length) setActiveIdx((active - 1 + visible.length) % visible.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = visible[active];
      if (target) choose(target);
    }
  };

  // Escape is handled on the trigger and the popover, not on `document`, so it
  // closes only this picker, also after Shift+Tab from the popover to the trigger.
  const onEscape = (e: React.KeyboardEvent) => {
    if (!open || e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    close(true);
  };

  const panel = (
    <>
      {title && (
        <div className="px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
          {title}
        </div>
      )}
      <SearchInput
        value={query}
        onChange={(q) => {
          setQuery(q);
          setActiveIdx(0);
        }}
        placeholder={searchPlaceholder}
        ariaLabel={searchLabel}
        count={{ visible: visible.length, total: items.length }}
        shortcut={false}
        className="mb-1 h-8 min-w-0 flex-none bg-subtle px-2"
        inputRef={searchRef}
        inputProps={{
          role: "combobox",
          "aria-expanded": true,
          "aria-controls": listId,
          "aria-autocomplete": "list",
          "aria-activedescendant": visible.length ? optionId(active) : undefined,
          onKeyDown: onSearchKeyDown,
        }}
      />
      <div role="status" aria-live="polite" className="px-2 text-[11px] text-muted">
        {visible.length === 0 ? (
          <p className="pb-1">{emptyText}</p>
        ) : (
          filtering && <span className="sr-only">{`${visible.length} of ${items.length}`}</span>
        )}
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label={listLabel}
        // Keep focus in the search input: otherwise mousedown on an option moves
        // focus to a focusable ancestor outside the popover and onBlur closes it
        // before the click lands.
        onMouseDown={(e) => e.preventDefault()}
        className={clsx("space-y-0.5 overflow-y-auto", asModal ? "max-h-[60vh]" : "max-h-64")}
      >
        {visible.map((item, i) => {
          const selected = isSelected?.(item) ?? false;
          return (
            // Focus stays in the search input (aria-activedescendant); keys are handled there.
            // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handled on the combobox input
            // biome-ignore lint/a11y/useFocusableInteractive: options are reached via aria-activedescendant
            <div
              key={getKey(item)}
              id={optionId(i)}
              role="option"
              aria-selected={isSelected ? selected : i === active}
              onMouseMove={() => setActiveIdx(i)}
              onClick={() => choose(item)}
              className={clsx(
                "flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-text transition-colors",
                i === active ? "bg-hover" : selected && "bg-accent-subtle",
              )}
            >
              {renderOption(item, {
                active: i === active,
                selected,
                rangesFor: (key) => fuzzy.rangesFor(item, key),
              })}
            </div>
          );
        })}
      </div>
      {renderFooter && (
        <div className="mt-1.5 border-t border-border pt-1.5">
          {renderFooter(() => close(true))}
        </div>
      )}
    </>
  );

  return (
    <div className={clsx("relative inline-flex", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-disabled={disabled || undefined}
        onClick={() => {
          if (disabled) return;
          if (open) close(false);
          else openPopover();
        }}
        onKeyDown={onEscape}
        aria-label={triggerLabel}
        aria-describedby={describedBy}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open && !asModal ? `${baseId}-popover` : undefined}
        className={triggerClassName}
      >
        {renderTrigger()}
      </button>

      {open && asModal && (
        <Modal open onClose={() => close(true)} title={popoverLabel} size="lg">
          {panel}
        </Modal>
      )}
      {open && !asModal && (
        <div
          ref={popoverRef}
          id={`${baseId}-popover`}
          role="dialog"
          aria-label={popoverLabel}
          onKeyDown={onEscape}
          onBlur={(e) => {
            // Close when Tab or a click moves focus elsewhere; clicks that leave no
            // focus target (null) are covered by the document mousedown handler.
            const next = e.relatedTarget;
            if (next && !e.currentTarget.contains(next) && next !== triggerRef.current)
              close(false);
          }}
          className="absolute right-0 top-full z-30 mt-2 w-80 rounded-xl border border-border bg-panel p-1.5 shadow-xl"
        >
          {panel}
        </div>
      )}
    </div>
  );
}
