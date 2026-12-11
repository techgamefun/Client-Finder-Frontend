import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebsiteNotesSection } from "./website-detail-page";

const apiMocks = vi.hoisted(() => ({
  updateWebsiteNotes: vi.fn(),
}));

vi.mock("@/lib/api", () => apiMocks);

function renderNotesSection(notes: string | null = null) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  const onSaved = vi.fn().mockResolvedValue(undefined);
  render(
    <QueryClientProvider client={queryClient}>
      <WebsiteNotesSection
        notes={notes}
        onSaved={onSaved}
        websiteId="website-id"
      />
    </QueryClientProvider>,
  );
  return { onSaved };
}

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("WebsiteNotesSection", () => {
  it("loads and saves rich text", async () => {
    apiMocks.updateWebsiteNotes.mockResolvedValue({
      notes: "<p><strong>Follow up next week.</strong></p>",
    });
    const { onSaved } = renderNotesSection(
      "<p><strong>Existing note</strong></p>",
    );

    const editor = screen.getByRole("textbox", {
      name: "Private website notes",
    });
    expect(editor).toHaveTextContent("Existing note");
    expect(editor.querySelector("strong")).toHaveTextContent("Existing note");
    fireEvent.click(screen.getByRole("button", { name: "Save notes" }));

    await waitFor(() => {
      expect(apiMocks.updateWebsiteNotes).toHaveBeenCalledWith(
        "website-id",
        "<p><strong>Existing note</strong></p>",
      );
    });
    expect(await screen.findByText("Website notes saved.")).toBeInTheDocument();
    expect(editor).toHaveTextContent("Follow up next week.");
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("clears a note and sends null", async () => {
    apiMocks.updateWebsiteNotes.mockResolvedValue({ notes: null });
    renderNotesSection("Existing note");

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.click(screen.getByRole("button", { name: "Save notes" }));

    await waitFor(() => {
      expect(apiMocks.updateWebsiteNotes).toHaveBeenCalledWith(
        "website-id",
        null,
      );
    });
  });

  it("keeps the draft and displays an error when saving fails", async () => {
    apiMocks.updateWebsiteNotes.mockRejectedValue(
      new Error("Notes could not be saved."),
    );
    renderNotesSection("<p>Unsaved draft</p>");

    const editor = screen.getByRole("textbox", {
      name: "Private website notes",
    });
    fireEvent.click(screen.getByRole("button", { name: "Save notes" }));

    expect(
      await screen.findByText(
        "Could not save website notes: Notes could not be saved.",
      ),
    ).toBeInTheDocument();
    expect(editor).toHaveTextContent("Unsaved draft");
  });
});
