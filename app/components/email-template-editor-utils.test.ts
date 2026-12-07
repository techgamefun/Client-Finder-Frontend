import { describe, expect, it } from "vitest";
import {
  addEmailBuilderBlock,
  canSaveEmailTemplate,
  getEmailSampleValue,
  moveEmailBuilderBlock,
  normalizeEmailMergeToken,
  removeEmailBuilderBlock,
  reorderEmailBuilderBlock,
  renderEmailTemplateWithSampleData,
  type EmailBuilderBlock,
} from "./email-template-editor-utils";

const blocks: EmailBuilderBlock[] = [
  { id: "one", type: "paragraph", text: "First" },
  { id: "two", type: "paragraph", text: "Second" },
  { id: "three", type: "paragraph", text: "Third" },
];

describe("email template editor utilities", () => {
  it("adds and removes a block without changing the others", () => {
    const added = addEmailBuilderBlock(blocks, {
      id: "four",
      type: "paragraph",
      text: "Fourth",
    });

    expect(added.map((block) => block.id)).toEqual([
      "one",
      "two",
      "three",
      "four",
    ]);
    expect(removeEmailBuilderBlock(added, "two").map((block) => block.id)).toEqual([
      "one",
      "three",
      "four",
    ]);
  });

  it("moves a block by one position or directly to a drop target", () => {
    expect(moveEmailBuilderBlock(blocks, "three", -1).map((block) => block.id)).toEqual([
      "one",
      "three",
      "two",
    ]);
    expect(
      reorderEmailBuilderBlock(blocks, "three", "one").map((block) => block.id),
    ).toEqual(["three", "one", "two"]);
    expect(reorderEmailBuilderBlock(blocks, "missing", "one")).toBe(blocks);
  });

  it("keeps Save disabled until the required fields and block values are valid", () => {
    const completeDraft = {
      name: "Welcome",
      subject: "Hello {{ contact.first_name }}",
      body_content: "<p>Message</p>",
    };

    expect(
      canSaveEmailTemplate(
        { ...completeDraft, name: "" },
        true,
        false,
        false,
      ),
    ).toBe(false);
    expect(
      canSaveEmailTemplate(
        { ...completeDraft, subject: "" },
        true,
        false,
        false,
      ),
    ).toBe(false);
    expect(
      canSaveEmailTemplate(
        { ...completeDraft, body_content: "" },
        true,
        false,
        false,
      ),
    ).toBe(false);
    expect(canSaveEmailTemplate(completeDraft, true, true, false)).toBe(false);
    expect(canSaveEmailTemplate(completeDraft, true, false, false)).toBe(true);
  });

  it("renders merge fields with sample contact data", () => {
    expect(
      renderEmailTemplateWithSampleData(
        'Hi {{ contact.first_name | default("there") }},',
      ),
    ).toBe("Hi Priya,");
    expect(
      renderEmailTemplateWithSampleData(
        "Hi {{ contact.first_name }}!",
        "jordan",
      ),
    ).toBe("Hi Jordan!");
  });

  it("normalizes merge fields to raw tokens and never emits sample values", () => {
    expect(
      normalizeEmailMergeToken('{{ contact.first_name | default("there") }}'),
    ).toBe("{{first_name}}");
    expect(getEmailSampleValue("contact.first_name", "priya")).toBe("Priya");
    expect(getEmailSampleValue("contact.first_name", "jordan")).toBe("Jordan");
  });
});
