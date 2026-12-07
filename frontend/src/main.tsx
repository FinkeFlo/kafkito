import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createRouter } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { routeTree } from "./routeTree.gen";
import { AuthProvider } from "./auth/AuthProvider";
import { SessionExpiredError } from "./auth/api";
import { PasswordRequiredError } from "./lib/private-clusters";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // apiFetch's 401 path navigates to '/' and throws SessionExpiredError.
      // Without this guard TanStack Query retries the throw 3x, flooding the
      // app with auth-loss errors before the navigation kicks in.
      // A private cluster whose password this tab lacks fails the same way
      // until the user enters it; ClusterLayout asks for it.
      retry: (failureCount, error) =>
        !(error instanceof SessionExpiredError) &&
        !(error instanceof PasswordRequiredError) &&
        failureCount < 3,
    },
  },
});

const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Missing #root element");

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
