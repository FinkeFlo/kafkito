import { Search } from "lucide-react";
import { clsx } from "clsx";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useFuzzy, type HighlightRange } from "@/lib/fuzzy";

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
  renderTrigger: (open: boolean) => ReactNode;
  triggerLabel: string;
  triggerClassName: string;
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
}: SearchablePickerProps<T>) {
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
  const filtering = query.trim() !== "";
  const visible = useMemo(
    () => (filtering ? fuzzy.results : items),
    [filtering, fuzzy.results, items],
  );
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
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!popoverRef.current?.contains(target) && !triggerRef.current?.contains(target)) {
        close(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close(true);
      }
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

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
    } else if (e.key === "Tab") {
      close(false);
    }
  };

  return (
    <div className={clsx("relative inline-flex", className)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => (open ? close(false) : openPopover())}
        aria-label={triggerLabel}
        aria-describedby={describedBy}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${baseId}-popover` : undefined}
        className={triggerClassName}
      >
        {renderTrigger(open)}
      </button>

      {open && (
        <div
          ref={popoverRef}
          id={`${baseId}-popover`}
          role="dialog"
          aria-label={popoverLabel}
          className="absolute right-0 top-full z-30 mt-2 w-80 rounded-xl border border-border bg-panel p-1.5 shadow-xl"
        >
          {title && (
            <div className="px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
              {title}
            </div>
          )}
          <div className="mb-1 flex items-center gap-2 rounded-md border border-border bg-subtle px-2 py-1.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
            <input
              ref={searchRef}
              type="text"
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={visible.length ? optionId(active) : undefined}
              aria-label={searchLabel}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIdx(0);
              }}
              onKeyDown={onSearchKeyDown}
              placeholder={searchPlaceholder}
              className="w-full min-w-0 bg-transparent text-sm text-text placeholder:text-muted"
            />
          </div>
          <div
            role="status"
            aria-live="polite"
            className="px-2 pb-1 text-[11px] tabular-nums text-muted"
          >
            {visible.length === 0
              ? emptyText
              : filtering
                ? `${visible.length} of ${items.length}`
                : null}
          </div>
          <div
            id={listId}
            role="listbox"
            aria-label={listLabel}
            className="max-h-64 space-y-0.5 overflow-y-auto"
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
                    selected && "bg-accent-subtle",
                    i === active && "bg-hover",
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
        </div>
      )}
    </div>
  );
}
