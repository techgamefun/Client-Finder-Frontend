"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Search, X } from "lucide-react";
import type { EmailTemplateVariableMetadata } from "@/lib/api";
import { groupEmailVariables } from "./email-template-editor-utils";

export function EmailTemplateFieldPicker({
  variables,
  onSelect,
  onClose,
}: {
  variables: EmailTemplateVariableMetadata[];
  onSelect: (placeholder: string) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const groups = groupEmailVariables(variables, search);
  const items = groups.flatMap(({ items: groupItems }) => groupItems);

  useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    inputRef.current?.focus();
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closePicker();
    } else if (event.key === "ArrowDown" && items.length) {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % items.length);
    } else if (event.key === "ArrowUp" && items.length) {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + items.length) % items.length);
    } else if (event.key === "Enter" && items[activeIndex]) {
      event.preventDefault();
      onSelect(items[activeIndex].placeholder);
    }
  }

  function closePicker() {
    onClose();
    window.requestAnimationFrame(() => previousFocusRef.current?.focus());
  }

  function selectField(placeholder: string) {
    onSelect(placeholder);
    window.requestAnimationFrame(() => previousFocusRef.current?.focus());
  }

  return (
    <div
      aria-label="Insert a personalization field"
      className="template-field-picker"
      role="dialog"
    >
      <label className="template-field-picker-search">
        <Search aria-hidden="true" size={15} />
        <input
          aria-activedescendant={items[activeIndex] ? `merge-field-${activeIndex}` : undefined}
          aria-controls="merge-field-options"
          aria-label="Search fields"
          aria-expanded="true"
          onChange={(event) => {
            setSearch(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search fields"
          ref={inputRef}
          role="combobox"
          type="search"
          value={search}
        />
      </label>
      <div
        aria-label="Personalization fields"
        className="template-field-picker-options"
        id="merge-field-options"
        role="listbox"
      >
        {groups.length ? (
          groups.map(({ group, items: groupItems }) => (
            <section
              aria-label={group}
              className="template-field-picker-group"
              key={group}
              role="group"
            >
              <h4>{group}</h4>
              {groupItems.map((variable) => {
                const index = items.indexOf(variable);
                return (
                  <button
                    aria-selected={activeIndex === index}
                    className="template-field-picker-option"
                    id={`merge-field-${index}`}
                    key={variable.path}
                    onClick={() => selectField(variable.placeholder)}
                    onMouseDown={(event) => event.preventDefault()}
                    role="option"
                    type="button"
                  >
                    <span>{variable.label}</span>
                    <small>{variable.description}</small>
                  </button>
                );
              })}
            </section>
          ))
        ) : (
          <p className="template-field-picker-empty">No fields match your search.</p>
        )}
      </div>
      <button
        aria-label="Close field picker"
        className="template-field-picker-close"
        onClick={closePicker}
        type="button"
      >
        <X aria-hidden="true" size={14} />
      </button>
    </div>
  );
}
