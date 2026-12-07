import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { EmailTemplateCanvas } from "./email-template-canvas";
import type { EmailTemplateInput } from "@/lib/api";
import type { EmailBuilderBlock } from "./email-template-editor-utils";

afterEach(() => cleanup());

function CanvasHarness({
  onBlocksChange,
  initialBlocks,
  onWriteWithAI,
}: {
  onBlocksChange?: (blocks: EmailBuilderBlock[]) => void;
  initialBlocks?: EmailBuilderBlock[];
  onWriteWithAI?: () => void;
}) {
  const [draft, setDraft] = useState<EmailTemplateInput>({
    name: "",
    subject: "",
    body_content: "",
  });
  const [blocks, setBlocks] = useState<EmailBuilderBlock[]>(
    initialBlocks ?? [
      { id: "text-1", type: "paragraph", text: "<p>Hi {{first_name}},</p>" },
    ],
  );
  return (
    <EmailTemplateCanvas
      blocks={blocks}
      draft={draft}
      isAdmin
      isDirty
      mode="visual"
      onBlocksChange={(nextBlocks) => {
        setBlocks(nextBlocks);
        onBlocksChange?.(nextBlocks);
      }}
      onDiscard={vi.fn()}
      onDraftChange={setDraft}
      onModeChange={vi.fn()}
      onParseHtml={() => true}
      onRetryDraftSave={vi.fn()}
      onSave={vi.fn()}
      onSelectedBlockChange={vi.fn()}
      onSendTest={vi.fn()}
      onWriteWithAI={onWriteWithAI ?? vi.fn()}
      saveError={null}
      savePending={false}
      saveStatus="saved"
      selectedBlockId="text-1"
      variables={[
        {
          path: "contact.first_name",
          placeholder: "{{first_name}}",
          label: "First name",
          description: "The contact's first name",
        },
      ]}
    />
  );
}

describe("EmailTemplateCanvas", () => {
  it("shows validation only after blur or save, and enables direct subject editing", async () => {
    const user = userEvent.setup();
    render(<CanvasHarness />);

    expect(screen.queryByText("Add a template name.")).not.toBeInTheDocument();
    const name = screen.getByPlaceholderText("Untitled template");
    await user.click(name);
    fireEvent.blur(name);
    expect(screen.getByText("Add a template name.")).toBeInTheDocument();

    const subject = screen.getByPlaceholderText("Add a subject line.");
    await user.type(subject, "Welcome");
    expect(subject).toHaveValue("Welcome");
  });

  it("shows subject validation on the subject input", async () => {
    const user = userEvent.setup();
    render(<CanvasHarness />);

    const subject = screen.getByPlaceholderText("Add a subject line.");
    await user.click(subject);
    fireEvent.blur(subject);

    expect(subject).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Add a subject line.")).toBeInTheDocument();
  });

  it("places the desktop draft status at the bottom of the email preview", () => {
    render(<CanvasHarness />);

    const status = screen.getByText("Draft saved", {
      selector: ".email-template-canvas-save-status",
    });
    expect(status.closest(".email-template-email-save-footer")).not.toBeNull();
  });

  it("adds and removes blocks through the canvas controls", () => {
    const onBlocksChange = vi.fn();
    render(<CanvasHarness onBlocksChange={onBlocksChange} />);

    const addButtons = screen.getAllByRole("button", { name: "Add block" });
    fireEvent.click(addButtons[addButtons.length - 1]);
    fireEvent.click(screen.getByRole("button", { name: "Text" }));

    expect(onBlocksChange).toHaveBeenCalled();
    const nextBlocks = onBlocksChange.mock.calls.at(-1)?.[0] as EmailBuilderBlock[];
    expect(nextBlocks).toHaveLength(2);

    fireEvent.click(
      screen.getAllByRole("button", { name: "Delete Text block" })[0],
    );
    expect(onBlocksChange).toHaveBeenCalled();
  });

  it("offers AI writing in the header and mobile save actions", async () => {
    const user = userEvent.setup();
    const onWriteWithAI = vi.fn();
    render(<CanvasHarness initialBlocks={[]} onWriteWithAI={onWriteWithAI} />);

    const aiButtons = screen.getAllByRole("button", { name: "Write with AI" });
    expect(aiButtons).toHaveLength(2);
    expect(aiButtons[0].closest(".email-template-canvas-header-actions")).not.toBeNull();
    expect(aiButtons[1].closest(".email-template-canvas-mobile-save-actions")).not.toBeNull();
    await user.click(aiButtons[0]);
    await user.click(aiButtons[1]);

    expect(onWriteWithAI).toHaveBeenCalledTimes(2);
  });

  it("does not show merge field display controls", () => {
    render(<CanvasHarness />);

    expect(screen.queryByText("Show sample data")).not.toBeInTheDocument();
    expect(screen.queryByText("Show raw fields")).not.toBeInTheDocument();
  });
});
