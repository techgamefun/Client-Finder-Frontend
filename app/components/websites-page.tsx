"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  Columns3,
  MoreVertical,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  addExcludedDomainsBatch,
  createWebsiteGroup,
  deleteWebsiteGroup,
  fetchMissingWebsiteAhrefsDomainRatings,
  fetchMissingWebsiteHypeStatProfiles,
  fetchMissingWebsitePageSpeedScans,
  getAuthSession,
  getWebsiteEnrichmentCounts,
  getWebsiteRegistryFacets,
  getWebsiteRegistryPage,
  getWebsiteRegistryStats,
  getWebsiteGroups,
  crawlWebsite,
  reclassifyWebsite,
  reclassifyUnclassifiedWebsites,
  PENDING_CAMPAIGN_AUDIENCE_KEY,
  replaceWebsiteServices,
  updateWebsiteGroup,
  updateWebsiteGroupMembers,
  updateWebsite,
  updateWebsitesStatus,
  websiteRegistryPageQueryKey,
} from "@/lib/api";
import type {
  ExcludedDomainInput,
  ContentRating,
  ContentTag,
  PageSpeedScanSummary,
  WebsiteRecord,
  WebsiteGroupAction,
  WebsiteBulkEnrichmentResult,
  WebsitePageType,
  WebsiteRegistryPage,
  WebsiteRegistryPageParams,
  WebsiteRegistrySortKey,
  WebsiteRegistryColumnId,
  WebsiteServiceDirection,
  WebsiteServiceInput,
  WebsiteStatus,
  WebsiteUpdateInput,
} from "@/lib/api";
import { formatSiteType } from "@/lib/site-type";
import { currencyOptions } from "@/lib/currencies";
import { CrawlWebsiteDialog } from "./crawler-page";
import { WebsiteServicesDialog } from "./website-services-dialog";
import { useToast } from "./toast-provider";
import { PageLoading } from "./page-loading";
import { useUserPreferences } from "@/lib/user-preferences";

type RegistryPageParam = {
  cursor?: string;
  offset: number;
};

const pageTypes: WebsitePageType[] = [
  "business_site",
  "business_listing",
  "article",
  "blog",
  "news",
  "ecommerce",
  "social_media",
  "cms",
  "software_tool",
  "documentation",
  "forum",
  "media",
  "other",
];
const contentRatings: ContentRating[] = [
  "ALL_AGES",
  "13_PLUS",
  "18_PLUS",
  "UNKNOWN",
];
const contentTags: ContentTag[] = [
  "nudity",
  "sexual_content",
  "explicit_sexual_content",
  "violence",
  "graphic_violence",
  "profanity",
  "hate_speech",
  "harassment",
  "gambling",
  "drug_use",
  "alcohol",
  "tobacco",
  "weapons",
  "self_harm",
  "dangerous_activity",
  "terrorism",
  "financial_risk",
  "scam_or_fraud",
];
const websiteColumnGroups: {
  label: string;
  columns: { id: WebsiteRegistryColumnId; label: string }[];
}[] = [
  {
    label: "Website details",
    columns: [
      { id: "outreach_from", label: "Outreach from" },
      { id: "keywords", label: "Keywords" },
      { id: "website_type", label: "Website type" },
      { id: "content_rating", label: "Content rating" },
      { id: "content_tags", label: "Content tags" },
      { id: "site_topic", label: "Site topic" },
      { id: "service", label: "Service" },
      { id: "service_price", label: "Price" },
      { id: "language", label: "Language" },
      { id: "crawled_at", label: "Crawled at" },
    ],
  },
  {
    label: "HypeStat",
    columns: [
      { id: "hypestat_monthly_visits", label: "Monthly visits" },
      { id: "hypestat_referring_domains", label: "Referring domains" },
      { id: "hypestat_global_rank", label: "Global rank" },
      { id: "hypestat_country", label: "Country" },
      { id: "hypestat_backlink_countries", label: "Backlinks by country" },
      { id: "hypestat_audience_countries", label: "Audience countries" },
    ],
  },
  {
    label: "Ahrefs",
    columns: [{ id: "ahrefs_domain_rating", label: "Domain Rating (DR)" }],
  },
  {
    label: "PageSpeed",
    columns: [
      { id: "pagespeed_desktop_performance", label: "Desktop performance" },
      { id: "pagespeed_desktop_accessibility", label: "Desktop accessibility" },
      {
        id: "pagespeed_desktop_best_practices",
        label: "Desktop best practices",
      },
      { id: "pagespeed_desktop_seo", label: "Desktop SEO" },
      { id: "pagespeed_mobile_performance", label: "Mobile performance" },
      { id: "pagespeed_mobile_accessibility", label: "Mobile accessibility" },
      {
        id: "pagespeed_mobile_best_practices",
        label: "Mobile best practices",
      },
      { id: "pagespeed_mobile_seo", label: "Mobile SEO" },
    ],
  },
];
const allWebsiteColumns = websiteColumnGroups.flatMap((group) =>
  group.columns.map(({ id }) => id),
);
const defaultVisibleWebsiteColumns: WebsiteRegistryColumnId[] = [
  "outreach_from",
  "keywords",
  "website_type",
  "content_rating",
  "content_tags",
  "site_topic",
  "service",
  "service_price",
  "crawled_at",
];
const websiteStatuses: WebsiteStatus[] = [
  "new",
  "checked",
  "qualified",
  "contacted",
  "converted",
  "disqualified",
  "needs_review",
];
const EXCLUDED_DOMAIN_BATCH_SIZE = 1000;
const pageSpeedSortOptions: {
  key: Extract<WebsiteRegistryColumnId, `pagespeed_${string}`>;
  label: string;
}[] = [
  { key: "pagespeed_desktop_performance", label: "Desktop performance" },
  { key: "pagespeed_desktop_accessibility", label: "Desktop accessibility" },
  {
    key: "pagespeed_desktop_best_practices",
    label: "Desktop best practices",
  },
  { key: "pagespeed_desktop_seo", label: "Desktop SEO" },
  { key: "pagespeed_mobile_performance", label: "Mobile performance" },
  { key: "pagespeed_mobile_accessibility", label: "Mobile accessibility" },
  { key: "pagespeed_mobile_best_practices", label: "Mobile best practices" },
  { key: "pagespeed_mobile_seo", label: "Mobile SEO" },
];
const websiteSortOptions: { key: WebsiteRegistrySortKey; label: string }[] = [
  { key: "website", label: "Website" },
  { key: "tld_domain", label: "Top-Level Domain" },
  { key: "emails", label: "Emails" },
  { key: "keywords", label: "Keywords" },
  { key: "website_type", label: "Website type" },
  { key: "content_rating", label: "Content rating" },
  { key: "content_tags", label: "Content tags" },
  { key: "site_topic", label: "Site topic" },
  { key: "service", label: "Service" },
  { key: "service_price", label: "Price" },
  { key: "ahrefs_domain_rating", label: "Domain Rating (DR)" },
  ...pageSpeedSortOptions,
  { key: "hypestat_monthly_visits", label: "Monthly visits" },
  { key: "hypestat_referring_domains", label: "Referring domains" },
  { key: "hypestat_global_rank", label: "Global rank" },
  { key: "hypestat_country", label: "Country" },
  { key: "hypestat_backlink_countries", label: "Backlink countries" },
  { key: "hypestat_audience_countries", label: "Audience countries" },
  { key: "language", label: "Language" },
  { key: "crawled_at", label: "Crawled at" },
];

function formatRelativeCrawlTime(timestamp: number, now: number): string {
  const differenceSeconds = (timestamp - now) / 1000;
  const absoluteSeconds = Math.abs(differenceSeconds);
  if (absoluteSeconds < 45) {
    return differenceSeconds > 0 ? "In a moment" : "Just now";
  }

  const [unit, secondsPerUnit]: [
    Intl.RelativeTimeFormatUnit,
    number,
  ] =
    absoluteSeconds < 60 * 60
      ? ["minute", 60]
      : absoluteSeconds < 60 * 60 * 24
        ? ["hour", 60 * 60]
        : absoluteSeconds < 60 * 60 * 24 * 7
          ? ["day", 60 * 60 * 24]
          : absoluteSeconds < 60 * 60 * 24 * 30
            ? ["week", 60 * 60 * 24 * 7]
            : absoluteSeconds < 60 * 60 * 24 * 365
              ? ["month", 60 * 60 * 24 * 30]
              : ["year", 60 * 60 * 24 * 365];

  return new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(
    Math.round(differenceSeconds / secondsPerUnit),
    unit,
  );
}

function CrawledAtCell({ value }: { value: string | null }) {
  const [now, setNow] = useState<number | null>(null);
  const timestamp = value ? Date.parse(value) : Number.NaN;

  useEffect(() => {
    if (!Number.isFinite(timestamp)) return;

    const updateNow = () => setNow(Date.now());
    updateNow();
    const intervalId = window.setInterval(updateNow, 60_000);
    return () => window.clearInterval(intervalId);
  }, [timestamp]);

  if (!value) return <>—</>;

  if (!Number.isFinite(timestamp)) return <time dateTime={value}>{value}</time>;

  const date = new Date(timestamp);
  const absoluteDate =
    now === null
      ? new Intl.DateTimeFormat("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          timeZone: "UTC",
        }).format(date)
      : new Intl.DateTimeFormat(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(date);

  return (
    <time dateTime={date.toISOString()} title={absoluteDate}>
      {now === null ? absoluteDate : formatRelativeCrawlTime(timestamp, now)}
    </time>
  );
}

const pageSpeedCategories: {
  key: NonNullable<WebsiteRegistryPageParams["pagespeed_category"]>;
  label: string;
}[] = [
  { key: "performance", label: "Performance" },
  { key: "accessibility", label: "Accessibility" },
  { key: "best-practices", label: "Best practices" },
  { key: "seo", label: "SEO" },
];

type WebsiteFilterDraft = {
  pageType: string;
  contentRating: ContentRating | "all";
  contentTag: ContentTag | "all";
  statusFilter: WebsiteStatus | "all";
  category: string;
  discoverySource: string;
  tldDomain: string;
  minimumMonthlyVisits: string;
  minimumReferringDomains: string;
  maximumGlobalRank: string;
  minimumAhrefsDomainRating: string;
  maximumAhrefsDomainRating: string;
  pageSpeedStrategy: PageSpeedScanSummary["strategy"];
  pageSpeedCategory: NonNullable<
    WebsiteRegistryPageParams["pagespeed_category"]
  >;
  minimumPageSpeedScore: string;
  maximumPageSpeedScore: string;
  hypestatCountry: string;
  backlinkCountry: string;
  audienceCountry: string;
  serviceType: string;
  serviceDirection: WebsiteServiceDirection | "all";
  serviceCurrency: string;
  minimumServicePrice: string;
  maximumServicePrice: string;
};

const defaultWebsiteFilterDraft: WebsiteFilterDraft = {
  pageType: "all",
  contentRating: "all",
  contentTag: "all",
  statusFilter: "all",
  category: "all",
  discoverySource: "all",
  tldDomain: "all",
  minimumMonthlyVisits: "",
  minimumReferringDomains: "",
  maximumGlobalRank: "",
  minimumAhrefsDomainRating: "",
  maximumAhrefsDomainRating: "",
  pageSpeedStrategy: "desktop",
  pageSpeedCategory: "performance",
  minimumPageSpeedScore: "",
  maximumPageSpeedScore: "",
  hypestatCountry: "all",
  backlinkCountry: "all",
  audienceCountry: "all",
  serviceType: "",
  serviceDirection: "all",
  serviceCurrency: "all",
  minimumServicePrice: "",
  maximumServicePrice: "",
};

const serviceDirectionFilterOptions = [
  { value: "all", label: "Any direction" },
  { value: "offers", label: "Offers" },
  { value: "seeks", label: "Seeking" },
];
const serviceCurrencyFilterOptions = [
  { value: "all", label: "Any currency" },
  ...currencyOptions,
];

function numericFilter(value: string): number | null {
  const parsed = Number(value);
  return value.trim() && Number.isFinite(parsed) ? parsed : null;
}

function WebsiteFilterRangeField({
  description,
  label,
  maximumLabel,
  maximumValue,
  minimumLabel,
  minimumValue,
  onMaximumChange,
  onMinimumChange,
}: {
  description: string;
  label: string;
  maximumLabel: string;
  maximumValue: string;
  minimumLabel: string;
  minimumValue: string;
  onMaximumChange(value: string): void;
  onMinimumChange(value: string): void;
}) {
  const parsedMinimum = numericFilter(minimumValue);
  const parsedMaximum = numericFilter(maximumValue);
  const minimum = Math.max(0, Math.min(100, parsedMinimum ?? 0));
  const maximum = Math.max(0, Math.min(100, parsedMaximum ?? 100));
  const lowerBound = Math.min(minimum, maximum);
  const upperBound = Math.max(minimum, maximum);
  const hasValue = Boolean(minimumValue || maximumValue);

  function changeMinimum(value: string) {
    if (!value) {
      onMinimumChange("");
      return;
    }

    const nextMinimum = Math.max(0, Math.min(100, Number(value)));
    onMinimumChange(String(nextMinimum));
    if (parsedMaximum !== null && nextMinimum > parsedMaximum) {
      onMaximumChange(String(nextMinimum));
    }
  }

  function changeMaximum(value: string) {
    if (!value) {
      onMaximumChange("");
      return;
    }

    const nextMaximum = Math.max(0, Math.min(100, Number(value)));
    onMaximumChange(String(nextMaximum));
    if (parsedMinimum !== null && nextMaximum < parsedMinimum) {
      onMinimumChange(String(nextMaximum));
    }
  }

  return (
    <div className="website-filter-field website-filter-range-field">
      <span className="website-filter-field-label">{label}</span>
      <div className="website-filter-range-values">
        <label>
          <span className="sr-only">{minimumLabel}</span>
          <input
            aria-label={minimumLabel}
            max="100"
            min="0"
            onChange={(event) => changeMinimum(event.target.value)}
            placeholder="Min"
            type="number"
            value={minimumValue}
          />
        </label>
        <span aria-hidden="true" className="website-filter-range-to">
          to
        </span>
        <label>
          <span className="sr-only">{maximumLabel}</span>
          <input
            aria-label={maximumLabel}
            max="100"
            min="0"
            onChange={(event) => changeMaximum(event.target.value)}
            placeholder="Max"
            type="number"
            value={maximumValue}
          />
        </label>
      </div>
      <div
        className={`website-filter-range-slider${hasValue ? " is-active" : ""}`}
      >
        <div className="website-filter-range-track">
          <span
            className="website-filter-range-fill"
            style={{
              left: `${lowerBound}%`,
              width: `${upperBound - lowerBound}%`,
            }}
          />
        </div>
        <input
          aria-label={minimumLabel}
          max={upperBound}
          min="0"
          onChange={(event) => changeMinimum(event.target.value)}
          type="range"
          value={lowerBound}
        />
        <input
          aria-label={maximumLabel}
          max="100"
          min={lowerBound}
          onChange={(event) => changeMaximum(event.target.value)}
          type="range"
          value={upperBound}
        />
      </div>
      <span className="website-filter-help">{description}</span>
    </div>
  );
}

type WebsiteFilterSelectOption = {
  value: string;
  label: string;
};

function WebsiteFilterSelect({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  onChange(value: string): void;
  options: WebsiteFilterSelectOption[];
  value: string;
}) {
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
  const triggerId = useId();
  const searchable = options.length >= 8;
  const isMenuPositioned = menuPosition !== null;
  const filteredOptions = options.filter((option) =>
    option.label.toLowerCase().includes(searchValue.trim().toLowerCase()),
  );
  const selectedOption = options.find((option) => option.value === value);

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
      const isMobileSortControl =
        triggerRef.current?.closest(".website-mobile-sort-control") !== null;
      const spaceBelow = bottomBound - triggerBounds.bottom - 8;
      const spaceAbove = triggerBounds.top - topBound - 8;
      const opensAbove = spaceBelow < 260 && spaceAbove > spaceBelow;
      const availableSpace = opensAbove ? spaceAbove : spaceBelow;
      const maxHeight = Math.max(96, Math.min(320, availableSpace));
      const width = isMobileSortControl
        ? Math.min(240, rightBound - leftBound - 24)
        : Math.min(triggerBounds.width, rightBound - leftBound - 24);

      setMenuPosition({
        top: opensAbove
          ? Math.max(topBound + 8, triggerBounds.top - maxHeight - 8)
          : triggerBounds.bottom + 8,
        left: isMobileSortControl
          ? Math.max(leftBound + 12, rightBound - width - 12)
          : Math.max(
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
    const closeWithDialog = () => setIsOpen(false);

    updateMenuPosition();
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    dialog?.addEventListener("close", closeWithDialog);
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      dialog?.removeEventListener("close", closeWithDialog);
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isMenuPositioned) return;
    if (searchable) {
      searchInputRef.current?.focus();
    }
  }, [isMenuPositioned, isOpen, searchable]);

  useEffect(() => {
    if (!isOpen || !isMenuPositioned || searchable) return;
    optionRefs.current[activeIndex]?.focus();
  }, [activeIndex, isMenuPositioned, isOpen, searchable]);

  function closeMenu(restoreFocus = false) {
    setIsOpen(false);
    setSearchValue("");
    if (restoreFocus) triggerRef.current?.focus();
  }

  function focusOption(index: number) {
    if (filteredOptions.length === 0) return;
    const nextIndex = Math.max(0, Math.min(index, filteredOptions.length - 1));
    setActiveIndex(nextIndex);
    optionRefs.current[nextIndex]?.focus();
  }

  function openMenu() {
    const selectedIndex = options.findIndex(
      (option) => option.value === value,
    );
    const initialIndex = selectedIndex < 0 ? 0 : selectedIndex;
    setSearchValue("");
    setActiveIndex(initialIndex);
    setIsOpen(true);
  }

  function selectOption(option: WebsiteFilterSelectOption) {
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
        activeIndex === 0 ? filteredOptions.length - 1 : activeIndex - 1,
      );
    } else if (event.key === "Enter") {
      const option = filteredOptions[activeIndex];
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
      focusOption((index + 1) % filteredOptions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusOption(
        index === 0 ? filteredOptions.length - 1 : index - 1,
      );
    } else if (event.key === "Home") {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusOption(filteredOptions.length - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const option = filteredOptions[index];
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
            {searchable && (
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
                  placeholder="Search options"
                  ref={searchInputRef}
                  value={searchValue}
                />
              </label>
            )}
            <div
              aria-labelledby={triggerId}
              className="website-filter-select-options"
              id={listboxId}
              role="listbox"
            >
              {filteredOptions.length > 0 ? (
                filteredOptions.map((option, index) => (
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
        aria-label={label}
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
      >
        <span>{selectedOption?.label ?? "Select an option"}</span>
        <ChevronDown aria-hidden="true" size={15} />
      </button>
      {menu}
    </div>
  );
}

function enrichmentQueueMessage(
  result: WebsiteBulkEnrichmentResult,
  itemLabel: string,
): string {
  if (result.missing_website_count === 0) {
    return `No missing ${itemLabel} found among ${result.website_count} websites.`;
  }
  const missing = `${result.missing_website_count} website${result.missing_website_count === 1 ? "" : "s"} missing ${itemLabel}`;
  if (result.queued_job_count === 0) {
    if (result.in_progress_job_count > 0) {
      const active = `${result.in_progress_job_count} ${itemLabel} ${result.in_progress_job_count === 1 ? "job is" : "jobs are"} already queued or running`;
      return `${missing}; ${active}.`;
    }
    return `${missing}; no new jobs were queued.`;
  }

  const messages: string[] = [];
  const queued = `${result.queued_website_count} website${result.queued_website_count === 1 ? "" : "s"}`;
  const jobs = `${result.queued_job_count} ${itemLabel} ${result.queued_job_count === 1 ? "job" : "jobs"}`;
  messages.push(`Queued ${queued} (${jobs})`);
  if (result.in_progress_job_count > 0) {
    const inProgress = `${result.in_progress_job_count} ${itemLabel} ${result.in_progress_job_count === 1 ? "job is" : "jobs are"} already queued or running`;
    messages.push(inProgress);
  }
  const completeWebsiteCount =
    result.website_count - result.missing_website_count;
  if (completeWebsiteCount > 0) {
    messages.push(
      `${completeWebsiteCount} website${completeWebsiteCount === 1 ? "" : "s"} already complete`,
    );
  }
  return `${messages.join("; ")}.`;
}

function formatMissingCount(count: number, item: string): string {
  return `${count} ${item}${count === 1 ? "" : "s"} missing`;
}

async function addExcludedDomainsInBatches(
  websites: WebsiteRecord[],
): Promise<{ createdCount: number; updatedCount: number; totalCount: number }> {
  const seenDomains = new Set<string>();
  const exclusions: ExcludedDomainInput[] = [];
  for (const website of websites) {
    const domain = website.domain.trim();
    const normalizedDomain = domain.toLowerCase();
    if (!normalizedDomain || seenDomains.has(normalizedDomain)) continue;
    seenDomains.add(normalizedDomain);
    exclusions.push({ domain, reason: "Manual Exclusion" });
  }
  if (exclusions.length === 0) {
    throw new Error("No selected websites are available to exclude.");
  }

  let createdCount = 0;
  let updatedCount = 0;
  for (
    let start = 0;
    start < exclusions.length;
    start += EXCLUDED_DOMAIN_BATCH_SIZE
  ) {
    const batch = exclusions.slice(start, start + EXCLUDED_DOMAIN_BATCH_SIZE);
    try {
      const result = await addExcludedDomainsBatch(batch);
      createdCount += result.created_count;
      updatedCount += result.updated_count;
    } catch (error) {
      const processedCount = createdCount + updatedCount;
      if (processedCount > 0) {
        const detail =
          error instanceof Error ? error.message : "The request failed.";
        throw new Error(
          `Excluded ${processedCount} of ${exclusions.length} domains before the next batch failed: ${detail}`,
        );
      }
      throw error;
    }
  }

  return {
    createdCount,
    updatedCount,
    totalCount: exclusions.length,
  };
}

type WebsiteSortKey = WebsiteRegistrySortKey;

type WebsiteSort = {
  key: WebsiteSortKey;
  direction: "ascending" | "descending";
};

function SortableHeader({
  label,
  sortKey,
  sort,
  onSort,
  column,
}: {
  label: string;
  sortKey: WebsiteSortKey;
  sort: WebsiteSort | null;
  onSort: (key: WebsiteSortKey) => void;
  column?: WebsiteRegistryColumnId;
}) {
  const isActive = sort?.key === sortKey;
  const nextDirection =
    isActive && sort.direction === "ascending" ? "descending" : "ascending";
  return (
    <th aria-sort={isActive ? sort.direction : "none"} data-column={column}>
      <button
        aria-label={`Sort by ${label}, ${nextDirection}`}
        className="website-sort-button"
        onClick={() => onSort(sortKey)}
        type="button"
      >
        {label}
        <span aria-hidden="true" className="website-sort-indicator">
          {isActive ? (sort.direction === "ascending" ? "↑" : "↓") : "↕"}
        </span>
      </button>
    </th>
  );
}

function PageSpeedScoreCell({
  label,
  category,
  scan,
  column,
}: {
  label: string;
  category: string;
  scan: PageSpeedScanSummary | null;
  column: WebsiteRegistryColumnId;
}) {
  const score = scan?.category_scores[category] ?? null;
  const scoreTone =
    score === null
      ? "unknown"
      : score >= 90
        ? "good"
        : score >= 50
          ? "needs-work"
          : "poor";
  const scannedDate = scan
    ? new Date(scan.scanned_at).toLocaleDateString(undefined, {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : null;
  return (
    <td
      className="website-pagespeed-score-cell"
      data-column={column}
      data-has-value={score !== null}
      data-label={label}
    >
      <span
        aria-label={
          score === null ? `${label}: not reported` : `${label}: ${score} / 100`
        }
        className={`website-pagespeed-table-score is-${scoreTone}`}
        title={
          score === null
            ? `${label}: not reported`
            : `${label}: ${score} / 100`
        }
      >
        {score ?? "—"}
      </span>
      {category === "performance" && scannedDate && (
        <small>{scannedDate}</small>
      )}
    </td>
  );
}

function snapWebsiteTableToColumn(element: HTMLDivElement) {
  const containerLeft = element.getBoundingClientRect().left;
  const frozenColumn = element.querySelector<HTMLTableCellElement>(
    "thead th:nth-child(2)",
  );
  if (!frozenColumn) return;

  const frozenWidth = frozenColumn.getBoundingClientRect().right - containerLeft;
  const currentScroll = element.scrollLeft;
  const maxScroll = element.scrollWidth - element.clientWidth;
  const targets = Array.from(
    element.querySelectorAll<HTMLTableCellElement>(
      "thead th:nth-child(n + 3)",
    ),
  ).map((cell) => {
    const columnLeft =
      cell.getBoundingClientRect().left - containerLeft + currentScroll;
    return Math.max(0, Math.min(maxScroll, columnLeft - frozenWidth));
  });
  const nearestTarget = targets.reduce(
    (nearest, target) =>
      Math.abs(target - currentScroll) < Math.abs(nearest - currentScroll)
        ? target
        : nearest,
    0,
  );

  if (Math.abs(nearestTarget - currentScroll) > 1) {
    element.scrollTo({ left: nearestTarget, behavior: "smooth" });
  }
}

export function WebsitesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const shouldOpenCrawlDialog = searchParams.get("crawl") === "1";
  const queryClient = useQueryClient();
  const showToast = useToast();
  const authSessionQuery = useQuery({
    queryKey: ["auth-session"],
    queryFn: getAuthSession,
    retry: false,
  });
  const userPreferences = useUserPreferences(authSessionQuery.data?.user.id);
  const saveUserPreferences = userPreferences.save;
  const visibleWebsiteColumns =
    userPreferences.data?.websites?.visible_columns ??
    defaultVisibleWebsiteColumns;
  useEffect(() => {
    if (!userPreferences.isError) return;
    showToast({
      type: "error",
      title: "Could not load website table preferences",
      message: userPreferences.error.message,
    });
  }, [
    showToast,
    userPreferences.error,
    userPreferences.isError,
  ]);
  const websiteScrollTimerRef = useRef<number | null>(null);
  const selectFilteredRef = useRef<HTMLInputElement>(null);
  const websiteGroupDialogRef = useRef<HTMLDialogElement>(null);
  const bulkActionDialogRef = useRef<HTMLDialogElement>(null);
  const websiteFiltersDialogRef = useRef<HTMLDialogElement>(null);
  const enrichmentDialogRef = useRef<HTMLDialogElement>(null);
  const [enrichmentMenuOpen, setEnrichmentMenuOpen] = useState(false);
  const [crawlDialogOpen, setCrawlDialogOpen] = useState(false);
  const [websiteGroupMode, setWebsiteGroupMode] = useState<
    "existing" | "create"
  >("create");
  const [websiteGroupAction, setWebsiteGroupAction] =
    useState<WebsiteGroupAction>("add");
  const [selectedWebsiteGroupId, setSelectedWebsiteGroupId] = useState("");
  const [newWebsiteGroupName, setNewWebsiteGroupName] = useState("");
  const [editingWebsiteGroupName, setEditingWebsiteGroupName] = useState(false);
  const [websiteGroupNameDraft, setWebsiteGroupNameDraft] = useState("");
  const [pendingBulkAction, setPendingBulkAction] = useState<
    "status" | "exclude" | null
  >(null);
  const [pendingSingleExclude, setPendingSingleExclude] =
    useState<WebsiteRecord | null>(null);
  const [serviceEditorWebsite, setServiceEditorWebsite] =
    useState<WebsiteRecord | null>(null);
  const [selectedWebsiteRecords, setSelectedWebsiteRecords] = useState<
    Map<string, WebsiteRecord>
  >(
    new Map(),
  );
  const [bulkStatus, setBulkStatus] = useState<WebsiteStatus | "">("");
  const [expandedPhoneWebsiteIds, setExpandedPhoneWebsiteIds] = useState<
    Set<string>
  >(() => new Set());
  const [expandedEmailWebsiteIds, setExpandedEmailWebsiteIds] = useState<
    Set<string>
  >(() => new Set());

  useEffect(
    () => () => {
      if (websiteScrollTimerRef.current !== null) {
        window.clearTimeout(websiteScrollTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!shouldOpenCrawlDialog) return;
    window.requestAnimationFrame(() => setCrawlDialogOpen(true));
    router.replace("/websites", { scroll: false });
  }, [router, shouldOpenCrawlDialog]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const pageSize = 50;
  const [sort, setSort] = useState<WebsiteSort | null>(null);
  const [category, setCategory] = useState("all");
  const [discoverySource, setDiscoverySource] = useState("all");
  const [tldDomain, setTldDomain] = useState("all");
  const [pageType, setPageType] = useState("all");
  const [contentRating, setContentRating] = useState<
    ContentRating | "all"
  >("all");
  const [contentTag, setContentTag] = useState<ContentTag | "all">("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(true);
  const [statusFilter, setStatusFilter] = useState<WebsiteStatus | "all">(
    "all",
  );
  const [websiteGroupFilterId, setWebsiteGroupFilterId] = useState("");
  const [minimumMonthlyVisits, setMinimumMonthlyVisits] = useState("");
  const [minimumReferringDomains, setMinimumReferringDomains] = useState("");
  const [maximumGlobalRank, setMaximumGlobalRank] = useState("");
  const [minimumAhrefsDomainRating, setMinimumAhrefsDomainRating] =
    useState("");
  const [maximumAhrefsDomainRating, setMaximumAhrefsDomainRating] =
    useState("");
  const [pageSpeedStrategy, setPageSpeedStrategy] =
    useState<PageSpeedScanSummary["strategy"]>("desktop");
  const [pageSpeedCategory, setPageSpeedCategory] =
    useState<NonNullable<WebsiteRegistryPageParams["pagespeed_category"]>>(
      "performance",
    );
  const [minimumPageSpeedScore, setMinimumPageSpeedScore] = useState("");
  const [maximumPageSpeedScore, setMaximumPageSpeedScore] = useState("");
  const [hypestatCountry, setHypestatCountry] = useState("all");
  const [backlinkCountry, setBacklinkCountry] = useState("all");
  const [audienceCountry, setAudienceCountry] = useState("all");
  const [serviceTypeFilter, setServiceTypeFilter] = useState("");
  const [serviceDirectionFilter, setServiceDirectionFilter] = useState<
    WebsiteServiceDirection | "all"
  >("all");
  const [serviceCurrencyFilter, setServiceCurrencyFilter] = useState("all");
  const [minimumServicePrice, setMinimumServicePrice] = useState("");
  const [maximumServicePrice, setMaximumServicePrice] = useState("");
  const [draftWebsiteFilters, setDraftWebsiteFilters] =
    useState<WebsiteFilterDraft>(() => ({ ...defaultWebsiteFilterDraft }));
  const [topicDrafts, setTopicDrafts] = useState<Record<string, string>>({});
  const [contentTagDrafts, setContentTagDrafts] = useState<
    Record<string, string>
  >({});
  const [languageDrafts, setLanguageDrafts] = useState<Record<string, string>>(
    {},
  );
  const setWebsiteColumnVisibility = (
    column: WebsiteRegistryColumnId,
    visible: boolean,
  ) => {
    const nextColumns = visibleWebsiteColumns.filter((item) => item !== column);
    if (visible) nextColumns.push(column);
    saveUserPreferences({
      websites: { visible_columns: nextColumns },
    });
  };
  const resetWebsiteColumns = () => {
    saveUserPreferences({ websites: { visible_columns: null } });
  };
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  const hasPageSpeedScoreFilter = Boolean(
    minimumPageSpeedScore || maximumPageSpeedScore,
  );
  const cursorPaginationEnabled =
    !debouncedSearch.trim() &&
    !sort &&
    websiteGroupFilterId === "" &&
    statusFilter === "all" &&
    pageType === "all" &&
    contentRating === "all" &&
    contentTag === "all" &&
    category === "all" &&
    discoverySource === "all" &&
    tldDomain === "all" &&
    numericFilter(minimumMonthlyVisits) === null &&
    numericFilter(minimumReferringDomains) === null &&
    numericFilter(maximumGlobalRank) === null &&
    numericFilter(minimumAhrefsDomainRating) === null &&
    numericFilter(maximumAhrefsDomainRating) === null &&
    !hasPageSpeedScoreFilter &&
    hypestatCountry === "all" &&
    backlinkCountry === "all" &&
    audienceCountry === "all" &&
    !serviceTypeFilter.trim() &&
    serviceDirectionFilter === "all" &&
    serviceCurrencyFilter === "all" &&
    numericFilter(minimumServicePrice) === null &&
    numericFilter(maximumServicePrice) === null;
  const registryParams: WebsiteRegistryPageParams = {
    limit: pageSize,
    search: debouncedSearch.trim(),
    group_id: websiteGroupFilterId || undefined,
    status: statusFilter === "all" ? undefined : statusFilter,
    page_type: pageType === "all" ? undefined : pageType,
    content_rating:
      contentRating === "all" ? undefined : contentRating,
    content_tags: contentTag === "all" ? undefined : [contentTag],
    category: category === "all" ? undefined : category,
    discovery_source:
      discoverySource === "all" ? undefined : discoverySource,
    tld_domain: tldDomain === "all" ? undefined : tldDomain,
    minimum_monthly_visits: numericFilter(minimumMonthlyVisits) ?? undefined,
    minimum_referring_domains:
      numericFilter(minimumReferringDomains) ?? undefined,
    maximum_global_rank: numericFilter(maximumGlobalRank) ?? undefined,
    minimum_ahrefs_domain_rating:
      numericFilter(minimumAhrefsDomainRating) ?? undefined,
    maximum_ahrefs_domain_rating:
      numericFilter(maximumAhrefsDomainRating) ?? undefined,
    pagespeed_strategy: hasPageSpeedScoreFilter
      ? pageSpeedStrategy
      : undefined,
    pagespeed_category: hasPageSpeedScoreFilter
      ? pageSpeedCategory
      : undefined,
    minimum_pagespeed_score:
      numericFilter(minimumPageSpeedScore) ?? undefined,
    maximum_pagespeed_score:
      numericFilter(maximumPageSpeedScore) ?? undefined,
    hypestat_country:
      hypestatCountry === "all" ? undefined : hypestatCountry,
    backlink_country:
      backlinkCountry === "all" ? undefined : backlinkCountry,
    audience_country:
      audienceCountry === "all" ? undefined : audienceCountry,
    service_type: serviceTypeFilter.trim() || undefined,
    service_direction:
      serviceDirectionFilter === "all" ? undefined : serviceDirectionFilter,
    service_currency:
      serviceCurrencyFilter === "all" ? undefined : serviceCurrencyFilter,
    minimum_service_price: numericFilter(minimumServicePrice) ?? undefined,
    maximum_service_price: numericFilter(maximumServicePrice) ?? undefined,
    sort_by: sort?.key,
    sort_direction: sort?.direction,
  };
  const websitesQuery = useInfiniteQuery<
    WebsiteRegistryPage,
    Error,
    InfiniteData<WebsiteRegistryPage>,
    ReturnType<typeof websiteRegistryPageQueryKey>,
    RegistryPageParam
  >({
    queryKey: websiteRegistryPageQueryKey(registryParams),
    queryFn: ({ pageParam }) =>
      getWebsiteRegistryPage({
        ...registryParams,
        cursor: cursorPaginationEnabled ? pageParam.cursor : undefined,
        offset: cursorPaginationEnabled ? undefined : pageParam.offset,
      }),
    initialPageParam: { cursor: undefined, offset: 0 },
    getNextPageParam: (lastPage, pages) =>
      cursorPaginationEnabled
        ? lastPage.next_cursor
          ? { cursor: lastPage.next_cursor, offset: 0 }
          : undefined
        : lastPage.has_more
          ? { cursor: undefined, offset: pages.length * pageSize }
          : undefined,
    enabled: authSessionQuery.isSuccess,
    staleTime: 60_000,
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.pages.some((page) =>
        page.items.some(
          (website) => website.corpus_status === "pending",
        ),
      )
        ? 15_000
        : false,
  });
  const {
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = websitesQuery;
  const websiteStatsQuery = useQuery({
    queryKey: ["websites", "registry-stats"],
    queryFn: getWebsiteRegistryStats,
    enabled: websitesQuery.isSuccess,
    staleTime: 60_000,
    retry: false,
  });
  const websiteGroupsQuery = useQuery({
    queryKey: ["websites", "groups"],
    queryFn: getWebsiteGroups,
    enabled: authSessionQuery.isSuccess && websitesQuery.isSuccess,
    staleTime: 60_000,
    retry: false,
  });
  const websiteGroups = websiteGroupsQuery.data ?? [];
  const selectedWebsiteGroup = websiteGroups.find(
    (group) => group.id === selectedWebsiteGroupId,
  );
  const facetsQuery = useQuery({
    queryKey: ["websites", "registry-facets"],
    queryFn: getWebsiteRegistryFacets,
    enabled: filtersOpen,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const enrichmentCountsQuery = useQuery({
    queryKey: ["websites", "enrichment-counts"],
    queryFn: getWebsiteEnrichmentCounts,
    enabled: enrichmentMenuOpen,
    staleTime: 15_000,
    refetchInterval: enrichmentMenuOpen ? 15_000 : false,
    retry: false,
  });
  const updateMutation = useMutation({
    mutationFn: ({
      websiteId,
      input,
    }: {
      websiteId: string;
      input: WebsiteUpdateInput;
    }) => updateWebsite(websiteId, input),
    onSuccess: async (updatedWebsite, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["websites", "registry-page"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["websites", "registry-facets"],
        }),
      ]);
      if (variables.input.status) {
        showToast({
          type: "success",
          title: "Website status updated",
          message: `${updatedWebsite.domain} is now marked ${formatWebsiteStatus(updatedWebsite.status)}.`,
        });
      }
    },
  });
  const replaceWebsiteServicesMutation = useMutation({
    mutationFn: ({
      websiteId,
      services,
    }: {
      websiteId: string;
      services: WebsiteServiceInput[];
    }) => replaceWebsiteServices(websiteId, services),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["websites", "registry-page"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["websites", "service-types"],
        }),
      ]);
      setServiceEditorWebsite(null);
      showToast({
        type: "success",
        title: "Services updated",
        message: "The website service details have been saved.",
      });
    },
  });
  const refreshWebsiteGroups = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["websites"] }),
      queryClient.invalidateQueries({ queryKey: ["websites", "groups"] }),
    ]);
  };
  const finishWebsiteGroupAction = async () => {
    websiteGroupDialogRef.current?.close();
    setSelectedWebsiteRecords(new Map());
    setBulkStatus("");
    await refreshWebsiteGroups();
  };
  const createWebsiteGroupMutation = useMutation({
    mutationFn: ({ name, websiteIds }: { name: string; websiteIds: string[] }) =>
      createWebsiteGroup({ name, website_ids: websiteIds }),
    onSuccess: finishWebsiteGroupAction,
  });
  const websiteGroupMembersMutation = useMutation({
    mutationFn: ({
      websiteIds,
      action,
      groupId,
    }: {
      websiteIds: string[];
      action: WebsiteGroupAction;
      groupId?: string;
    }) =>
      updateWebsiteGroupMembers({
        website_ids: websiteIds,
        action,
        group_id: groupId,
      }),
    onSuccess: finishWebsiteGroupAction,
  });
  const renameWebsiteGroupMutation = useMutation({
    mutationFn: ({
      groupId,
      name,
    }: {
      groupId: string;
      name: string;
    }) => updateWebsiteGroup(groupId, name),
    onSuccess: async (group) => {
      setEditingWebsiteGroupName(false);
      setWebsiteGroupNameDraft("");
      setSelectedWebsiteGroupId(group.id);
      await refreshWebsiteGroups();
    },
  });
  const deleteWebsiteGroupMutation = useMutation({
    mutationFn: deleteWebsiteGroup,
    onSuccess: async (_, groupId) => {
      if (selectedWebsiteGroupId === groupId) setSelectedWebsiteGroupId("");
      if (websiteGroupFilterId === groupId) {
        setWebsiteGroupFilterId("");
      }
      setEditingWebsiteGroupName(false);
      await refreshWebsiteGroups();
    },
  });
  const batchStatusMutation = useMutation({
    mutationFn: ({
      websiteIds,
      status,
    }: {
      websiteIds: string[];
      status: WebsiteStatus;
    }) => updateWebsitesStatus(websiteIds, status),
    onSuccess: async (result, variables) => {
      setSelectedWebsiteRecords(new Map());
      setBulkStatus("");
      await queryClient.invalidateQueries({ queryKey: ["websites"] });
      showToast({
        type: "success",
        title: "Website statuses updated",
        message: `Changed ${result.updated_count} website${result.updated_count === 1 ? "" : "s"} to ${formatWebsiteStatus(variables.status)}.${result.not_found_count ? ` ${result.not_found_count} selected website${result.not_found_count === 1 ? " was" : "s were"} no longer available.` : ""}`,
      });
    },
    onError: (error: Error) => {
      showToast({
        type: "error",
        title: "Could not update website statuses",
        message: error.message,
      });
    },
  });
  const excludeSelectedWebsitesMutation = useMutation({
    mutationFn: ({
      websites,
    }: {
      websites: WebsiteRecord[];
      clearSelection: boolean;
    }) => addExcludedDomainsInBatches(websites),
    onSuccess: async (result, variables) => {
      if (variables.clearSelection) {
        setSelectedWebsiteRecords(new Map());
        setBulkStatus("");
      } else {
        setSelectedWebsiteRecords((current) => {
          const next = new Map(current);
          for (const website of variables.websites) {
            next.delete(website.id);
          }
          return next;
        });
      }
      showToast({
        type: "success",
        title: variables.clearSelection
          ? "Selected domains excluded"
          : "Website excluded",
        message: `Added ${result.createdCount} and updated ${result.updatedCount} exclusions (${result.totalCount} unique domain${result.totalCount === 1 ? "" : "s"}). Matching queued and failed indexing jobs were removed.`,
      });
    },
    onError: (error: Error, variables) => {
      showToast({
        type: "error",
        title: variables.clearSelection
          ? "Could not exclude selected websites"
          : "Could not exclude website",
        message: error.message,
      });
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["crawler", "queue-jobs"] }),
        queryClient.invalidateQueries({ queryKey: ["excluded-domains"] }),
        queryClient.invalidateQueries({ queryKey: ["websites"] }),
      ]);
    },
  });
  const reindexWebsiteMutation = useMutation({
    mutationFn: (website: WebsiteRecord) =>
      crawlWebsite({ website_url: website.website_url }),
    onSuccess: async (_job, website) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["websites"] }),
        queryClient.invalidateQueries({ queryKey: ["crawler", "queue-jobs"] }),
        queryClient.invalidateQueries({
          queryKey: ["crawler", "queue-summary"],
        }),
      ]);
      showToast({
        type: "success",
        title: "Re-index queued",
        message: `${website.domain} was added to the crawl queue.`,
      });
    },
    onError: (error: Error) => {
      showToast({
        type: "error",
        title: "Could not queue re-index",
        message: error.message,
      });
    },
  });
  const reclassifyMutation = useMutation({
    mutationFn: reclassifyWebsite,
    onSuccess: async (job) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["websites", "registry-page"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["websites", "registry-facets"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["website-classification", "queue-jobs"],
        }),
      ]);
      void queryClient.invalidateQueries({
        queryKey: ["website-detail", job.website_id],
      });
      showToast({
        type: "success",
        title: "Classification queued",
        message: `${job.domain} was added to the background classification queue.`,
      });
    },
  });
  const reclassifyAllMutation = useMutation({
    mutationFn: reclassifyUnclassifiedWebsites,
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["websites"] }),
        queryClient.invalidateQueries({ queryKey: ["website-detail"] }),
        queryClient.invalidateQueries({
          queryKey: ["website-classification", "queue-jobs"],
        }),
      ]);
      showToast({
        type: "success",
        title: "Website classification queued",
        message:
          `Queued ${result.queued_count} website${result.queued_count === 1 ? "" : "s"}` +
          `${result.already_queued_count ? `; ${result.already_queued_count} already queued` : ""}` +
          `${result.skipped_count ? `; skipped ${result.skipped_count} because saved crawl data was missing` : ""}.`,
      });
    },
    onError: (error: Error) => {
      showToast({
        type: "error",
        title: "Could not classify websites",
        message: error.message,
      });
    },
  });
  const handleEnrichmentQueued = async (
    result: WebsiteBulkEnrichmentResult,
    title: string,
    itemLabel: string,
  ) => {
    showToast({
      type: "success",
      title,
      message: enrichmentQueueMessage(result, itemLabel),
    });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["websites"] }),
      queryClient.invalidateQueries({ queryKey: ["website-detail"] }),
      queryClient.invalidateQueries({
        queryKey: ["websites", "enrichment-counts"],
      }),
    ]);
  };
  const ahrefsBulkMutation = useMutation({
    mutationFn: fetchMissingWebsiteAhrefsDomainRatings,
    onSuccess: (result) =>
      handleEnrichmentQueued(result, "Ahrefs DR jobs queued", "Ahrefs DR"),
    onError: (error: Error) =>
      showToast({
        type: "error",
        title: "Could not queue Ahrefs DR fetches",
        message: error.message,
      }),
  });
  const hypestatBulkMutation = useMutation({
    mutationFn: fetchMissingWebsiteHypeStatProfiles,
    onSuccess: (result) =>
      handleEnrichmentQueued(result, "HypeStat jobs queued", "HypeStat"),
    onError: (error: Error) =>
      showToast({
        type: "error",
        title: "Could not queue HypeStat fetches",
        message: error.message,
      }),
  });
  const pagespeedBulkMutation = useMutation({
    mutationFn: fetchMissingWebsitePageSpeedScans,
    onSuccess: (result) =>
      handleEnrichmentQueued(result, "PageSpeed jobs queued", "PageSpeed scan"),
    onError: (error: Error) =>
      showToast({
        type: "error",
        title: "Could not queue PageSpeed scans",
        message: error.message,
      }),
  });
  const registryBulkActionPending =
    reclassifyAllMutation.isPending ||
    ahrefsBulkMutation.isPending ||
    hypestatBulkMutation.isPending ||
    pagespeedBulkMutation.isPending;
  const enrichmentActions = [
    {
      label: "Classify type, topic & content",
      description:
        "Use saved crawl data to fill missing type, topic, and content labels.",
      count: enrichmentCountsQuery.data?.classification_missing_count,
      countItem: "website",
      pending: reclassifyAllMutation.isPending,
      pendingLabel: "Classifying…",
      run: () => reclassifyAllMutation.mutate(),
    },
    {
      label: "Ahrefs Domain Rating",
      description: "Fetch a rating for websites without one.",
      count: enrichmentCountsQuery.data?.ahrefs_missing_count,
      countItem: "website",
      pending: ahrefsBulkMutation.isPending,
      pendingLabel: "Queuing…",
      run: () => ahrefsBulkMutation.mutate(),
    },
    {
      label: "HypeStat profile",
      description: "Fetch data for websites without a saved profile.",
      count: enrichmentCountsQuery.data?.hypestat_missing_count,
      countItem: "website",
      pending: hypestatBulkMutation.isPending,
      pendingLabel: "Queuing…",
      run: () => hypestatBulkMutation.mutate(),
    },
    {
      label: "PageSpeed scans",
      description: "Run missing desktop and mobile scans.",
      count: enrichmentCountsQuery.data?.pagespeed_missing_scan_count,
      countItem: "scan",
      pending: pagespeedBulkMutation.isPending,
      pendingLabel: "Queuing…",
      run: () => pagespeedBulkMutation.mutate(),
    },
  ];
  const pageWebsites =
    websitesQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const categories = facetsQuery.data?.categories ?? [];
  const availableContentTags = facetsQuery.data?.content_tags ?? [];
  const discoverySources = facetsQuery.data?.discovery_sources ?? [];
  const tldDomains = facetsQuery.data?.tld_domains ?? [];
  const hypestatCountries = facetsQuery.data?.hypestat_countries ?? [];
  const backlinkCountries = facetsQuery.data?.backlink_countries ?? [];
  const audienceCountries = facetsQuery.data?.audience_countries ?? [];
  const websiteTypeOptions = [
    { value: "all", label: "Any type" },
    ...pageTypes.map((value) => ({
      value,
      label: formatSiteType(value),
    })),
  ];
  const contentRatingOptions = [
    { value: "all", label: "Any rating" },
    ...contentRatings.map((value) => ({
      value,
      label: formatContentRating(value),
    })),
  ];
  const contentTagOptions = [
    { value: "all", label: "Any tag" },
    ...contentTags
      .filter((value) => availableContentTags.includes(value))
      .map((value) => ({
        value,
        label: formatContentTag(value),
      })),
  ];
  const websiteStatusOptions = [
    { value: "all", label: "Any status" },
    ...websiteStatuses.map((value) => ({
      value,
      label: formatWebsiteStatus(value),
    })),
  ];
  const topicOptions = [
    { value: "all", label: "Any topic" },
    ...categories.map((value) => ({
      value,
      label:
        value === "unclassified" ? "Unclassified" : formatSiteType(value),
    })),
  ];
  const discoverySourceOptions = [
    { value: "all", label: "Any source" },
    ...discoverySources.map((value) => ({
      value,
      label: formatDiscoverySource(value),
    })),
  ];
  const tldDomainOptions = [
    { value: "all", label: "Any TLD" },
    ...tldDomains.map((value) => ({ value, label: `.${value}` })),
  ];
  const getCountryOptions = (values: string[]) => [
    { value: "all", label: "Any country" },
    ...values.map((value) => ({ value, label: value })),
  ];
  const pageSpeedStrategyOptions = [
    { value: "desktop", label: "Desktop" },
    { value: "mobile", label: "Mobile" },
  ];
  const pageSpeedCategoryOptions = pageSpeedCategories.map(({ key, label }) => ({
    value: key,
    label,
  }));
  const indexedWebsiteCount = websiteStatsQuery.data?.indexed_count;
  const websiteCount = websiteStatsQuery.data?.website_count;
  const filteredWebsiteCount = websitesQuery.data?.pages[0]?.total_count;
  const displayedWebsiteCount =
    filteredWebsiteCount ?? (cursorPaginationEnabled ? websiteCount : null);
  const selectedWebsiteIds = new Set(selectedWebsiteRecords.keys());
  const selectedPageCount = pageWebsites.filter((website) =>
    selectedWebsiteIds.has(website.id),
  ).length;
  const allPageSelected =
    pageWebsites.length > 0 && selectedPageCount === pageWebsites.length;
  const hasPartiallySelectedPage =
    selectedPageCount > 0 && !allPageSelected;
  const selectedCount = selectedWebsiteIds.size;
  const websiteGroupMutationPending =
    createWebsiteGroupMutation.isPending ||
    websiteGroupMembersMutation.isPending ||
    renameWebsiteGroupMutation.isPending ||
    deleteWebsiteGroupMutation.isPending;

  useEffect(() => {
    if (selectFilteredRef.current) {
      selectFilteredRef.current.indeterminate =
        hasPartiallySelectedPage;
    }
  }, [hasPartiallySelectedPage]);
  const activeAdvancedFilterCount = [
    minimumMonthlyVisits,
    minimumReferringDomains,
    maximumGlobalRank,
    minimumAhrefsDomainRating,
    maximumAhrefsDomainRating,
    minimumPageSpeedScore,
    maximumPageSpeedScore,
  ].filter(Boolean).length +
    [hypestatCountry, backlinkCountry, audienceCountry].filter(
      (value) => value !== "all",
    ).length +
    (serviceTypeFilter.trim() ? 1 : 0) +
    [serviceDirectionFilter, serviceCurrencyFilter].filter(
      (value) => value !== "all",
    ).length +
    [minimumServicePrice, maximumServicePrice].filter(Boolean).length;
  const activeFilterCount =
    activeAdvancedFilterCount +
    [
      pageType,
      contentRating,
      contentTag,
      statusFilter,
      category,
      discoverySource,
      tldDomain,
    ].filter(
      (value) => value !== "all",
    ).length +
    (search.trim() ? 1 : 0);
  const draftActiveFilterCount =
    [
      draftWebsiteFilters.minimumMonthlyVisits,
      draftWebsiteFilters.minimumReferringDomains,
      draftWebsiteFilters.maximumGlobalRank,
      draftWebsiteFilters.minimumAhrefsDomainRating,
      draftWebsiteFilters.maximumAhrefsDomainRating,
      draftWebsiteFilters.minimumPageSpeedScore,
      draftWebsiteFilters.maximumPageSpeedScore,
    ].filter(Boolean).length +
    [
      draftWebsiteFilters.hypestatCountry,
      draftWebsiteFilters.backlinkCountry,
      draftWebsiteFilters.audienceCountry,
    ].filter((value) => value !== "all").length +
    (draftWebsiteFilters.serviceType.trim() ? 1 : 0) +
    [
      draftWebsiteFilters.serviceDirection,
      draftWebsiteFilters.serviceCurrency,
    ].filter((value) => value !== "all").length +
    [
      draftWebsiteFilters.minimumServicePrice,
      draftWebsiteFilters.maximumServicePrice,
    ].filter(Boolean).length +
    [
      draftWebsiteFilters.pageType,
      draftWebsiteFilters.contentRating,
      draftWebsiteFilters.contentTag,
      draftWebsiteFilters.statusFilter,
      draftWebsiteFilters.category,
      draftWebsiteFilters.discoverySource,
      draftWebsiteFilters.tldDomain,
    ].filter((value) => value !== "all").length;

  function updateWebsiteField(websiteId: string, input: WebsiteUpdateInput) {
    updateMutation.mutate({ websiteId, input });
  }

  function toggleWebsiteSelection(website: WebsiteRecord) {
    setSelectedWebsiteRecords((current) => {
      const next = new Map(current);
      if (next.has(website.id)) {
        next.delete(website.id);
      } else {
        next.set(website.id, website);
      }
      return next;
    });
  }

  function toggleFilteredSelection() {
    if (allPageSelected) {
      setSelectedWebsiteRecords((current) => {
        const next = new Map(current);
        for (const website of pageWebsites) {
          next.delete(website.id);
        }
        return next;
      });
      return;
    }

    setSelectedWebsiteRecords((current) => {
      const next = new Map(current);
      for (const website of pageWebsites) {
        next.set(website.id, website);
      }
      return next;
    });
  }

  function openBulkActionConfirmation(action: "status" | "exclude") {
    if (selectedCount === 0 || (action === "status" && !bulkStatus)) return;
    setPendingSingleExclude(null);
    setPendingBulkAction(action);
    const dialog = bulkActionDialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }

  function openSingleExcludeConfirmation(website: WebsiteRecord) {
    setPendingSingleExclude(website);
    setPendingBulkAction("exclude");
    const dialog = bulkActionDialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }

  function createCampaignFromSelectedWebsites() {
    const websiteIds = Array.from(selectedWebsiteIds);
    if (websiteIds.length === 0) return;
    if (websiteIds.length > 5_000) {
      showToast({
        type: "error",
        title: "Too many websites for one campaign",
        message: "A campaign can target at most 5,000 websites at a time.",
      });
      return;
    }

    try {
      window.sessionStorage.setItem(
        PENDING_CAMPAIGN_AUDIENCE_KEY,
        JSON.stringify(websiteIds),
      );
    } catch (error) {
      console.error("Could not save the selected campaign audience.", error);
      showToast({
        type: "error",
        title: "Could not start campaign setup",
        message:
          "The selected websites could not be saved in this browser. Please try again.",
      });
      return;
    }

    router.push("/campaigns?create=1", { scroll: false });
  }

  function closeBulkActionConfirmation() {
    const dialog = bulkActionDialogRef.current;
    if (dialog?.open) dialog.close();
    setPendingBulkAction(null);
    setPendingSingleExclude(null);
  }

  function confirmBulkAction() {
    const websiteIds = Array.from(selectedWebsiteIds);
    const action = pendingBulkAction;
    const singleExclude = pendingSingleExclude;
    closeBulkActionConfirmation();

    if (action === "exclude") {
      const websites = singleExclude
        ? [singleExclude]
        : Array.from(selectedWebsiteRecords.values());
      if (websites.length > 0) {
        excludeSelectedWebsitesMutation.mutate({
          websites,
          clearSelection: !singleExclude,
        });
      }
      return;
    }

    if (websiteIds.length === 0) return;
    if (action === "status" && bulkStatus) {
      batchStatusMutation.mutate({ websiteIds, status: bulkStatus });
    }
  }

  function changeSelectedWebsiteStatus() {
    if (!bulkStatus || selectedCount === 0) return;
    openBulkActionConfirmation("status");
  }

  function submitWebsiteGroupAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const websiteIds = Array.from(selectedWebsiteIds);
    if (websiteIds.length === 0) return;
    createWebsiteGroupMutation.reset();
    websiteGroupMembersMutation.reset();
    renameWebsiteGroupMutation.reset();
    deleteWebsiteGroupMutation.reset();
    if (websiteGroupAction === "ungroup") {
      websiteGroupMembersMutation.mutate({
        websiteIds,
        action: "ungroup",
      });
      return;
    }

    if (websiteGroupMode === "create") {
      const name = newWebsiteGroupName.trim();
      if (!name) return;
      createWebsiteGroupMutation.mutate({ name, websiteIds });
      return;
    }

    if (!selectedWebsiteGroupId) return;
    websiteGroupMembersMutation.mutate({
      websiteIds,
      action: websiteGroupAction,
      groupId: selectedWebsiteGroupId,
    });
  }

  function saveWebsiteGroupRename() {
    const name = websiteGroupNameDraft.trim();
    if (!selectedWebsiteGroup || !name) return;
    renameWebsiteGroupMutation.reset();
    renameWebsiteGroupMutation.mutate({
      groupId: selectedWebsiteGroup.id,
      name,
    });
  }

  function removeSelectedWebsiteGroup() {
    if (!selectedWebsiteGroup) return;
    if (
      !window.confirm(
        `Delete the website group "${selectedWebsiteGroup.name}"? Its websites will remain in the registry.`,
      )
    ) {
      return;
    }
    deleteWebsiteGroupMutation.reset();
    deleteWebsiteGroupMutation.mutate(selectedWebsiteGroup.id);
  }

  function openWebsiteGroupDialog() {
    createWebsiteGroupMutation.reset();
    websiteGroupMembersMutation.reset();
    renameWebsiteGroupMutation.reset();
    deleteWebsiteGroupMutation.reset();
    websiteGroupDialogRef.current?.showModal();
  }

  function updateDraftWebsiteFilter<K extends keyof WebsiteFilterDraft>(
    key: K,
    value: WebsiteFilterDraft[K],
  ) {
    setDraftWebsiteFilters((current) => ({ ...current, [key]: value }));
  }

  function openWebsiteFilters() {
    setDraftWebsiteFilters({
      pageType,
      contentRating,
      contentTag,
      statusFilter,
      category,
      discoverySource,
      tldDomain,
      minimumMonthlyVisits,
      minimumReferringDomains,
      maximumGlobalRank,
      minimumAhrefsDomainRating,
      maximumAhrefsDomainRating,
      pageSpeedStrategy,
      pageSpeedCategory,
      minimumPageSpeedScore,
      maximumPageSpeedScore,
      hypestatCountry,
      backlinkCountry,
      audienceCountry,
      serviceType: serviceTypeFilter,
      serviceDirection: serviceDirectionFilter,
      serviceCurrency: serviceCurrencyFilter,
      minimumServicePrice,
      maximumServicePrice,
    });
    const dialog = websiteFiltersDialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    setFiltersOpen(true);
  }

  function closeWebsiteFilters() {
    const dialog = websiteFiltersDialogRef.current;
    if (dialog?.open) dialog.close();
    setFiltersOpen(false);
  }

  function applyWebsiteFilters() {
    const minServicePrice = numericFilter(
      draftWebsiteFilters.minimumServicePrice,
    );
    const maxServicePrice = numericFilter(
      draftWebsiteFilters.maximumServicePrice,
    );
    if (
      (minServicePrice !== null || maxServicePrice !== null) &&
      draftWebsiteFilters.serviceCurrency === "all"
    ) {
      showToast({
        type: "error",
        title: "Choose a currency",
        message: "Select a currency to filter by a service price range.",
      });
      return;
    }
    if (
      minServicePrice !== null &&
      maxServicePrice !== null &&
      minServicePrice > maxServicePrice
    ) {
      showToast({
        type: "error",
        title: "Invalid price range",
        message: "Minimum service price cannot exceed the maximum.",
      });
      return;
    }
    setPageType(draftWebsiteFilters.pageType);
    setContentRating(draftWebsiteFilters.contentRating);
    setContentTag(draftWebsiteFilters.contentTag);
    setStatusFilter(draftWebsiteFilters.statusFilter);
    setCategory(draftWebsiteFilters.category);
    setDiscoverySource(draftWebsiteFilters.discoverySource);
    setTldDomain(draftWebsiteFilters.tldDomain);
    setMinimumMonthlyVisits(draftWebsiteFilters.minimumMonthlyVisits);
    setMinimumReferringDomains(draftWebsiteFilters.minimumReferringDomains);
    setMaximumGlobalRank(draftWebsiteFilters.maximumGlobalRank);
    setMinimumAhrefsDomainRating(draftWebsiteFilters.minimumAhrefsDomainRating);
    setMaximumAhrefsDomainRating(draftWebsiteFilters.maximumAhrefsDomainRating);
    setPageSpeedStrategy(draftWebsiteFilters.pageSpeedStrategy);
    setPageSpeedCategory(draftWebsiteFilters.pageSpeedCategory);
    setMinimumPageSpeedScore(draftWebsiteFilters.minimumPageSpeedScore);
    setMaximumPageSpeedScore(draftWebsiteFilters.maximumPageSpeedScore);
    setHypestatCountry(draftWebsiteFilters.hypestatCountry);
    setBacklinkCountry(draftWebsiteFilters.backlinkCountry);
    setAudienceCountry(draftWebsiteFilters.audienceCountry);
    setServiceTypeFilter(draftWebsiteFilters.serviceType);
    setServiceDirectionFilter(draftWebsiteFilters.serviceDirection);
    setServiceCurrencyFilter(draftWebsiteFilters.serviceCurrency);
    setMinimumServicePrice(draftWebsiteFilters.minimumServicePrice);
    setMaximumServicePrice(draftWebsiteFilters.maximumServicePrice);
    closeWebsiteFilters();
  }

  function clearWebsiteFilters() {
    setDraftWebsiteFilters({ ...defaultWebsiteFilterDraft });
  }

  function toggleSort(key: WebsiteSortKey) {
    setSort((current) => ({
      key,
      direction:
        current?.key === key && current.direction === "ascending"
          ? "descending"
          : "ascending",
    }));
  }

  return (
    <>
      <h1 className="sr-only">Websites</h1>
      {crawlDialogOpen && (
        <CrawlWebsiteDialog
          onClose={() => setCrawlDialogOpen(false)}
          onWebsiteQueued={() => {
            void queryClient.invalidateQueries({ queryKey: ["websites"] });
          }}
        />
      )}
      {serviceEditorWebsite && (
        <WebsiteServicesDialog
          error={
            replaceWebsiteServicesMutation.error instanceof Error
              ? replaceWebsiteServicesMutation.error.message
              : null
          }
          isSaving={replaceWebsiteServicesMutation.isPending}
          onClose={() => {
            setServiceEditorWebsite(null);
            replaceWebsiteServicesMutation.reset();
          }}
          onSave={(services) =>
            replaceWebsiteServicesMutation.mutate({
              websiteId: serviceEditorWebsite.id,
              services,
            })
          }
          website={serviceEditorWebsite}
        />
      )}
      <dialog
        aria-labelledby="website-group-dialog-title"
        className="website-action-dialog website-group-dialog"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.close();
          }
        }}
        ref={websiteGroupDialogRef}
      >
        <div className="panel-heading compact-heading">
          <div>
            <p className="eyebrow">WEBSITE GROUPS</p>
            <h2 id="website-group-dialog-title">Group selected websites</h2>
            <p className="panel-subtitle">
              Organize {selectedCount} selected website
              {selectedCount === 1 ? "" : "s"} into a group or remove them from
              their current groups.
            </p>
          </div>
          <button
            aria-label="Close website group dialog"
            className="icon-button"
            onClick={() => websiteGroupDialogRef.current?.close()}
            type="button"
          >
            ×
          </button>
        </div>
        <form
          className="website-form website-group-form"
          onSubmit={submitWebsiteGroupAction}
        >
          <label className="website-group-option">
            <input
              checked={websiteGroupMode === "existing"}
              disabled={websiteGroupsQuery.isLoading || websiteGroups.length === 0}
              name="website-group-mode"
              onChange={() => setWebsiteGroupMode("existing")}
              type="radio"
            />
            <span>
              <strong>Use an existing group</strong>
              <small>Choose a group and add or move selected websites.</small>
            </span>
          </label>
          {websiteGroupMode === "existing" && (
            <>
              <label className="website-group-field">
                Group
                <select
                  onChange={(event) =>
                    setSelectedWebsiteGroupId(event.target.value)
                  }
                  required={websiteGroupAction !== "ungroup"}
                  value={selectedWebsiteGroupId}
                >
                  <option value="">Choose a group</option>
                  {websiteGroups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name} ({group.website_count} websites)
                    </option>
                  ))}
                </select>
              </label>
              <label className="website-group-field">
                Membership action
                <select
                  onChange={(event) =>
                    setWebsiteGroupAction(
                      event.target.value as WebsiteGroupAction,
                    )
                  }
                  value={websiteGroupAction}
                >
                  <option value="add">Add (keep other group memberships)</option>
                  <option value="move">Move (remove other memberships)</option>
                  <option value="ungroup">Ungroup selected websites</option>
                </select>
              </label>
              {selectedWebsiteGroup && websiteGroupAction !== "ungroup" && (
                <div className="website-group-management">
                  {editingWebsiteGroupName ? (
                    <div className="website-group-rename-form">
                      <label className="website-group-field">
                        New group name
                        <input
                          autoComplete="off"
                          maxLength={160}
                          onChange={(event) =>
                            setWebsiteGroupNameDraft(event.target.value)
                          }
                          required
                          value={websiteGroupNameDraft}
                        />
                      </label>
                      <button
                        className="button button-secondary"
                        disabled={
                          renameWebsiteGroupMutation.isPending ||
                          !websiteGroupNameDraft.trim()
                        }
                        onClick={saveWebsiteGroupRename}
                        type="button"
                      >
                        {renameWebsiteGroupMutation.isPending
                          ? "Saving…"
                          : "Save name"}
                      </button>
                      <button
                        className="button button-secondary"
                        onClick={() => setEditingWebsiteGroupName(false)}
                        type="button"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        className="button button-secondary"
                        onClick={() => {
                          setWebsiteGroupNameDraft(selectedWebsiteGroup.name);
                          setEditingWebsiteGroupName(true);
                        }}
                        type="button"
                      >
                        Rename group
                      </button>
                      <button
                        className="button button-secondary"
                        disabled={deleteWebsiteGroupMutation.isPending}
                        onClick={removeSelectedWebsiteGroup}
                        type="button"
                      >
                        {deleteWebsiteGroupMutation.isPending
                          ? "Deleting…"
                          : "Delete group"}
                      </button>
                    </>
                  )}
                </div>
              )}
            </>
          )}
          <label className="website-group-option">
            <input
              checked={websiteGroupMode === "create"}
              name="website-group-mode"
              onChange={() => {
                setWebsiteGroupMode("create");
                if (websiteGroupAction === "ungroup") {
                  setWebsiteGroupAction("add");
                }
              }}
              type="radio"
            />
            <span>
              <strong>Create a new group</strong>
              <small>Create a named group containing the selected websites.</small>
            </span>
          </label>
          {websiteGroupMode === "create" &&
            websiteGroupAction !== "ungroup" && (
              <label className="website-group-field">
                New group name
                <input
                  autoComplete="off"
                  maxLength={160}
                  onChange={(event) =>
                    setNewWebsiteGroupName(event.target.value)
                  }
                  placeholder="e.g. Q4 manufacturing websites"
                  required
                  value={newWebsiteGroupName}
                />
              </label>
            )}
          {websiteGroupsQuery.isError && (
            <p className="website-group-error" role="alert">
              Could not load website groups: {websiteGroupsQuery.error.message}
            </p>
          )}
          {createWebsiteGroupMutation.isError && (
            <p className="website-group-error" role="alert">
              Could not create website group:{" "}
              {createWebsiteGroupMutation.error.message}
            </p>
          )}
          {websiteGroupMembersMutation.isError && (
            <p className="website-group-error" role="alert">
              Could not update website group memberships:{" "}
              {websiteGroupMembersMutation.error.message}
            </p>
          )}
          {renameWebsiteGroupMutation.isError && (
            <p className="website-group-error" role="alert">
              Could not rename website group:{" "}
              {renameWebsiteGroupMutation.error.message}
            </p>
          )}
          {deleteWebsiteGroupMutation.isError && (
            <p className="website-group-error" role="alert">
              Could not delete website group:{" "}
              {deleteWebsiteGroupMutation.error.message}
            </p>
          )}
          <div className="website-group-actions">
            <button
              className="button button-secondary"
              onClick={() => websiteGroupDialogRef.current?.close()}
              type="button"
            >
              Cancel
            </button>
            <button
              className="button button-primary"
              disabled={
                websiteGroupMutationPending ||
                (websiteGroupMode === "existing" &&
                  (websiteGroupsQuery.isLoading || websiteGroupsQuery.isError)) ||
                (websiteGroupAction !== "ungroup" &&
                  (websiteGroupMode === "existing"
                    ? !selectedWebsiteGroupId
                    : !newWebsiteGroupName.trim()))
              }
              type="submit"
            >
              {websiteGroupMutationPending
                ? "Updating…"
                : websiteGroupAction === "ungroup"
                  ? "Ungroup selected websites"
                  : websiteGroupMode === "create"
                    ? "Create website group"
                    : websiteGroupAction === "move"
                      ? "Move to group"
                      : "Add to group"}
            </button>
          </div>
        </form>
      </dialog>

      <dialog
        aria-describedby="website-bulk-action-description"
        aria-labelledby="website-bulk-action-title"
        className="website-action-dialog website-bulk-action-dialog"
        onCancel={(event) => {
          event.preventDefault();
          closeBulkActionConfirmation();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            closeBulkActionConfirmation();
          }
        }}
        ref={bulkActionDialogRef}
      >
        {pendingBulkAction && (
          <>
            <div className="panel-heading compact-heading">
              <div>
                <p className="eyebrow">
                  {pendingBulkAction === "exclude"
                    ? "EXCLUDE WEBSITES"
                    : "UPDATE STATUS"}
                </p>
                <h2 id="website-bulk-action-title">
                  {pendingBulkAction === "exclude"
                    ? pendingSingleExclude
                      ? `Exclude ${pendingSingleExclude.domain}?`
                      : "Exclude selected websites?"
                    : "Update website status?"}
                </h2>
                <p
                  className="panel-subtitle"
                  id="website-bulk-action-description"
                >
                  {pendingBulkAction === "exclude"
                    ? pendingSingleExclude
                      ? `Add ${pendingSingleExclude.domain} to Excluded domains. Matching queued and failed indexing jobs will also be removed.`
                      : `Add ${selectedCount} selected domain${selectedCount === 1 ? "" : "s"} to Excluded domains. Matching queued and failed indexing jobs will also be removed.`
                    : `Change the status of ${selectedCount} selected website${selectedCount === 1 ? "" : "s"} to ${bulkStatus ? formatWebsiteStatus(bulkStatus) : "the selected status"}.`}
                </p>
              </div>
              <button
                aria-label="Close confirmation"
                className="icon-button"
                onClick={closeBulkActionConfirmation}
                type="button"
              >
                ×
              </button>
            </div>
            <div className="website-bulk-confirm-actions">
              <button
                className="button button-secondary"
                onClick={closeBulkActionConfirmation}
                type="button"
              >
                Cancel
              </button>
              <button
                className={
                  pendingBulkAction === "exclude"
                    ? "button-danger"
                    : "button button-primary"
                }
                onClick={confirmBulkAction}
                type="button"
              >
                {pendingBulkAction === "exclude"
                  ? pendingSingleExclude
                    ? "Exclude website"
                    : "Exclude websites"
                  : "Update status"}
              </button>
            </div>
          </>
        )}
      </dialog>

      <section className="website-registry-panel">
        <div className="website-registry-toolbar">
          <label className="filter-input">
            <Search aria-hidden="true" size={16} strokeWidth={1.8} />
            <span className="sr-only">
              Search domains, categories, and sources
            </span>
            <input
              onChange={(event) => {
                setSearch(event.target.value);
              }}
              placeholder="Search websites"
              value={search}
            />
          </label>
          <label
            className={`website-group-filter${websiteGroupFilterId ? " is-active" : ""}`}
          >
            <span className="sr-only">Filter by website group</span>
            <select
              aria-label="Filter by website group"
              disabled={websiteGroupsQuery.isLoading}
              onChange={(event) => {
                setWebsiteGroupFilterId(event.target.value);
              }}
              value={websiteGroupFilterId}
            >
              <option value="">All websites</option>
              {websiteGroups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name} ({group.website_count})
                </option>
              ))}
            </select>
          </label>
          <button
            aria-controls="website-filter-dialog"
            aria-expanded={filtersOpen}
            aria-haspopup="dialog"
            className="website-filter-trigger"
            onClick={openWebsiteFilters}
            type="button"
          >
            <SlidersHorizontal aria-hidden="true" size={15} strokeWidth={1.8} />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="website-active-filter-count">
                {activeFilterCount}
              </span>
            )}
          </button>
          <dialog
            aria-labelledby="website-filter-dialog-title"
            className="website-filter-dialog"
            id="website-filter-dialog"
            onCancel={(event) => {
              event.preventDefault();
              closeWebsiteFilters();
            }}
            onClick={(event) => {
              if (event.target === event.currentTarget) closeWebsiteFilters();
            }}
            ref={websiteFiltersDialogRef}
          >
            <div className="website-filter-modal">
              <header className="website-filter-modal-header">
                <h2 id="website-filter-dialog-title">Filter websites</h2>
                <div className="website-filter-modal-header-actions">
                  {draftActiveFilterCount > 0 && (
                    <button
                      className="website-clear-filters"
                      onClick={clearWebsiteFilters}
                      type="button"
                    >
                      <RotateCcw aria-hidden="true" size={13} />
                      Clear all
                    </button>
                  )}
                  <button
                    aria-label="Close website filters"
                    className="icon-button website-filter-close"
                    onClick={closeWebsiteFilters}
                    type="button"
                  >
                    <X aria-hidden="true" size={17} />
                  </button>
                </div>
              </header>
            <div
              aria-label="Website filters"
              className="website-filter-content"
              role="group"
            >
              <section className="website-filter-essentials">
                <div className="website-filter-section-heading">
                  <h2>Essentials</h2>
                  <p>The filters most searches start with.</p>
                </div>
                <div className="website-filter-essentials-grid">
                  <label className="website-filter-field">
                    <span className="website-filter-field-label">
                      Website type
                    </span>
                    <WebsiteFilterSelect
                      label="Website type"
                      onChange={(value) =>
                        updateDraftWebsiteFilter("pageType", value)
                      }
                      options={websiteTypeOptions}
                      value={draftWebsiteFilters.pageType}
                    />
                  </label>
                  <label className="website-filter-field">
                    <span className="website-filter-field-label">
                      Site topic
                    </span>
                    <WebsiteFilterSelect
                      label="Site topic"
                      onChange={(value) =>
                        updateDraftWebsiteFilter("category", value)
                      }
                      options={topicOptions}
                      value={draftWebsiteFilters.category}
                    />
                  </label>
                  <label className="website-filter-field">
                    <span className="website-filter-field-label">
                      Content rating
                    </span>
                    <WebsiteFilterSelect
                      label="Content rating"
                      onChange={(value) =>
                        updateDraftWebsiteFilter(
                          "contentRating",
                          contentRatings.find((rating) => rating === value) ??
                            "all",
                        )
                      }
                      options={contentRatingOptions}
                      value={draftWebsiteFilters.contentRating}
                    />
                  </label>
                  <label className="website-filter-field">
                    <span className="website-filter-field-label">
                      Content tag
                    </span>
                    <WebsiteFilterSelect
                      label="Content tag"
                      onChange={(value) =>
                        updateDraftWebsiteFilter(
                          "contentTag",
                          contentTags.find((tag) => tag === value) ?? "all",
                        )
                      }
                      options={contentTagOptions}
                      value={draftWebsiteFilters.contentTag}
                    />
                  </label>
                  <label className="website-filter-field">
                    <span className="website-filter-field-label">Status</span>
                    <WebsiteFilterSelect
                      label="Website status"
                      onChange={(value) => {
                        const nextStatus = websiteStatuses.find(
                          (status) => status === value,
                        );
                        updateDraftWebsiteFilter(
                          "statusFilter",
                          nextStatus ?? "all",
                        );
                      }}
                      options={websiteStatusOptions}
                      value={draftWebsiteFilters.statusFilter}
                    />
                  </label>
                  <label className="website-filter-field">
                    <span className="website-filter-field-label">
                      Discovery source
                    </span>
                    <WebsiteFilterSelect
                      label="Discovery source"
                      onChange={(value) =>
                        updateDraftWebsiteFilter("discoverySource", value)
                      }
                      options={discoverySourceOptions}
                      value={draftWebsiteFilters.discoverySource}
                    />
                  </label>
                  <label className="website-filter-field">
                    <span className="website-filter-field-label">
                      Top-Level Domain
                    </span>
                    <WebsiteFilterSelect
                      label="Top-Level Domain"
                      onChange={(value) =>
                        updateDraftWebsiteFilter("tldDomain", value)
                      }
                      options={tldDomainOptions}
                      value={draftWebsiteFilters.tldDomain}
                    />
                  </label>
                  <label className="website-filter-field website-filter-help-field">
                    <span className="website-filter-field-label">
                      Min. monthly visits
                    </span>
                    <input
                      aria-label="Minimum monthly visits"
                      min="0"
                      onChange={(event) =>
                        updateDraftWebsiteFilter(
                          "minimumMonthlyVisits",
                          event.target.value,
                        )
                      }
                      placeholder="e.g. 10,000"
                      type="number"
                      value={draftWebsiteFilters.minimumMonthlyVisits}
                    />
                    <span className="website-filter-help">
                      Estimated visits per month
                    </span>
                  </label>
                  <label className="website-filter-field website-filter-help-field">
                    <span className="website-filter-field-label">
                      Min. referring domains
                    </span>
                    <input
                      aria-label="Minimum referring domains"
                      min="0"
                      onChange={(event) =>
                        updateDraftWebsiteFilter(
                          "minimumReferringDomains",
                          event.target.value,
                        )
                      }
                      placeholder="e.g. 100"
                      type="number"
                      value={draftWebsiteFilters.minimumReferringDomains}
                    />
                    <span className="website-filter-help">
                      Unique sites that link to it
                    </span>
                  </label>
                  <WebsiteFilterRangeField
                    description="Authority score from 0 to 100. Leave blank for no limit."
                    label="Domain Rating (DR)"
                    maximumLabel="Maximum domain rating"
                    maximumValue={
                      draftWebsiteFilters.maximumAhrefsDomainRating
                    }
                    minimumLabel="Minimum domain rating"
                    minimumValue={
                      draftWebsiteFilters.minimumAhrefsDomainRating
                    }
                    onMaximumChange={(value) =>
                      updateDraftWebsiteFilter(
                        "maximumAhrefsDomainRating",
                        value,
                      )
                    }
                    onMinimumChange={(value) =>
                      updateDraftWebsiteFilter(
                        "minimumAhrefsDomainRating",
                        value,
                      )
                    }
                  />
                </div>
              </section>
              <section className="website-filter-more">
                <button
                  aria-controls="website-more-filters-content"
                  aria-expanded={moreFiltersOpen}
                  className="website-filter-more-toggle"
                  onClick={() =>
                    setMoreFiltersOpen((isOpen) => !isOpen)
                  }
                  type="button"
                >
                  <span className="website-filter-more-title">
                    <strong>More filters</strong>
                    <span>Services, geography, rank and PageSpeed</span>
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="website-filter-more-chevron"
                    size={17}
                  />
                </button>
                {moreFiltersOpen && (
                  <div
                    className="website-filter-more-content"
                    id="website-more-filters-content"
                  >
                    <section className="website-filter-subsection">
                      <h3>Services and price</h3>
                      <div className="website-filter-geography-grid">
                        <label className="website-filter-field website-filter-help-field">
                          <span className="website-filter-field-label">
                            Service type
                          </span>
                          <input
                            aria-label="Filter by service type"
                            maxLength={100}
                            onChange={(event) =>
                              updateDraftWebsiteFilter(
                                "serviceType",
                                event.target.value,
                              )
                            }
                            placeholder="e.g. web design"
                            type="search"
                            value={draftWebsiteFilters.serviceType}
                          />
                          <span className="website-filter-help">
                            Matches any service listed for a website
                          </span>
                        </label>
                        <label className="website-filter-field website-filter-help-field">
                          <span className="website-filter-field-label">
                            Direction
                          </span>
                          <WebsiteFilterSelect
                            label="Service direction"
                            onChange={(value) =>
                              updateDraftWebsiteFilter(
                                "serviceDirection",
                                value === "offers" || value === "seeks"
                                  ? value
                                  : "all",
                              )
                            }
                            options={serviceDirectionFilterOptions}
                            value={draftWebsiteFilters.serviceDirection}
                          />
                          <span className="website-filter-help">
                            Whether the business offers or seeks it
                          </span>
                        </label>
                        <label className="website-filter-field website-filter-help-field">
                          <span className="website-filter-field-label">
                            Price currency
                          </span>
                          <WebsiteFilterSelect
                            label="Service price currency"
                            onChange={(value) =>
                              updateDraftWebsiteFilter(
                                "serviceCurrency",
                                value,
                              )
                            }
                            options={serviceCurrencyFilterOptions}
                            value={draftWebsiteFilters.serviceCurrency}
                          />
                          <span className="website-filter-help">
                            Limits service matches to this currency
                          </span>
                        </label>
                        <div className="website-filter-field website-filter-help-field">
                          <span className="website-filter-field-label">
                            Price range
                          </span>
                          <div className="website-filter-range-values">
                            <label>
                              <span className="sr-only">
                                Minimum service price
                              </span>
                              <input
                                aria-label="Minimum service price"
                                min="0"
                                onChange={(event) =>
                                  updateDraftWebsiteFilter(
                                    "minimumServicePrice",
                                    event.target.value,
                                  )
                                }
                                placeholder="Min"
                                step="0.01"
                                type="number"
                                value={
                                  draftWebsiteFilters.minimumServicePrice
                                }
                              />
                            </label>
                            <span
                              aria-hidden="true"
                              className="website-filter-range-to"
                            >
                              to
                            </span>
                            <label>
                              <span className="sr-only">
                                Maximum service price
                              </span>
                              <input
                                aria-label="Maximum service price"
                                min="0"
                                onChange={(event) =>
                                  updateDraftWebsiteFilter(
                                    "maximumServicePrice",
                                    event.target.value,
                                  )
                                }
                                placeholder="Max"
                                step="0.01"
                                type="number"
                                value={
                                  draftWebsiteFilters.maximumServicePrice
                                }
                              />
                            </label>
                          </div>
                          <span className="website-filter-help">
                            Set a currency before filtering by price
                          </span>
                        </div>
                      </div>
                    </section>
                    <section className="website-filter-subsection">
                      <h3>Geography</h3>
                      <div className="website-filter-geography-grid">
                        <label className="website-filter-field website-filter-help-field">
                          <span className="website-filter-field-label">
                            Audience in
                          </span>
                          <WebsiteFilterSelect
                            label="Audience country"
                            onChange={(value) =>
                              updateDraftWebsiteFilter(
                                "audienceCountry",
                                value,
                              )
                            }
                            options={getCountryOptions(audienceCountries)}
                            value={draftWebsiteFilters.audienceCountry}
                          />
                          <span className="website-filter-help">
                            Where most visitors are located
                          </span>
                        </label>
                        <label className="website-filter-field website-filter-help-field">
                          <span className="website-filter-field-label">
                            Backlinks from
                          </span>
                          <WebsiteFilterSelect
                            label="Backlink country"
                            onChange={(value) =>
                              updateDraftWebsiteFilter(
                                "backlinkCountry",
                                value,
                              )
                            }
                            options={getCountryOptions(backlinkCountries)}
                            value={draftWebsiteFilters.backlinkCountry}
                          />
                          <span className="website-filter-help">
                            Where most of its backlinks come from
                          </span>
                        </label>
                        <label className="website-filter-field website-filter-help-field">
                          <span className="website-filter-field-label">
                            Top market (HypeStat)
                          </span>
                          <WebsiteFilterSelect
                            label="HypeStat country"
                            onChange={(value) =>
                              updateDraftWebsiteFilter("hypestatCountry", value)
                            }
                            options={getCountryOptions(hypestatCountries)}
                            value={draftWebsiteFilters.hypestatCountry}
                          />
                          <span className="website-filter-help">
                            Country listed in HypeStat&apos;s data
                          </span>
                        </label>
                      </div>
                    </section>
                    <section className="website-filter-subsection">
                      <h3>Rank and performance</h3>
                      <div className="website-filter-performance-grid">
                        <label className="website-filter-field website-filter-help-field website-filter-best-rank">
                          <span className="website-filter-field-label">
                            Best global rank
                          </span>
                          <input
                            aria-label="Maximum global rank"
                            min="1"
                            onChange={(event) =>
                              updateDraftWebsiteFilter(
                                "maximumGlobalRank",
                                event.target.value,
                              )
                            }
                            placeholder="e.g. 50,000"
                            type="number"
                            value={draftWebsiteFilters.maximumGlobalRank}
                          />
                          <span className="website-filter-help">
                            Rank number or better. 50,000 shows the top 50k sites.
                          </span>
                        </label>
                        <div className="website-filter-field website-filter-device">
                          <span className="website-filter-field-label">
                            PageSpeed device
                          </span>
                          <div
                            aria-label="PageSpeed device"
                            className="website-filter-segmented"
                          >
                            {pageSpeedStrategyOptions.map((option) => (
                              <button
                                aria-pressed={
                                  draftWebsiteFilters.pageSpeedStrategy ===
                                  option.value
                                }
                                className={
                                  draftWebsiteFilters.pageSpeedStrategy ===
                                  option.value
                                    ? "is-selected"
                                    : undefined
                                }
                                key={option.value}
                                onClick={() => {
                                  if (
                                    option.value === "desktop" ||
                                    option.value === "mobile"
                                  ) {
                                    updateDraftWebsiteFilter(
                                      "pageSpeedStrategy",
                                      option.value,
                                    );
                                  }
                                }}
                                type="button"
                              >
                                {option.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <label className="website-filter-field website-filter-category">
                          <span className="website-filter-field-label">
                            PageSpeed category
                          </span>
                          <WebsiteFilterSelect
                            label="PageSpeed category"
                            onChange={(value) => {
                              const selectedCategory = pageSpeedCategories.find(
                                (option) => option.key === value,
                              )?.key;
                              if (selectedCategory) {
                                updateDraftWebsiteFilter(
                                  "pageSpeedCategory",
                                  selectedCategory,
                                );
                              }
                            }}
                            options={pageSpeedCategoryOptions}
                            value={draftWebsiteFilters.pageSpeedCategory}
                          />
                        </label>
                        <WebsiteFilterRangeField
                          description="Lighthouse score from 0 to 100."
                          label="Score range"
                          maximumLabel="Maximum PageSpeed score"
                          maximumValue={
                            draftWebsiteFilters.maximumPageSpeedScore
                          }
                          minimumLabel="Minimum PageSpeed score"
                          minimumValue={
                            draftWebsiteFilters.minimumPageSpeedScore
                          }
                          onMaximumChange={(value) =>
                            updateDraftWebsiteFilter(
                              "maximumPageSpeedScore",
                              value,
                            )
                          }
                          onMinimumChange={(value) =>
                            updateDraftWebsiteFilter(
                              "minimumPageSpeedScore",
                              value,
                            )
                          }
                        />
                      </div>
                    </section>
                  </div>
                )}
              </section>
            </div>
              <footer className="website-filter-modal-footer">
                <span>
                  {draftActiveFilterCount === 0
                    ? "No filters selected"
                    : `${draftActiveFilterCount} selected`}
                </span>
                <button
                  className="button button-primary"
                  onClick={applyWebsiteFilters}
                  type="button"
                >
                  Apply filters
                </button>
              </footer>
            </div>
          </dialog>
          <div className="website-mobile-sort-control">
            <WebsiteFilterSelect
              label="Sort websites by"
              onChange={(value) => {
                const key = websiteSortOptions.find(
                  (option) => option.key === value,
                )?.key;
                setSort((current) =>
                  key
                    ? {
                        key,
                        direction:
                          current?.key === key
                            ? current.direction
                            : "ascending",
                      }
                    : null,
                );
              }}
              options={[
                { value: "", label: "Default order" },
                ...websiteSortOptions.map(({ key, label }) => ({
                  value: key,
                  label,
                })),
              ]}
              value={sort?.key ?? ""}
            />
            <button
              aria-label={
                sort
                  ? `Sort ${sort.direction === "ascending" ? "descending" : "ascending"}`
                  : "Sort direction unavailable for default order"
              }
              className="website-mobile-sort-direction"
              disabled={!sort}
              onClick={() =>
                setSort((current) =>
                  current
                    ? {
                        ...current,
                        direction:
                          current.direction === "ascending"
                            ? "descending"
                            : "ascending",
                      }
                    : null,
                )
              }
              title={
                sort
                  ? `Currently ${sort.direction}; tap to reverse`
                  : "Choose a sort field first"
              }
              type="button"
            >
              {sort?.direction === "descending" ? "↓" : "↑"}
            </button>
          </div>
          <div className="website-registry-actions">
            <button
              className="button button-primary website-add-button"
              onClick={() => setCrawlDialogOpen(true)}
              type="button"
            >
              <Plus aria-hidden="true" size={15} strokeWidth={2} />
              <span>Add websites</span>
            </button>
            <details className="website-columns-menu">
              <summary>
                <Columns3 aria-hidden="true" size={15} strokeWidth={1.8} />
                <span>Columns</span>
                <ChevronDown aria-hidden="true" size={14} strokeWidth={1.8} />
              </summary>
              <div aria-label="Choose visible website columns" className="website-columns-popover">
                <div className="website-columns-heading">
                  <strong>Visible columns</strong>
                  <button onClick={resetWebsiteColumns} type="button">
                    Reset
                  </button>
                </div>
                {websiteColumnGroups.map((group) => (
                  <fieldset className="website-columns-group" key={group.label}>
                    <legend>{group.label}</legend>
                    {group.columns.map(({ id, label }) => (
                      <label key={id}>
                        <input
                          checked={visibleWebsiteColumns.includes(id)}
                          onChange={(event) =>
                            setWebsiteColumnVisibility(id, event.target.checked)
                          }
                          type="checkbox"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </fieldset>
                ))}
                <p className="website-columns-fixed-note">
                  Website, email, phone and row actions are always shown.
                </p>
              </div>
            </details>
            <div className="website-enrichment-menu">
              <button
                aria-haspopup="dialog"
                className="website-enrichment-trigger"
                onClick={() => {
                  setEnrichmentMenuOpen(true);
                  enrichmentDialogRef.current?.showModal();
                }}
                type="button"
              >
                <Sparkles aria-hidden="true" size={15} />
                <span>Enrichment</span>
                <ChevronDown
                  aria-hidden="true"
                  className={enrichmentMenuOpen ? "is-open" : undefined}
                  size={14}
                />
              </button>
            </div>
          </div>
        </div>
        <dialog
          aria-labelledby="website-enrichment-title"
          className="website-enrichment-dialog"
          onCancel={(event) => {
            event.preventDefault();
            setEnrichmentMenuOpen(false);
            enrichmentDialogRef.current?.close();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setEnrichmentMenuOpen(false);
              enrichmentDialogRef.current?.close();
            }
          }}
          ref={enrichmentDialogRef}
        >
          <div className="website-enrichment-modal">
            <header className="website-enrichment-heading">
              <div>
                <strong id="website-enrichment-title">Fill missing data</strong>
                <p>
                  Counts cover all saved websites and include work already in
                  progress.
                </p>
              </div>
              <button
                aria-label="Close enrichment"
                className="icon-button"
                onClick={() => {
                  setEnrichmentMenuOpen(false);
                  enrichmentDialogRef.current?.close();
                }}
                type="button"
              >
                <X aria-hidden="true" size={17} />
              </button>
            </header>
            {enrichmentCountsQuery.isError && (
              <div className="website-enrichment-error" role="alert">
                <span>Couldn’t load missing counts.</span>
                <button
                  className="website-enrichment-retry"
                  onClick={() => void enrichmentCountsQuery.refetch()}
                  type="button"
                >
                  Retry
                </button>
              </div>
            )}
            {enrichmentCountsQuery.isLoading && (
              <p aria-live="polite" className="website-enrichment-loading">
                Loading missing counts…
              </p>
            )}
            <div className="website-enrichment-options">
              {enrichmentActions.map((action) => (
                <button
                  aria-label={
                    action.count === undefined
                      ? action.label
                      : `${action.label}, ${formatMissingCount(action.count, action.countItem)}`
                  }
                  className="website-enrichment-option"
                  disabled={
                    registryBulkActionPending ||
                    action.count === 0 ||
                    (action.count === undefined &&
                      !enrichmentCountsQuery.isError)
                  }
                  key={action.label}
                  onClick={() => {
                    setEnrichmentMenuOpen(false);
                    enrichmentDialogRef.current?.close();
                    action.run();
                  }}
                  type="button"
                >
                  <span className="website-enrichment-option-copy">
                    <span className="website-enrichment-option-title">
                      {action.pending ? action.pendingLabel : action.label}
                    </span>
                    <span className="website-enrichment-option-description">
                      {action.description}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="website-enrichment-count"
                  >
                    {action.count === undefined ? "—" : action.count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </dialog>

        {selectedCount > 0 && (
          <div
            aria-label="Selected website actions"
            className="website-bulk-toolbar"
            role="region"
          >
            <div className="website-bulk-selection-summary">
              <span className="website-bulk-selection-value">
                {selectedCount}
              </span>
              <span className="website-bulk-selection-label">
                website{selectedCount === 1 ? "" : "s"} selected
              </span>
              <button
                aria-label="Clear selected websites"
                className="website-clear-selection"
                disabled={
                  batchStatusMutation.isPending ||
                  websiteGroupMutationPending ||
                  excludeSelectedWebsitesMutation.isPending
                }
                onClick={() => {
                  setSelectedWebsiteRecords(new Map());
                  setBulkStatus("");
                }}
                type="button"
              >
                <X aria-hidden="true" size={14} />
                <span>Clear</span>
              </button>
            </div>
            <div className="website-bulk-actions">
              <div className="website-bulk-status-actions">
                <label className="website-bulk-status">
                  <span>Set status</span>
                  <select
                    aria-label="Status to apply to selected websites"
                    disabled={
                      batchStatusMutation.isPending ||
                      websiteGroupMutationPending ||
                      excludeSelectedWebsitesMutation.isPending
                    }
                    onChange={(event) => {
                      const nextStatus = websiteStatuses.find(
                        (value) => value === event.target.value,
                      );
                      setBulkStatus(nextStatus ?? "");
                    }}
                    value={bulkStatus}
                  >
                    <option value="">Choose status…</option>
                    {websiteStatuses.map((value) => (
                      <option key={value} value={value}>
                        {formatWebsiteStatus(value)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="button button-primary website-bulk-apply-button"
                  disabled={
                    !bulkStatus ||
                    batchStatusMutation.isPending ||
                    websiteGroupMutationPending ||
                    excludeSelectedWebsitesMutation.isPending
                  }
                  onClick={changeSelectedWebsiteStatus}
                  type="button"
                >
                  {batchStatusMutation.isPending ? (
                    "Applying…"
                  ) : (
                    "Apply"
                  )}
                </button>
              </div>
              <div aria-hidden="true" className="website-bulk-divider" />
              <button
                aria-label="Manage groups for selected websites"
                className="button button-secondary website-bulk-group-button"
                disabled={
                  batchStatusMutation.isPending ||
                  websiteGroupMutationPending ||
                  excludeSelectedWebsitesMutation.isPending
                }
                onClick={openWebsiteGroupDialog}
                title="Manage groups"
                type="button"
              >
                <span>
                  {websiteGroupMutationPending
                    ? "Updating…"
                    : "Manage groups"}
                </span>
              </button>
              <button
                aria-label={`Create an email campaign from ${selectedCount} selected website${selectedCount === 1 ? "" : "s"}`}
                className="website-bulk-campaign-button"
                disabled={
                  batchStatusMutation.isPending ||
                  websiteGroupMutationPending ||
                  excludeSelectedWebsitesMutation.isPending
                }
                onClick={createCampaignFromSelectedWebsites}
                title="Create an email campaign from the selected websites"
                type="button"
              >
                Email campaign
              </button>
              <button
                aria-label={`Exclude ${selectedCount} selected website${selectedCount === 1 ? "" : "s"}`}
                className="website-bulk-exclude-button"
                disabled={
                  batchStatusMutation.isPending ||
                  websiteGroupMutationPending ||
                  excludeSelectedWebsitesMutation.isPending
                }
                onClick={() => openBulkActionConfirmation("exclude")}
                title="Exclude selected websites"
                type="button"
              >
                <span>
                  {excludeSelectedWebsitesMutation.isPending
                    ? "Excluding…"
                    : "Exclude"}
                </span>
              </button>
            </div>
          </div>
        )}

        {batchStatusMutation.isError && (
          <div className="alert alert-error" role="alert">
            Could not update website statuses:{" "}
            {batchStatusMutation.error.message}
          </div>
        )}
        {updateMutation.isError && (
          <div className="alert alert-error" role="alert">
            Could not update website: {updateMutation.error.message}
          </div>
        )}
        {createWebsiteGroupMutation.isSuccess && (
          <div className="alert alert-success" role="status">
            Created website group{" "}
            <strong>{createWebsiteGroupMutation.data.name}</strong> with the
            selected websites.
          </div>
        )}
        {websiteGroupMembersMutation.isSuccess && (
          <div className="alert alert-success" role="status">
            {websiteGroupAction === "ungroup"
              ? "Ungrouped"
              : websiteGroupAction === "move"
                ? "Moved"
                : "Added"}{" "}
            {websiteGroupMembersMutation.data.updated_count} website
            {websiteGroupMembersMutation.data.updated_count === 1 ? "" : "s"}{" "}
            {websiteGroupAction === "ungroup"
              ? "from their groups."
              : `to ${selectedWebsiteGroup?.name ?? "the selected group"}.`}
          </div>
        )}
        {reclassifyMutation.isError && (
          <div className="alert alert-error" role="alert">
            Could not queue website classification:{" "}
            {reclassifyMutation.error.message}
          </div>
        )}
        {reclassifyMutation.isSuccess && (
          <div className="alert alert-success" role="status">
            Queued background classification for{" "}
            {reclassifyMutation.data.domain}.
          </div>
        )}
        {reclassifyAllMutation.isError && (
          <div className="alert alert-error" role="alert">
            Could not queue missing website classifications:{" "}
            {reclassifyAllMutation.error.message}
          </div>
        )}
        {reclassifyAllMutation.isSuccess && (
          <div className="alert alert-success" role="status">
            Queued{" "}
            {reclassifyAllMutation.data.queued_count} of{" "}
            {reclassifyAllMutation.data.eligible_count} eligible websites.
            {reclassifyAllMutation.data.already_queued_count > 0 &&
              ` ${reclassifyAllMutation.data.already_queued_count} already queued.`}
            {reclassifyAllMutation.data.skipped_count > 0 &&
              ` Skipped ${reclassifyAllMutation.data.skipped_count} because saved crawl data was missing.`}
          </div>
        )}
        {websiteStatsQuery.isError && (
          <div className="alert alert-error" role="alert">
            Could not load website totals: {websiteStatsQuery.error.message}{" "}
            <button
              className="button button-secondary"
              onClick={() => void websiteStatsQuery.refetch()}
              type="button"
            >
              Retry totals
            </button>
          </div>
        )}
        {facetsQuery.isError && (
          <div className="alert alert-error" role="alert">
            Could not load website filter options: {facetsQuery.error.message}{" "}
            <button
              className="button button-secondary"
              onClick={() => void facetsQuery.refetch()}
              type="button"
            >
              Retry filters
            </button>
          </div>
        )}

        {websitesQuery.isError ? (
          <div className="query-error" role="alert">
            <strong>Could not load websites.</strong>
            <span>{websitesQuery.error.message}</span>
            <button
              className="button button-secondary"
              onClick={() => void websitesQuery.refetch()}
              type="button"
            >
              Try again
            </button>
          </div>
        ) : websitesQuery.isLoading ? (
          <PageLoading
            className="website-registry-simple-loading"
            label="Loading websites"
            variant="simple"
          />
        ) : pageWebsites.length === 0 ? (
          <div className="empty-state table-state">
            <span className="empty-symbol" aria-hidden="true">↗</span>
            <strong>
              {websiteCount === 0
                ? "No websites registered yet"
                : "No websites match your filters"}
            </strong>
            {websiteCount === 0 ? (
              <button
                className="button button-primary"
                onClick={() => setCrawlDialogOpen(true)}
                type="button"
              >
                <Plus aria-hidden="true" size={15} strokeWidth={2} />
                Add websites
              </button>
            ) : websiteCount !== undefined ? (
              <span>Try another search or site type.</span>
            ) : null}
          </div>
        ) : (
          <>
            <div
              aria-label="Website registry"
              className="table-scroll website-table-scroll"
              onScroll={(event) => {
                const element = event.currentTarget;
                if (websiteScrollTimerRef.current !== null) {
                  window.clearTimeout(websiteScrollTimerRef.current);
                }
                websiteScrollTimerRef.current = window.setTimeout(() => {
                  websiteScrollTimerRef.current = null;
                  snapWebsiteTableToColumn(element);
                }, 120);
                if (
                  element.scrollHeight -
                    element.scrollTop -
                    element.clientHeight <
                  800 &&
                  hasNextPage &&
                  !isFetchingNextPage
                ) {
                  void fetchNextPage();
                }
              }}
              tabIndex={0}
              data-hidden-columns={allWebsiteColumns
                .filter((column) => !visibleWebsiteColumns.includes(column))
                .join(" ")}
            >
              <table>
                <thead>
                  <tr>
                    <th className="website-row-number" scope="col">
                      <span className="website-selection-heading">
                        <input
                          aria-label={
                            allPageSelected
                              ? `Deselect all ${pageWebsites.length} websites on this page`
                              : `Select all ${pageWebsites.length} websites on this page`
                          }
                          checked={allPageSelected}
                          disabled={
                            batchStatusMutation.isPending ||
                            websiteGroupMutationPending ||
                            excludeSelectedWebsitesMutation.isPending ||
                            pageWebsites.length === 0
                          }
                          onChange={toggleFilteredSelection}
                          ref={selectFilteredRef}
                          type="checkbox"
                          title="Select all websites on this page"
                        />
                        <span aria-hidden="true">#</span>
                      </span>
                    </th>
                    <SortableHeader
                      label="Website"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="website"
                    />
                    <SortableHeader
                      column="emails"
                      label="Emails"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="emails"
                    />
                    <th data-column="phones" scope="col">
                      Phone numbers
                    </th>
                    <th data-column="outreach_from" scope="col">
                      Outreach from
                    </th>
                    <SortableHeader
                      column="keywords"
                      label="Keywords"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="keywords"
                    />
                    <SortableHeader
                      column="website_type"
                      label="Website type"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="website_type"
                    />
                    <SortableHeader
                      column="content_rating"
                      label="Content rating"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="content_rating"
                    />
                    <SortableHeader
                      column="content_tags"
                      label="Content tags"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="content_tags"
                    />
                    <SortableHeader
                      column="site_topic"
                      label="Site topic"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="site_topic"
                    />
                    <SortableHeader
                      column="service"
                      label="Service"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="service"
                    />
                    <SortableHeader
                      column="service_price"
                      label="Price"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="service_price"
                    />
                    <SortableHeader
                      column="hypestat_monthly_visits"
                      label="Est. monthly visits"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="hypestat_monthly_visits"
                    />
                    <SortableHeader
                      column="hypestat_referring_domains"
                      label="Referring domains"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="hypestat_referring_domains"
                    />
                    <SortableHeader
                      column="hypestat_global_rank"
                      label="HypeStat global rank"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="hypestat_global_rank"
                    />
                    <SortableHeader
                      column="hypestat_country"
                      label="Country"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="hypestat_country"
                    />
                    <SortableHeader
                      column="hypestat_backlink_countries"
                      label="Referring domains by country"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="hypestat_backlink_countries"
                    />
                    <SortableHeader
                      column="hypestat_audience_countries"
                      label="Audience countries"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="hypestat_audience_countries"
                    />
                    <SortableHeader
                      column="language"
                      label="Language"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="language"
                    />
                    <SortableHeader
                      column="crawled_at"
                      label="Crawled at"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="crawled_at"
                    />
                    <SortableHeader
                      column="ahrefs_domain_rating"
                      label="DR"
                      onSort={toggleSort}
                      sort={sort}
                      sortKey="ahrefs_domain_rating"
                    />
                    {pageSpeedSortOptions.map(({ key, label }) => (
                      <SortableHeader
                        column={key}
                        key={key}
                        label={label}
                        onSort={toggleSort}
                        sort={sort}
                        sortKey={key}
                      />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageWebsites.map((website, index) => (
                    <tr
                      className={`website-mobile-card${selectedWebsiteIds.has(website.id) ? " is-selected" : ""}`}
                      key={website.id}
                    >
                      <td className="website-row-number">
                        <span className="website-selection-row">
                          <input
                            aria-label={`Select ${website.domain}`}
                            checked={selectedWebsiteIds.has(website.id)}
                            disabled={
                              batchStatusMutation.isPending ||
                              websiteGroupMutationPending ||
                              excludeSelectedWebsitesMutation.isPending
                            }
                            onChange={() =>
                              toggleWebsiteSelection(website)
                            }
                            type="checkbox"
                          />
                          <span>
                            {index + 1}
                          </span>
                        </span>
                      </td>
                      <td className="website-url-cell" data-label="Website">
                        <span className="website-domain-links">
                          <span
                            aria-hidden="true"
                            className="website-mobile-row-number"
                          >
                            {index + 1}
                          </span>
                          <span
                            aria-hidden="true"
                            className="website-favicon-badge"
                          >
                            {website.domain.charAt(0).toUpperCase()}
                            {website.favicon_url && (
                              <Image
                                alt=""
                                className="website-favicon-image"
                                height={16}
                                onError={(event) => {
                                  event.currentTarget.style.visibility = "hidden";
                                }}
                                src={website.favicon_url}
                                unoptimized
                                width={16}
                              />
                            )}
                          </span>
                          <Link
                            className="website-domain-link"
                            href={`/websites/${website.id}`}
                            title={`View details for ${website.domain}`}
                          >
                            {website.domain}
                          </Link>
                          <WebsiteStatusMenu
                            disabled={
                              updateMutation.isPending ||
                              websiteGroupMutationPending ||
                              batchStatusMutation.isPending ||
                              reclassifyMutation.isPending ||
                              reclassifyAllMutation.isPending
                            }
                            onChange={(status) =>
                              updateWebsiteField(website.id, { status })
                            }
                            website={website}
                          />
                          <a
                            aria-label={`Open ${website.domain} in a new tab`}
                            className="website-external-link"
                            href={website.website_url}
                            rel="noopener noreferrer"
                            target="_blank"
                            title="Open website in a new tab"
                          >
                            <span aria-hidden="true">↗</span>
                          </a>
                          <span className="website-mobile-row-actions">
                            <WebsiteRowActionsMenu
                              disabled={
                                excludeSelectedWebsitesMutation.isPending ||
                                reindexWebsiteMutation.isPending
                              }
                              onExclude={() =>
                                openSingleExcludeConfirmation(website)
                              }
                              onReindex={() =>
                                reindexWebsiteMutation.mutate(website)
                              }
                              website={website}
                            />
                          </span>
                        </span>
                      </td>
                      <td
                        className="website-emails-cell"
                        data-column="emails"
                        data-label="Emails"
                        data-has-value={website.emails.length > 0}
                      >
                        {website.emails.length ? (
                          <div
                            aria-label={`Emails for ${website.domain}`}
                            className="website-table-emails"
                            title={website.emails.join("\n")}
                          >
                            {(
                              expandedEmailWebsiteIds.has(website.id)
                                ? website.emails
                                : website.emails.slice(0, 1)
                            ).map((email) => (
                              <span key={email}>{email}</span>
                            ))}
                            {website.emails.length > 1 && (
                              <button
                                aria-expanded={expandedEmailWebsiteIds.has(
                                  website.id,
                                )}
                                aria-label={
                                  expandedEmailWebsiteIds.has(website.id)
                                    ? `Show fewer emails for ${website.domain}`
                                    : `Show ${website.emails.length - 1} more emails for ${website.domain}`
                                }
                                className="website-table-expand-toggle"
                                onClick={() =>
                                  setExpandedEmailWebsiteIds((current) => {
                                    const next = new Set(current);
                                    if (next.has(website.id)) {
                                      next.delete(website.id);
                                    } else {
                                      next.add(website.id);
                                    }
                                    return next;
                                  })
                                }
                                type="button"
                              >
                                {expandedEmailWebsiteIds.has(website.id)
                                  ? "Show less"
                                  : `+${website.emails.length - 1} more`}
                              </button>
                            )}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td
                        className="website-phones-cell"
                        data-column="phones"
                        data-label="Phone numbers"
                        data-has-value={website.phones.length > 0}
                      >
                        {website.phones.length ? (
                          <div
                            aria-label={`Phone numbers for ${website.domain}`}
                            className="website-table-phones"
                            title={website.phones.join("\n")}
                          >
                            {(
                              expandedPhoneWebsiteIds.has(website.id)
                                ? website.phones
                                : website.phones.slice(0, 1)
                            ).map((phone) => (
                              <span key={phone}>{phone}</span>
                            ))}
                            {website.phones.length > 1 && (
                              <button
                                aria-expanded={expandedPhoneWebsiteIds.has(
                                  website.id,
                                )}
                                aria-label={
                                  expandedPhoneWebsiteIds.has(website.id)
                                    ? `Show fewer phone numbers for ${website.domain}`
                                    : `Show ${website.phones.length - 1} more phone numbers for ${website.domain}`
                                }
                                className="website-table-expand-toggle"
                                onClick={() =>
                                  setExpandedPhoneWebsiteIds((current) => {
                                    const next = new Set(current);
                                    if (next.has(website.id)) {
                                      next.delete(website.id);
                                    } else {
                                      next.add(website.id);
                                    }
                                    return next;
                                  })
                                }
                                type="button"
                              >
                                {expandedPhoneWebsiteIds.has(website.id)
                                  ? "Show less"
                                  : `+${website.phones.length - 1} more`}
                              </button>
                            )}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td
                        className="website-outreach-cell"
                        data-column="outreach_from"
                        data-label="Outreach from"
                        data-has-value={Boolean(website.outreach_from_email)}
                      >
                        {website.outreach_from_email ? (
                          <span
                            className="website-outreach-email"
                            title={website.outreach_from_email}
                          >
                            {website.outreach_from_email}
                          </span>
                        ) : (
                          <span className="website-outreach-empty">
                            Not contacted
                          </span>
                        )}
                      </td>
                      <td
                        className="website-keywords-cell"
                        data-column="keywords"
                        data-label="Keywords"
                        data-has-value={
                          website.corpus_words.length > 0
                        }
                      >
                        <div
                          aria-label={`Corpus keywords for ${website.domain}`}
                          className="website-row-keywords"
                        >
                          {website.corpus_status === "pending" ? (
                            <Link
                              className="website-row-keywords-empty"
                              href="/jobs?tab=keywords"
                            >
                              Generating keywords · View queue
                            </Link>
                          ) : website.corpus_status === "failed" ? (
                            <Link
                              className="website-row-keywords-empty"
                              href="/jobs?tab=keywords"
                            >
                              Keyword generation failed · View queue
                            </Link>
                          ) : website.corpus_status === "ready" &&
                            website.corpus_words.length > 0 ? (
                            website.corpus_words.slice(0, 5).map((stat) => (
                              <span
                                className="website-keyword-chip"
                                key={stat.word}
                                title={`Analysis score: ${stat.score.toFixed(2)}${stat.is_phrase ? " · phrase" : ""}`}
                              >
                                {stat.word}
                                {stat.is_phrase && (
                                  <small className="website-keyword-phrase">
                                    phrase
                                  </small>
                                )}
                              </span>
                            ))
                          ) : website.corpus_status === "ready" ? (
                            <span className="website-row-keywords-empty">
                              No keywords found
                            </span>
                          ) : (
                            <Link
                              className="website-row-keywords-empty"
                              href="/jobs?tab=keywords"
                            >
                              Keywords unavailable · View queue
                            </Link>
                          )}
                        </div>
                      </td>
                      <td
                        data-column="website_type"
                        data-has-value={Boolean(website.page_type)}
                        data-label="Website type"
                      >
                        <div className="website-type-recompute-control">
                          <select
                            aria-label={`Website type for ${website.domain}`}
                            className="website-review-select"
                            disabled={
                              updateMutation.isPending ||
                              websiteGroupMutationPending ||
                              reclassifyMutation.isPending ||
                              reclassifyAllMutation.isPending
                            }
                            onChange={(event) =>
                              updateWebsiteField(website.id, {
                                page_type:
                                  pageTypes.find(
                                    (value) => value === event.target.value,
                                  ) ?? null,
                              })
                            }
                            value={website.page_type ?? ""}
                          >
                            <option value="">Unclassified</option>
                            {pageTypes.map((value) => (
                              <option key={value} value={value}>
                                {formatSiteType(value)}
                              </option>
                            ))}
                          </select>
                          <button
                            aria-label={`Recompute Website Type and Site Topic for ${website.domain}`}
                            aria-busy={
                              reclassifyMutation.isPending &&
                              reclassifyMutation.variables === website.id
                            }
                            className="icon-button website-recompute-button"
                            disabled={
                              updateMutation.isPending ||
                              websiteGroupMutationPending ||
                              reclassifyMutation.isPending ||
                              reclassifyAllMutation.isPending
                            }
                            onClick={() => reclassifyMutation.mutate(website.id)}
                            title="Recompute Website Type and Site Topic from saved indexed data without re-indexing."
                            type="button"
                          >
                            ↻
                          </button>
                        </div>
                      </td>
                      <td
                        data-column="content_rating"
                        data-has-value={website.content_rating !== null}
                        data-label="Content rating"
                      >
                        {website.content_rating === "18_PLUS" && (
                          <span
                            aria-label="18 plus content rating"
                            className="website-content-rating-badge"
                          >
                            18+
                          </span>
                        )}
                        <select
                          aria-label={`Content rating for ${website.domain}`}
                          className="website-review-select"
                          disabled={updateMutation.isPending}
                          onChange={(event) =>
                            updateWebsiteField(website.id, {
                              content_rating:
                                contentRatings.find(
                                  (rating) => rating === event.target.value,
                                ) ?? null,
                            })
                          }
                          value={website.content_rating ?? ""}
                        >
                          <option value="">Unrated</option>
                          {contentRatings.map((rating) => (
                            <option key={rating} value={rating}>
                              {formatContentRating(rating)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td
                        data-column="content_tags"
                        data-has-value={website.content_tags.length > 0}
                        data-label="Content tags"
                      >
                        <input
                          aria-label={`Content tags for ${website.domain}`}
                          className="website-review-input"
                          disabled={updateMutation.isPending}
                          onBlur={() => {
                            const values = (
                              contentTagDrafts[website.id] ??
                              website.content_tags.join(", ")
                            )
                              .split(",")
                              .map((value) => value.trim().toLowerCase())
                              .filter(Boolean);
                            const invalidTags = values.filter(
                              (value) => !contentTags.includes(value as ContentTag),
                            );
                            if (invalidTags.length > 0) {
                              showToast({
                                type: "error",
                                title: "Unknown content tag",
                                message: `Choose from the supported tags: ${contentTags.join(", ")}.`,
                              });
                              setContentTagDrafts((drafts) => ({
                                ...drafts,
                                [website.id]: website.content_tags.join(", "),
                              }));
                              return;
                            }
                            const tags = values as ContentTag[];
                            const uniqueTags = [...new Set(tags)];
                            if (
                              uniqueTags.join(", ") !==
                              website.content_tags.join(", ")
                            ) {
                              updateWebsiteField(website.id, {
                                content_tags: uniqueTags,
                              });
                            }
                          }}
                          onChange={(event) =>
                            setContentTagDrafts((drafts) => ({
                              ...drafts,
                              [website.id]: event.target.value,
                            }))
                          }
                          placeholder="nudity, gambling"
                          value={
                            contentTagDrafts[website.id] ??
                            website.content_tags.join(", ")
                          }
                        />
                      </td>
                      <td
                        data-column="site_topic"
                        data-has-value={website.site_topic.length > 0}
                        data-label="Site topic"
                      >
                        <input
                          aria-label={`Site topic for ${website.domain}`}
                          className="website-review-input"
                          disabled={
                            updateMutation.isPending ||
                            websiteGroupMutationPending ||
                            reclassifyMutation.isPending ||
                            reclassifyAllMutation.isPending
                          }
                          onBlur={() => {
                            const topics = (
                              topicDrafts[website.id] ??
                              website.site_topic.join(", ")
                            )
                              .split(",")
                              .map((value) => value.trim())
                              .filter(Boolean);
                            if (
                              topics.join(", ") !==
                              website.site_topic.join(", ")
                            ) {
                              updateWebsiteField(website.id, {
                                site_topic: topics,
                              });
                            }
                          }}
                          onChange={(event) =>
                            setTopicDrafts((drafts) => ({
                              ...drafts,
                              [website.id]: event.target.value,
                            }))
                          }
                          placeholder="food, furniture"
                          value={
                            topicDrafts[website.id] ??
                            website.site_topic.join(", ")
                          }
                        />
                      </td>
                      <td
                        data-column="service"
                        data-has-value={website.services.length > 0}
                        data-label="Service"
                      >
                        <button
                          aria-label={`Manage services for ${website.domain}`}
                          className="website-service-cell-button"
                          disabled={replaceWebsiteServicesMutation.isPending}
                          onClick={() => {
                            replaceWebsiteServicesMutation.reset();
                            setServiceEditorWebsite(website);
                          }}
                          type="button"
                        >
                          {website.services.length > 0 ? (
                            <>
                              <span className="website-service-cell-main">
                                <span className="website-service-cell-name">
                                  {website.services[0].service_type}
                                </span>
                                <span className="website-service-cell-direction">
                                  {website.services[0].direction === "offers"
                                    ? "Offers"
                                    : "Seeks"}
                                </span>
                              </span>
                              {website.services.length > 1 && (
                                <span className="website-service-cell-more">
                                  +{website.services.length - 1} more
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="website-service-cell-empty">
                              Add service
                            </span>
                          )}
                        </button>
                      </td>
                      <td
                        data-column="service_price"
                        data-label="Price"
                        data-has-value={
                          website.services.some(
                            (service) =>
                              service.amount !== null &&
                              service.currency_code !== null,
                          )
                        }
                      >
                        {website.services.length > 0 ? (
                          <div className="website-service-price-cell">
                            {website.services[0].amount !== null &&
                            website.services[0].currency_code ? (
                              <>
                                {website.services[0].direction === "seeks" && (
                                  <span className="website-service-price-kind">
                                    Budget
                                  </span>
                                )}
                                <span className="website-service-cell-price">
                                  {website.services[0].currency_code}{" "}
                                  {Number(
                                    website.services[0].amount,
                                  ).toLocaleString(undefined, {
                                    maximumFractionDigits: 2,
                                  })}
                                  {website.services[0].price_basis &&
                                    ` / ${website.services[0].price_basis.replace(/_/g, " ")}`}
                                </span>
                              </>
                            ) : (
                              <span className="website-service-cell-empty">
                                Not specified
                              </span>
                            )}
                            {website.services.length > 1 && (
                              <span className="website-service-cell-more">
                                +{website.services.length - 1} more
                              </span>
                            )}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td
                        data-column="hypestat_monthly_visits"
                        data-label="Monthly visits"
                        data-has-value={
                          website.hypestat_monthly_visits !== null
                        }
                      >
                        {formatTableNumber(website.hypestat_monthly_visits)}
                      </td>
                      <td
                        data-column="hypestat_referring_domains"
                        data-label="Referring domains"
                        data-has-value={
                          website.hypestat_referring_domains !== null
                        }
                      >
                        {formatTableNumber(website.hypestat_referring_domains)}
                      </td>
                      <td
                        data-column="hypestat_global_rank"
                        data-label="Global rank"
                        data-has-value={website.hypestat_global_rank !== null}
                      >
                        {formatTableNumber(website.hypestat_global_rank)}
                      </td>
                      <td
                        data-column="hypestat_country"
                        data-has-value={Boolean(website.hypestat_country)}
                        data-label="Country"
                      >
                        {website.hypestat_country ?? "—"}
                      </td>
                      <td
                        className="website-hypestat-country-cell"
                        data-column="hypestat_backlink_countries"
                        data-label="Backlinks by country"
                        data-has-value={
                          website.hypestat_referring_domains_by_country.length >
                          0
                        }
                      >
                        {website.hypestat_referring_domains_by_country.length ? (
                          [...website.hypestat_referring_domains_by_country]
                            .sort((left, right) => right.domains - left.domains)
                            .slice(0, 3)
                            .map(({ country, domains }) => (
                              <span key={country}>
                                {country}: {formatTableNumber(domains)}
                              </span>
                            ))
                        ) : (
                          "—"
                        )}
                      </td>
                      <td
                        className="website-hypestat-country-cell"
                        data-column="hypestat_audience_countries"
                        data-label="Audience countries"
                        data-has-value={
                          website.hypestat_audience_countries.length > 0
                        }
                      >
                        {website.hypestat_audience_countries.length
                          ? website.hypestat_audience_countries.join(", ")
                          : "—"}
                      </td>
                      <td
                        data-column="language"
                        data-has-value={Boolean(website.language)}
                        data-label="Language"
                      >
                        <input
                          aria-label={`Language for ${website.domain}`}
                          className="website-review-input website-language-input"
                          disabled={
                            updateMutation.isPending ||
                            websiteGroupMutationPending ||
                            reclassifyMutation.isPending ||
                            reclassifyAllMutation.isPending
                          }
                          onBlur={() => {
                            const language = (
                              languageDrafts[website.id] ??
                              website.language ??
                              ""
                            ).trim();
                            if (language !== (website.language ?? "")) {
                              updateWebsiteField(website.id, {
                                language: language || null,
                              });
                            }
                          }}
                          onChange={(event) =>
                            setLanguageDrafts((drafts) => ({
                              ...drafts,
                              [website.id]: event.target.value,
                            }))
                          }
                          placeholder="en"
                          value={
                            languageDrafts[website.id] ??
                            website.language ??
                            ""
                          }
                        />
                      </td>
                      <td
                        data-column="crawled_at"
                        data-has-value={Boolean(website.crawled_at)}
                        data-label="Crawled at"
                      >
                        <CrawledAtCell value={website.crawled_at} />
                      </td>
                      <td
                        className="website-ahrefs-dr-cell"
                        data-column="ahrefs_domain_rating"
                        data-label="DR"
                        data-has-value={
                          website.ahrefs_domain_rating !== null
                        }
                      >
                        {website.ahrefs_domain_rating === null
                          ? "—"
                          : website.ahrefs_domain_rating.toFixed(1)}
                      </td>
                      <PageSpeedScoreCell
                        category="performance"
                        column="pagespeed_desktop_performance"
                        label="Desktop performance"
                        scan={website.pagespeed_desktop}
                      />
                      <PageSpeedScoreCell
                        category="accessibility"
                        column="pagespeed_desktop_accessibility"
                        label="Desktop accessibility"
                        scan={website.pagespeed_desktop}
                      />
                      <PageSpeedScoreCell
                        category="best-practices"
                        column="pagespeed_desktop_best_practices"
                        label="Desktop best practices"
                        scan={website.pagespeed_desktop}
                      />
                      <PageSpeedScoreCell
                        category="seo"
                        column="pagespeed_desktop_seo"
                        label="Desktop SEO"
                        scan={website.pagespeed_desktop}
                      />
                      <PageSpeedScoreCell
                        category="performance"
                        column="pagespeed_mobile_performance"
                        label="Mobile performance"
                        scan={website.pagespeed_mobile}
                      />
                      <PageSpeedScoreCell
                        category="accessibility"
                        column="pagespeed_mobile_accessibility"
                        label="Mobile accessibility"
                        scan={website.pagespeed_mobile}
                      />
                      <PageSpeedScoreCell
                        category="best-practices"
                        column="pagespeed_mobile_best_practices"
                        label="Mobile best practices"
                        scan={website.pagespeed_mobile}
                      />
                      <PageSpeedScoreCell
                        category="seo"
                        column="pagespeed_mobile_seo"
                        label="Mobile SEO"
                        scan={website.pagespeed_mobile}
                      />
                    </tr>
                  ))}
                  {isFetchingNextPage && (
                    <tr className="website-infinite-loading-row">
                      <td colSpan={visibleWebsiteColumns.length + 2}>
                        <span
                          aria-label="Loading more websites"
                          className="website-infinite-loading"
                          role="status"
                        >
                          <span
                            aria-hidden="true"
                            className="website-infinite-spinner"
                          />
                          Loading more websites...
                        </span>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <div className="website-registry-totals" aria-live="polite">
                <span className="website-registry-total">
                  <strong>
                    {displayedWebsiteCount === null ||
                    displayedWebsiteCount === undefined
                      ? "—"
                      : displayedWebsiteCount.toLocaleString()}
                  </strong>
                  {" websites"}
                </span>
                {websiteCount !== undefined &&
                  indexedWebsiteCount !== undefined &&
                  websiteCount !== indexedWebsiteCount && (
                    <span className="website-registry-crawled-total">
                      <span
                        aria-hidden="true"
                        className="website-registry-crawled-dot"
                      />
                      {indexedWebsiteCount.toLocaleString()} crawled overall
                    </span>
                  )}
              </div>
              <div
                aria-live="polite"
                className="pagination-controls"
              >
                {isFetchingNextPage
                  ? "Loading more websites..."
                  : hasNextPage
                    ? ""
                    : "All websites loaded"}
              </div>
            </div>
          </>
        )}
      </section>
    </>
  );
}

function formatDiscoverySource(value: string): string {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toLocaleUpperCase());
}

function formatWebsiteStatus(status: WebsiteStatus): string {
  if (status === "needs_review") return "Needs review";
  return status.charAt(0).toLocaleUpperCase() + status.slice(1);
}

function formatContentRating(rating: ContentRating): string {
  if (rating === "ALL_AGES") return "All ages";
  if (rating === "13_PLUS") return "13+";
  if (rating === "18_PLUS") return "18+";
  return "Unknown";
}

function formatContentTag(tag: ContentTag): string {
  return tag.replaceAll("_", " ");
}

function WebsiteStatusMenu({
  website,
  disabled,
  onChange,
}: {
  website: WebsiteRecord;
  disabled: boolean;
  onChange: (status: WebsiteStatus) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = `website-status-options-${website.id}`;

  useEffect(() => {
    if (!isOpen) return;
    function handlePointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !containerRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      triggerRef.current?.focus();
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div
      className={`website-status-menu${isOpen ? " is-open" : ""}`}
      ref={containerRef}
    >
      <button
        aria-controls={menuId}
        aria-expanded={isOpen}
        aria-label={`Change status for ${website.domain}. Current status: ${formatWebsiteStatus(website.status)}`}
        className={`website-status-badge website-status-${website.status}`}
        disabled={disabled}
        onClick={() => setIsOpen((open) => !open)}
        ref={triggerRef}
        title={`Change status for ${website.domain}`}
        type="button"
      >
        {formatWebsiteStatus(website.status)}
      </button>
      <div
        aria-label={`Choose status for ${website.domain}`}
        className="website-status-options"
        hidden={!isOpen}
        id={menuId}
        role="group"
      >
        {websiteStatuses.map((status) => {
          const selected = website.status === status;
          return (
            <button
              aria-pressed={selected}
              className="website-status-option"
              disabled={disabled}
              key={status}
              onClick={() => {
                if (!selected) onChange(status);
                setIsOpen(false);
                triggerRef.current?.focus();
              }}
              type="button"
            >
              <span
                aria-hidden="true"
                className={`website-status-option-dot is-${status}`}
              />
              <span>{formatWebsiteStatus(status)}</span>
              {selected && (
                <Check
                  aria-hidden="true"
                  className="website-status-option-check"
                  size={13}
                  strokeWidth={2.5}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WebsiteRowActionsMenu({
  website,
  disabled,
  onExclude,
  onReindex,
}: {
  website: WebsiteRecord;
  disabled: boolean;
  onExclude: () => void;
  onReindex: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = `website-row-actions-${website.id}`;

  useEffect(() => {
    if (!isOpen) return;
    function handlePointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !containerRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      triggerRef.current?.focus();
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  function runAction(action: () => void) {
    setIsOpen(false);
    triggerRef.current?.focus();
    action();
  }

  return (
    <div
      className={`website-row-actions-menu${isOpen ? " is-open" : ""}`}
      ref={containerRef}
    >
      <button
        aria-controls={menuId}
        aria-expanded={isOpen}
        aria-label={`Actions for ${website.domain}`}
        className="website-row-actions-trigger"
        disabled={disabled}
        onClick={() => setIsOpen((open) => !open)}
        ref={triggerRef}
        title={`Actions for ${website.domain}`}
        type="button"
      >
        <MoreVertical aria-hidden="true" size={16} />
      </button>
      <div
        aria-label={`Actions for ${website.domain}`}
        className="website-row-actions-options"
        hidden={!isOpen}
        id={menuId}
        role="group"
      >
        <button
          className="website-row-action is-danger"
          disabled={disabled}
          onClick={() => runAction(onExclude)}
          type="button"
        >
          Exclude
        </button>
        <button
          className="website-row-action"
          disabled={disabled}
          onClick={() => runAction(onReindex)}
          type="button"
        >
          Re-index
        </button>
      </div>
    </div>
  );
}

function formatTableNumber(value: number | null): string {
  return value === null
    ? "—"
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(
        value,
      );
}
