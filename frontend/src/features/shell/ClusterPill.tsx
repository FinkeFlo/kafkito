import { useMemo } from "react";
import { Check, ChevronDown, Settings } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { clsx } from "clsx";
import { useCluster, type ClusterListItem } from "@/lib/use-cluster";
import { Highlight } from "@/components/ui/Highlight";
import { SearchablePicker } from "@/components/ui/SearchablePicker";
import { StatusDot } from "@/components/ui/StatusDot";

function brokersHint(c: ClusterListItem | null): string {
  if (!c) return "";
  if (c.tls) return c.auth_type && c.auth_type !== "none" ? `${c.auth_type} · TLS` : "TLS";
  if (c.auth_type && c.auth_type !== "none") return c.auth_type;
  return "no auth";
}

export function ClusterPill({ className }: { className?: string }) {
  const { cluster, clusters, setCluster, isLoading } = useCluster();

  const sorted = useMemo(() => {
    if (!clusters) return [];
    return [...clusters].sort((a, b) => a.name.localeCompare(b.name));
  }, [clusters]);

  const activeInfo = useMemo(
    () => sorted.find((c) => c.name === cluster) ?? null,
    [sorted, cluster],
  );

  if (isLoading && !clusters) {
    return (
      <span
        role="status"
        aria-label="Loading clusters"
        className={clsx(
          "inline-flex h-8 items-center gap-2 rounded-full border border-border bg-panel px-3 text-xs text-muted",
          className,
        )}
      >
        <StatusDot intent="neutral" hideLabel />
        <span>loading…</span>
      </span>
    );
  }

  if (!clusters || clusters.length === 0) {
    return (
      <Link
        to="/settings/clusters"
        search={{ cluster: undefined }}
        className={clsx(
          "inline-flex h-8 items-center gap-2 rounded-full border border-border bg-panel px-3 text-xs text-muted transition-colors hover:bg-hover",
          className,
        )}
      >
        <Settings className="h-3.5 w-3.5" />
        <span>Connect cluster</span>
      </Link>
    );
  }

  const reachable = activeInfo ? activeInfo.reachable : false;

  return (
    <SearchablePicker
      className={className}
      items={sorted}
      keys={["name"]}
      getKey={(c) => `${c.source}:${c.name}`}
      isSelected={(c) => c.name === cluster}
      onSelect={(c) => setCluster(c.name)}
      renderOption={(c, { selected, rangesFor }) => (
        <>
          <StatusDot reachable={c.reachable} label={c.reachable ? "reachable" : "unreachable"} />
          <span className="min-w-0 flex-1 truncate font-mono text-[12px] font-medium">
            <Highlight text={c.name} ranges={rangesFor("name")} />
          </span>
          <span className="text-[10px] text-muted">{brokersHint(c)}</span>
          {selected && <Check className="h-3.5 w-3.5 text-accent" aria-hidden />}
        </>
      )}
      renderTrigger={() => (
        <>
          <StatusDot reachable={reachable} pulsing={reachable} hideLabel />
          <span className="font-mono text-[12px] font-semibold">{activeInfo?.name ?? "-"}</span>
          {activeInfo && (
            <>
              <span className="text-muted" aria-hidden>
                ·
              </span>
              <span className="text-text">{brokersHint(activeInfo)}</span>
            </>
          )}
          <ChevronDown className="h-3.5 w-3.5 text-muted" aria-hidden />
        </>
      )}
      triggerLabel={`Cluster: ${activeInfo?.name ?? "-"}${activeInfo ? (reachable ? ", reachable" : ", unreachable") : ""}`}
      triggerClassName="inline-flex h-8 items-center gap-2 rounded-full border border-border bg-panel px-3 text-xs text-text transition-colors hover:bg-hover"
      popoverLabel="Select cluster"
      searchLabel="Filter clusters"
      searchPlaceholder="Filter clusters…"
      listLabel="Select cluster"
      emptyText="No clusters match."
      title="Switch cluster"
      renderFooter={(close) => (
        <Link
          to="/settings/clusters"
          search={{ cluster: cluster ?? undefined }}
          onClick={close}
          className="flex items-center gap-2 rounded-md px-2.5 py-2 text-xs text-muted transition-colors hover:bg-hover hover:text-text"
        >
          <Settings className="h-3.5 w-3.5" aria-hidden />
          <span>Manage clusters…</span>
        </Link>
      )}
    />
  );
}
