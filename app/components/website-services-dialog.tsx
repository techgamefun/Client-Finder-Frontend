"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Search } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import type {
  WebsiteRecord,
  WebsiteServiceDirection,
  WebsiteServiceInput,
  WebsiteServicePriceBasis,
} from "@/lib/api";
import { getWebsiteServiceTypes } from "@/lib/api";
import { currencyOptions } from "@/lib/currencies";

interface WebsiteServiceDraft {
  service_type: string;
  direction: WebsiteServiceDirection;
  amount: string;
  currency_code: string;
  price_basis: WebsiteServicePriceBasis | "";
}

interface WebsiteServicesDialogProps {
  website: WebsiteRecord;
  error: string | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (services: WebsiteServiceInput[]) => void;
}

const priceBasisOptions: {
  value: WebsiteServicePriceBasis;
  label: string;
}[] = [
  { value: "hourly", label: "Per hour" },
  { value: "per_project", label: "Per project" },
  { value: "monthly", label: "Per month" },
  { value: "yearly", label: "Per year" },
  { value: "per_unit", label: "Per unit" },
  { value: "one_time", label: "One-time" },
];

function createEmptyServiceDraft(): WebsiteServiceDraft {
  return {
    service_type: "",
    direction: "offers",
    amount: "",
    currency_code: "",
    price_basis: "",
  };
}

interface SearchOption {
  value: string;
  label: string;
}

interface SearchableSelectProps {
  id: string;
  labelId: string;
  label: string;
  value: string;
  options: SearchOption[];
  allowCustom?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}

function SearchableSelect({
  id,
  labelId,
  label,
  value,
  options,
  allowCustom = false,
  disabled = false,
  onChange,
}: SearchableSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuPosition, setMenuPosition] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);
  const listboxId = useId();
  const generatedTriggerId = useId();
  const triggerId = id || generatedTriggerId;
  const filteredOptions = options.filter((option) => {
    const query = searchValue.trim().toLowerCase();
    return (
      option.label.toLowerCase().includes(query) ||
      option.value.toLowerCase().includes(query)
    );
  });
  const exactMatch = options.some(
    (option) => option.value.toLowerCase() === searchValue.trim().toLowerCase(),
  );
  const customOption =
    allowCustom && searchValue.trim() && !exactMatch
      ? {
          value: searchValue.trim(),
          label: `Add “${searchValue.trim()}” as a new service type`,
        }
      : null;
  const menuOptions = customOption
    ? [...filteredOptions, customOption]
    : filteredOptions;
  const selectedOption = options.find((option) => option.value === value);
  const isMenuPositioned = menuPosition !== null;

  useEffect(() => {
    if (!isOpen) return;

    const dialog = triggerRef.current?.closest("dialog");
    setPortalTarget(dialog ?? document.body);
    const updateMenuPosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;

      const triggerBounds = trigger.getBoundingClientRect();
      const dialogBounds = dialog?.getBoundingClientRect();
      const topBound = Math.max(8, dialogBounds?.top ?? 0);
      const bottomBound = Math.min(
        window.innerHeight - 8,
        dialogBounds?.bottom ?? window.innerHeight,
      );
      const leftBound = dialogBounds?.left ?? 0;
      const rightBound = dialogBounds?.right ?? window.innerWidth;
      const spaceBelow = bottomBound - triggerBounds.bottom - 8;
      const spaceAbove = triggerBounds.top - topBound - 8;
      const opensAbove = spaceBelow < 260 && spaceAbove > spaceBelow;
      const availableSpace = opensAbove ? spaceAbove : spaceBelow;
      const maxHeight = Math.max(96, Math.min(320, availableSpace));
      const width = Math.min(
        triggerBounds.width,
        rightBound - leftBound - 24,
      );

      setMenuPosition({
        top: opensAbove
          ? Math.max(topBound + 8, triggerBounds.top - maxHeight - 8)
          : triggerBounds.bottom + 8,
        left: Math.max(
          leftBound + 12,
          Math.min(triggerBounds.left, rightBound - width - 12),
        ),
        width,
        maxHeight,
      });
    };
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !triggerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    updateMenuPosition();
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && isMenuPositioned) searchInputRef.current?.focus();
  }, [isMenuPositioned, isOpen]);

  function closeMenu(restoreFocus = false) {
    setIsOpen(false);
    setSearchValue("");
    if (restoreFocus) triggerRef.current?.focus();
  }

  function focusOption(index: number) {
    if (menuOptions.length === 0) return;
    const nextIndex = Math.max(0, Math.min(index, menuOptions.length - 1));
    setActiveIndex(nextIndex);
    optionRefs.current[nextIndex]?.focus();
  }

  function openMenu() {
    const selectedIndex = options.findIndex((option) => option.value === value);
    setSearchValue("");
    setActiveIndex(selectedIndex < 0 ? 0 : selectedIndex);
    setIsOpen(true);
  }

  function selectOption(option: SearchOption) {
    onChange(option.value);
    closeMenu(true);
  }

  function handleSearchKeyDown(
    event: ReactKeyboardEvent<HTMLInputElement>,
  ) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusOption(activeIndex);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusOption(
        activeIndex === 0 ? menuOptions.length - 1 : activeIndex - 1,
      );
    } else if (event.key === "Enter") {
      const option = menuOptions[activeIndex];
      if (option) {
        event.preventDefault();
        selectOption(option);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeMenu(true);
    }
  }

  function handleOptionKeyDown(
    event: ReactKeyboardEvent<HTMLDivElement>,
    index: number,
  ) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusOption((index + 1) % menuOptions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusOption(index === 0 ? menuOptions.length - 1 : index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusOption(menuOptions.length - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const option = menuOptions[index];
      if (option) selectOption(option);
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeMenu(true);
    } else if (event.key === "Tab") {
      closeMenu();
    }
  }

  const menu =
    isOpen && menuPosition && portalTarget
      ? createPortal(
          <div
            className="website-filter-select-popover"
            ref={menuRef}
            style={menuPosition}
          >
            <label className="website-filter-select-search">
              <Search aria-hidden="true" size={14} />
              <input
                aria-controls={listboxId}
                aria-label={`Search ${label} options`}
                autoComplete="off"
                onChange={(event) => {
                  setSearchValue(event.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder={`Search ${label.toLowerCase()}`}
                ref={searchInputRef}
                value={searchValue}
              />
            </label>
            <div
              aria-labelledby={triggerId}
              className="website-filter-select-options"
              id={listboxId}
              role="listbox"
            >
              {menuOptions.length > 0 ? (
                menuOptions.map((option, index) => (
                  <div
                    aria-selected={option.value === value}
                    className="website-filter-select-option"
                    key={option.value}
                    onClick={() => selectOption(option)}
                    onKeyDown={(event) => handleOptionKeyDown(event, index)}
                    onMouseMove={() => setActiveIndex(index)}
                    ref={(element) => {
                      optionRefs.current[index] = element;
                    }}
                    role="option"
                    tabIndex={activeIndex === index ? 0 : -1}
                  >
                    <span>{option.label}</span>
                    {option.value === value && (
                      <Check aria-hidden="true" size={15} />
                    )}
                  </div>
                ))
              ) : (
                <p className="website-filter-select-empty">No options found</p>
              )}
            </div>
          </div>,
          portalTarget,
        )
      : null;

  return (
    <div className="website-filter-select">
      <button
        aria-controls={listboxId}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-labelledby={labelId}
        className="website-filter-select-trigger"
        id={triggerId}
        onClick={() => {
          if (isOpen) closeMenu();
          else openMenu();
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            openMenu();
          }
        }}
        ref={triggerRef}
        type="button"
        disabled={disabled}
      >
        <span>
          {(selectedOption?.label ?? value) || `Select ${label.toLowerCase()}`}
        </span>
        <ChevronDown aria-hidden="true" size={15} />
      </button>
      {menu}
    </div>
  );
}

export function WebsiteServicesDialog({
  website,
  error,
  isSaving,
  onClose,
  onSave,
}: WebsiteServicesDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formId = useId();
  const [validationError, setValidationError] = useState<string | null>(null);
  const serviceTypesQuery = useQuery({
    queryKey: ["websites", "service-types"],
    queryFn: getWebsiteServiceTypes,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const serviceTypeOptions =
    serviceTypesQuery.data?.map((serviceType) => ({
      value: serviceType,
      label: serviceType,
    })) ?? [];
  const [drafts, setDrafts] = useState<WebsiteServiceDraft[]>(() => {
    const savedDrafts: WebsiteServiceDraft[] = website.services.map((service) => ({
      service_type: service.service_type,
      direction: service.direction,
      amount: service.amount ?? "",
      currency_code: service.currency_code ?? "",
      price_basis: service.price_basis ?? "",
    }));
    return savedDrafts.length ? savedDrafts : [createEmptyServiceDraft()];
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  function updateDraft(index: number, patch: Partial<WebsiteServiceDraft>) {
    setDrafts((current) =>
      current.map((draft, draftIndex) =>
        draftIndex === index ? { ...draft, ...patch } : draft,
      ),
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const enteredDrafts = drafts
      .map((draft, index) => ({ draft, index }))
      .filter(
        ({ draft }) =>
          draft.service_type.trim() ||
          draft.amount.trim() ||
          draft.currency_code.trim() ||
          draft.price_basis,
      );
    const missingService = enteredDrafts.find(
      ({ draft }) => !draft.service_type.trim(),
    );
    if (missingService) {
      setValidationError("Choose or enter a service type for every row.");
      document
        .getElementById(`${formId}-service-type-${missingService.index}`)
        ?.focus();
      return;
    }
    const missingCurrency = enteredDrafts.find(
      ({ draft }) => draft.amount.trim() && !draft.currency_code,
    );
    if (missingCurrency) {
      setValidationError("Choose a currency for every amount.");
      document
        .getElementById(`${formId}-currency-${missingCurrency.index}`)
        ?.focus();
      return;
    }
    setValidationError(null);
    const services: WebsiteServiceInput[] = enteredDrafts.map(({ draft }) => {
      const amount = draft.amount.trim();
      return {
        service_type: draft.service_type.trim(),
        direction: draft.direction,
        amount: amount || null,
        currency_code: amount
          ? draft.currency_code.trim().toUpperCase() || null
          : null,
        price_basis: amount ? draft.price_basis || null : null,
      };
    });
    onSave(services);
  }

  return (
    <dialog
      aria-labelledby="website-services-dialog-title"
      className="website-action-dialog website-services-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      ref={dialogRef}
    >
      <header className="panel-heading compact-heading">
        <div>
          <h2 id="website-services-dialog-title">Website services</h2>
          <p className="panel-subtitle">{website.domain}</p>
        </div>
        <button
          aria-label="Close service editor"
          className="icon-button"
          onClick={onClose}
          type="button"
        >
          ×
        </button>
      </header>

      <form className="website-services-form" onSubmit={submit}>
        {serviceTypesQuery.isError && (
          <p className="website-service-error" role="alert">
            Saved service types could not be loaded. You can still add a new
            type.
          </p>
        )}
        {drafts.map((draft, index) => (
          <div
            aria-label={`Service ${index + 1}`}
            className="website-service-edit-entry"
            key={index}
            role="group"
          >
            <div className="website-service-edit-heading">
              <strong>Service {index + 1}</strong>
              <button
                aria-label={`Remove service ${index + 1}`}
                className="text-button"
                disabled={isSaving}
                onClick={() =>
                  setDrafts((current) => {
                    const remaining = current.filter(
                      (_, draftIndex) => draftIndex !== index,
                    );
                    return remaining.length
                      ? remaining
                      : [createEmptyServiceDraft()];
                  })
                }
                type="button"
              >
                Remove
              </button>
            </div>
            <div className="website-service-edit-fields">
              <div className="website-service-edit-row website-service-main-fields">
                <div className="website-service-select-field">
                  <span id={`${formId}-service-type-label-${index}`}>
                    Service type
                  </span>
                  <SearchableSelect
                    allowCustom
                    disabled={isSaving}
                    id={`${formId}-service-type-${index}`}
                    label="Service type"
                    labelId={`${formId}-service-type-label-${index}`}
                    onChange={(service_type) => {
                      updateDraft(index, { service_type });
                      setValidationError(null);
                    }}
                    options={serviceTypeOptions}
                    value={draft.service_type}
                  />
                </div>
                <label>
                  Direction
                  <select
                    disabled={isSaving}
                    onChange={(event) =>
                      updateDraft(index, {
                        direction:
                          event.target.value === "seeks" ? "seeks" : "offers",
                      })
                    }
                    value={draft.direction}
                  >
                    <option value="offers">Offers</option>
                    <option value="seeks">Looking for</option>
                  </select>
                </label>
              </div>
              <div className="website-service-edit-row website-service-pricing-fields">
                <label>
                  Amount <span>(optional)</span>
                  <input
                    disabled={isSaving}
                    min={0}
                    onChange={(event) => {
                      const amount = event.target.value;
                      updateDraft(index, {
                        amount,
                        ...(amount
                          ? {}
                          : { currency_code: "", price_basis: "" }),
                      });
                      setValidationError(null);
                    }}
                    placeholder="0.00"
                    step="0.01"
                    type="number"
                    value={draft.amount}
                  />
                </label>
                <div className="website-service-select-field">
                  <span id={`${formId}-currency-label-${index}`}>Currency</span>
                  <SearchableSelect
                    disabled={isSaving || !draft.amount}
                    id={`${formId}-currency-${index}`}
                    label={`Currency for service ${index + 1}`}
                    labelId={`${formId}-currency-label-${index}`}
                    onChange={(currency_code) => {
                      updateDraft(index, { currency_code });
                      setValidationError(null);
                    }}
                    options={
                      draft.currency_code &&
                      !currencyOptions.some(
                        (option) => option.value === draft.currency_code,
                      )
                        ? [
                            {
                              value: draft.currency_code,
                              label: `${draft.currency_code} (saved code)`,
                            },
                            ...currencyOptions,
                          ]
                        : currencyOptions
                    }
                    value={draft.currency_code}
                  />
                </div>
                <label>
                  Price basis
                  <select
                    disabled={isSaving || !draft.amount}
                    onChange={(event) =>
                      updateDraft(index, {
                        price_basis:
                          priceBasisOptions.find(
                            (option) => option.value === event.target.value,
                          )?.value ?? "",
                      })
                    }
                    value={draft.price_basis}
                  >
                    <option value="">Not specified</option>
                    {priceBasisOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </div>
        ))}

        <button
          className="text-button website-service-add-button"
          disabled={isSaving || drafts.length >= 100}
          onClick={() =>
            setDrafts((current) => [...current, createEmptyServiceDraft()])
          }
          type="button"
        >
          Add another service
        </button>

        {error && (
          <p className="website-service-error" role="alert">
            Could not save services: {error}
          </p>
        )}
        {validationError && (
          <p className="website-service-error" role="alert">
            {validationError}
          </p>
        )}

        <div className="website-service-dialog-actions">
          <button
            className="button button-secondary"
            disabled={isSaving}
            onClick={onClose}
            type="button"
          >
            Cancel
          </button>
          <button
            className="button button-primary"
            disabled={isSaving}
            type="submit"
          >
            {isSaving ? "Saving…" : "Save services"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
