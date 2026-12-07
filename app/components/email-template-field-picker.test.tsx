import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EmailTemplateFieldPicker } from "./email-template-field-picker";

const variables = [
  {
    path: "contact.first_name",
    placeholder: "{{ contact.first_name }}",
    label: "First name",
    description: "The contact's first name",
  },
  {
    path: "contact.last_name",
    placeholder: "{{ contact.last_name }}",
    label: "Last name",
    description: "The contact's last name",
  },
];

afterEach(() => cleanup());

describe("EmailTemplateFieldPicker", () => {
  it("searches fields and inserts the keyboard-selected option", async () => {
    const onSelect = vi.fn();
    render(
      <EmailTemplateFieldPicker
        onClose={vi.fn()}
        onSelect={onSelect}
        variables={variables}
      />,
    );

    const search = screen.getByRole("combobox", { name: "Search fields" });
    await userEvent.type(search, "name");
    fireEvent.keyDown(search, { key: "ArrowDown" });
    fireEvent.keyDown(search, { key: "Enter" });

    expect(onSelect).toHaveBeenCalledWith("{{ contact.last_name }}");
  });

  it("closes when Escape is pressed", async () => {
    const onClose = vi.fn();
    render(
      <EmailTemplateFieldPicker
        onClose={onClose}
        onSelect={vi.fn()}
        variables={variables}
      />,
    );

    await act(async () => {
      fireEvent.keyDown(screen.getByRole("combobox", { name: "Search fields" }), {
        key: "Escape",
      });
      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => resolve());
      });
    });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
