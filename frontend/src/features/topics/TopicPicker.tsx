import { ChevronDown, Search } from "lucide-react";
import { clsx } from "clsx";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Highlight } from "@/components/ui/Highlight";
import { useFuzzy } from "@/lib/fuzzy";

export function TopicPicker({
  candidates,
  onAdd,
  disabled,
  describedBy,
}: {
  /** Topic names that can still be added. */
  candidates: string[];
  onAdd: (topic: string) => void;
  disabled?: boolean;
  describedBy?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optionId = (i: number) => `${baseId}-opt-${i}`;

  const items = useMemo(() => candidates.map((name) => ({ name })), [candidates]);
  const fuzzy = useFuzzy(items, { keys: ["name"], query });
  const visible = query.trim() ? fuzzy.results : items;
  const active = Math.min(activeIdx, Math.max(visible.length - 1, 0));

  const close = (returnFocus: boolean) => {
    setOpen(false);
    setQuery("");
    setActiveIdx(0);
    if (returnFocus) triggerRef.current?.focus();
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
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    document.getElementById(`${baseId}-opt-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, baseId]);

  const choose = (name: string) => {
    onAdd(name);
    close(true);
  };

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (visible.length) setActiveIdx((active + 1) % visible.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (visible.length) setActiveIdx((active - 1 + visible.length) % visible.length);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIdx(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIdx(Math.max(visible.length - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = visible[active];
      if (target) choose(target.name);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close(true);
    } else if (e.key === "Tab") {
      close(false);
    }
  };

  return (
    <div className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => (open ? close(false) : setOpen(true))}
        aria-label="Add topic to comparison"
        aria-describedby={describedBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${baseId}-popover` : undefined}
        className="inline-flex h-9 cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-panel pl-3 pr-2 text-xs text-text transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-panel"
      >
        <span>+ Add topic</span>
        <ChevronDown aria-hidden className="h-3.5 w-3.5 text-muted" />
      </button>

      {open && (
        <div
          ref={popoverRef}
          id={`${baseId}-popover`}
          className="absolute right-0 top-full z-30 mt-2 w-80 rounded-xl border border-border bg-panel p-1.5 shadow-xl"
        >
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
              aria-label="Search topics to compare"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIdx(0);
              }}
              onKeyDown={onSearchKeyDown}
              placeholder="Search topics…"
              className="w-full min-w-0 bg-transparent text-[12px] text-text placeholder:text-muted"
            />
            {query.trim() && (
              <span className="shrink-0 text-[10px] tabular-nums text-muted" aria-live="polite">
                {visible.length} of {items.length}
              </span>
            )}
          </div>
          {visible.length === 0 ? (
            <div className="px-2 py-3 text-center text-[11px] text-muted">No matching topics</div>
          ) : (
            <div
              id={listId}
              role="listbox"
              aria-label="Topics to add"
              className="max-h-64 space-y-0.5 overflow-y-auto"
            >
              {visible.map((t, i) => (
                // Focus stays in the search input (aria-activedescendant); keys are handled there.
                // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handled on the combobox input
                // biome-ignore lint/a11y/useFocusableInteractive: options are reached via aria-activedescendant
                <div
                  key={t.name}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActiveIdx(i)}
                  onClick={() => choose(t.name)}
                  className={clsx(
                    "cursor-pointer truncate rounded-md px-2.5 py-2 font-mono text-[12px] text-text transition-colors",
                    i === active && "bg-hover",
                  )}
                >
                  <Highlight text={t.name} ranges={fuzzy.rangesFor(t, "name")} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
