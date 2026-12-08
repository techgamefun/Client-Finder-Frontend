import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CsvWebsiteImportPage } from "./csv-website-import-page";
import { WebsiteImportTrackerProvider } from "./website-import-tracker";

const apiMocks = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  getWebsiteCrawlImport: vi.fn(),
  getWebsiteCrawlJobs: vi.fn(),
  getWebsites: vi.fn(),
  startWebsiteCrawlImport: vi.fn(),
}));

vi.mock("@/lib/api", () => apiMocks);

function renderImportPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <WebsiteImportTrackerProvider>
        <CsvWebsiteImportPage />
      </WebsiteImportTrackerProvider>
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.getAuthSession.mockResolvedValue({
    user: { id: "test-user", is_platform_admin: false },
    organization_id: "test-organization",
  });
  apiMocks.getWebsiteCrawlImport.mockResolvedValue({});
  apiMocks.getWebsiteCrawlJobs.mockResolvedValue([]);
  apiMocks.getWebsites.mockResolvedValue([]);
  apiMocks.startWebsiteCrawlImport.mockResolvedValue({});
});

describe("CsvWebsiteImportPage", () => {
  it("accepts 100,000 rows and paginates the preview", async () => {
    const records = ["website_url"];
    for (let index = 0; index < 100_000; index += 1) {
      records.push(`site-${index}.example`);
    }
    const file = new File([], "websites.csv", { type: "text/csv" });
    Object.defineProperty(file, "size", { value: 100_000_000 });
    Object.defineProperty(file, "text", {
      value: async () => records.join("\n"),
    });

    renderImportPage();
    fireEvent.change(screen.getByLabelText("Choose a CSV file"), {
      target: { files: [file] },
    });

    expect(
      await screen.findByText("Showing 1–200 of 100000 rows"),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(201);

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(
      screen.getByText("Showing 201–400 of 100000 rows"),
    ).toBeInTheDocument();
  }, 30_000);

  it("rejects CSV files larger than 100 MB", async () => {
    const file = new File(["website_url"], "too-large.csv", {
      type: "text/csv",
    });
    Object.defineProperty(file, "size", { value: 100_000_001 });

    renderImportPage();
    fireEvent.change(screen.getByLabelText("Choose a CSV file"), {
      target: { files: [file] },
    });

    await waitFor(() => {
      expect(
        screen.getByText("CSV files must be 100 MB or smaller."),
      ).toBeInTheDocument();
    });
  });
});
