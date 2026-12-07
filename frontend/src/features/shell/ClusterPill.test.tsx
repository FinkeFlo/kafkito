import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ClusterListItem } from "@/lib/use-cluster";

type UseClusterReturn = {
  cluster: string | null;
  clusters: ClusterListItem[] | undefined;
  setCluster: (name: string) => void;
  isLoading: boolean;
};

let mockState: UseClusterReturn;

vi.mock("@/lib/use-cluster", () => ({
  useCluster: () => mockState,
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) => (
    <a href="/settings/clusters" onClick={onClick}>
      {children}
    </a>
  ),
}));

import { ClusterPill } from "./ClusterPill";

const loadedCluster: ClusterListItem = {
  name: "local",
  source: "shared",
  reachable: true,
  is_prod: false,
  tls: false,
  auth_type: "none",
  schema_registry: false,
};

describe("ClusterPill hook-order regression (React #310)", () => {
  // Reproduces the crash where a useEffect declared after the loading/no-cluster
  // early returns ran only once clusters arrived, changing the hook count between
  // renders ("Rendered more hooks than during the previous render") and tripping
  // the global error boundary on every cluster page.
  it("does not crash when transitioning from loading to a loaded cluster list", () => {
    mockState = {
      cluster: null,
      clusters: undefined,
      setCluster: vi.fn(),
      isLoading: true,
    };
    const { rerender } = render(<ClusterPill />);

    mockState = {
      cluster: "local",
      clusters: [loadedCluster],
      setCluster: vi.fn(),
      isLoading: false,
    };

    expect(() => rerender(<ClusterPill />)).not.toThrow();
  });
});

describe("ClusterPill reachability cue", () => {
  it.each([
    [true, "Cluster: local, reachable"],
    [false, "Cluster: local, unreachable"],
  ])("names the trigger with the reachability (reachable=%s)", (reachable, name) => {
    mockState = {
      cluster: "local",
      clusters: [{ ...loadedCluster, reachable }],
      setCluster: vi.fn(),
      isLoading: false,
    };
    const { getByRole } = render(<ClusterPill />);
    expect(getByRole("button", { name })).toBeInTheDocument();
  });
});

describe("ClusterPill switching", () => {
  it("switches to the cluster found by the search", async () => {
    const user = userEvent.setup();
    const setCluster = vi.fn();
    mockState = {
      cluster: "local",
      clusters: [loadedCluster, { ...loadedCluster, name: "staging-eu" }],
      setCluster,
      isLoading: false,
    };
    render(<ClusterPill />);

    await user.click(screen.getByRole("button", { name: "Cluster: local, reachable" }));
    await user.type(screen.getByRole("combobox", { name: "Filter clusters" }), "staging");
    await user.keyboard("{Enter}");
    expect(setCluster).toHaveBeenCalledWith("staging-eu");
  });
});
