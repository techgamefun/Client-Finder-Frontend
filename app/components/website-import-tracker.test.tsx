import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthSession } from "@/lib/api";
import {
  useWebsiteImportTracker,
  WebsiteImportTrackerProvider,
} from "./website-import-tracker";

const apiMocks = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  getWebsiteCrawlImport: vi.fn(),
}));

vi.mock("@/lib/api", () => apiMocks);

function RegisterImportButton() {
  const sessionQuery = useQuery({
    queryKey: ["auth-session"],
    queryFn: getAuthSession,
  });
  const registerImport = useWebsiteImportTracker();

  return (
    <button
      disabled={!sessionQuery.data}
      onClick={() => registerImport("import-123")}
      type="button"
    >
      Start tracking
    </button>
  );
}

function renderTracker() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <WebsiteImportTrackerProvider>
        <RegisterImportButton />
      </WebsiteImportTrackerProvider>
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  apiMocks.getAuthSession.mockResolvedValue({
    user: { id: "user-123" },
    organization_id: "org-123",
  });
  apiMocks.getWebsiteCrawlImport.mockResolvedValue({
    id: "import-123",
    status: "processing",
    total_urls: 100,
    unique_url_count: 100,
    processed_url_count: 75,
    duplicate_count: 0,
    queued_count: 75,
    excluded_count: 0,
    excluded_details: [],
    error: null,
    created_at: "2026-12-08T10:00:00Z",
    updated_at: "2026-12-08T10:01:00Z",
    completed_at: null,
  });
});

describe("WebsiteImportTrackerProvider", () => {
  it("restores and keeps import progress visible when the page is remounted", async () => {
    sessionStorage.setItem(
      "prospectloop:website-imports:v1",
      JSON.stringify([
        {
          id: "import-123",
          userId: "user-123",
          organizationId: "org-123",
        },
      ]),
    );
    const firstRender = renderTracker();

    expect(await screen.findByText("75 / 100 processed")).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Start tracking" }),
      ).toBeEnabled();
    });
    fireEvent.click(screen.getByRole("button", { name: "Start tracking" }));
    expect(await screen.findByText("75 / 100 processed")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Minimize background imports" }),
    );
    expect(screen.getByText("75 / 100 processed")).toBeVisible();
    await waitFor(() => {
      expect(sessionStorage.getItem("prospectloop:website-imports:v1")).toContain(
        "import-123",
      );
    });

    firstRender.unmount();
    renderTracker();

    expect(await screen.findByText("75 / 100 processed")).toBeInTheDocument();
    expect(apiMocks.getWebsiteCrawlImport).toHaveBeenCalledWith("import-123");
  });
});
