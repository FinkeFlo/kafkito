import { ChevronDown } from "lucide-react";
import { useMemo } from "react";
import { Highlight } from "@/components/ui/Highlight";
import { SearchablePicker } from "@/components/ui/SearchablePicker";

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
  const items = useMemo(() => candidates.map((name) => ({ name })), [candidates]);
  return (
    <SearchablePicker
      items={items}
      keys={["name"]}
      getKey={(t) => t.name}
      onSelect={(t) => onAdd(t.name)}
      renderOption={(t, { rangesFor }) => (
        <span className="min-w-0 flex-1 break-all font-mono text-[13px]">
          <Highlight text={t.name} ranges={rangesFor("name")} />
        </span>
      )}
      renderTrigger={() => (
        <>
          <span>+ Add topic</span>
          <ChevronDown aria-hidden className="h-3.5 w-3.5 text-muted" />
        </>
      )}
      triggerLabel="Add topic to comparison"
      triggerClassName="inline-flex h-9 cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-panel pl-3 pr-2 text-xs text-text transition-colors hover:bg-hover aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:bg-panel"
      disabled={disabled}
      describedBy={describedBy}
      presentation="modal"
      popoverLabel="Add topic to comparison"
      searchLabel="Search topics to compare"
      searchPlaceholder="Search topics…"
      listLabel="Topics to add"
      emptyText="No matching topics"
    />
  );
}
