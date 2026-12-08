"use client";

import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, X } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import {
  crawlWebsite,
  crawlWebsites,
  getWebsiteCrawlImport,
  getWebsiteGroups,
  startWebsiteCrawlImport,
} from "@/lib/api";
import { useToast } from "./toast-provider";
import { useWebsiteImportTracker } from "./website-import-tracker";

const MAX_WEBSITES_PER_IMPORT = 100000;
const SYNCHRONOUS_BATCH_LIMIT = 100;
const CREATE_GROUP_OPTION = "__create_new_group__";
const IMPORT_STATUS_LABELS = {
  queued: "Queued",
  processing: "In progress",
  completed: "Completed",
  failed: "Failed",
} as const;
const importCountFormatter = new Intl.NumberFormat();

export function CrawlWebsiteDialog({
  onClose,
  onWebsiteQueued,
}: {
  onClose: () => void;
  onWebsiteQueued?: () => void;
}) {
  const showToast = useToast();
  const registerWebsiteImport = useWebsiteImportTracker();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [websiteUrls, setWebsiteUrls] = useState("");
  const [groupChoice, setGroupChoice] = useState("");
  const [newGroupName, setNewGroupName] = useState("");
  const [batchImportId, setBatchImportId] = useState<string | null>(null);
  const [websiteInputError, setWebsiteInputError] = useState<string | null>(
    null,
  );
  const completedImportIdRef = useRef<string | null>(null);
  const lastRefreshedImportProgressRef = useRef(0);
  const websiteGroupsQuery = useQuery({
    queryKey: ["websites", "groups"],
    queryFn: getWebsiteGroups,
    staleTime: 60_000,
    retry: false,
  });
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  const crawlMutation = useMutation({
    mutationFn: crawlWebsite,
    onSuccess: () => {
      onWebsiteQueued?.();
      showToast({
        type: "success",
        title: "Website added",
        message: "Queued for indexing.",
      });
      onClose();
    },
  });
  const batchMutation = useMutation({
    mutationFn: crawlWebsites,
    onSuccess: (result) => {
      onWebsiteQueued?.();
      if (result.excluded.length > 0) {
        showToast({
          type: "warning",
          title: "Some websites were skipped",
          message: `Queued ${result.jobs.length}; excluded ${result.excluded.length}. Review the details below.`,
        });
        return;
      }

      showToast({
        type: "success",
        title: "Websites added",
        message: `${result.jobs.length} websites queued for indexing.`,
      });
      onClose();
    },
  });
  const importMutation = useMutation({
    mutationFn: startWebsiteCrawlImport,
    onSuccess: (importJob) => {
      const progressTracked = registerWebsiteImport(importJob.id);
      setBatchImportId(importJob.id);
      completedImportIdRef.current = null;
      lastRefreshedImportProgressRef.current = 0;
      showToast({
        type: progressTracked ? "success" : "warning",
        title: progressTracked
          ? "Website import started"
          : "Import started; progress tracking unavailable",
        message: progressTracked
          ? `${importJob.total_urls} URLs are being added in the background.`
          : "The import is running, but its progress could not be saved. Keep this page open to follow it.",
      });
    },
  });
  const importStatusQuery = useQuery({
    queryKey: ["website-crawl-import", batchImportId],
    queryFn: () => getWebsiteCrawlImport(batchImportId!),
    enabled: batchImportId !== null,
    retry: false,
  });
  const importStatus = importStatusQuery.data;
  useEffect(() => {
    if (!importStatus) return;

    let refreshWebsiteList = false;
    if (
      importStatus.processed_url_count -
        lastRefreshedImportProgressRef.current >=
      5_000
    ) {
      lastRefreshedImportProgressRef.current =
        importStatus.processed_url_count;
      refreshWebsiteList = true;
    }

    if (
      importStatus.status === "completed" &&
      completedImportIdRef.current !== importStatus.id
    ) {
      completedImportIdRef.current = importStatus.id;
      refreshWebsiteList = true;
      showToast({
        type: importStatus.excluded_count > 0 ? "warning" : "success",
        title:
          importStatus.excluded_count > 0
            ? "Website import completed with exclusions"
            : "Website import completed",
        message: `${importStatus.queued_count} queued; ${importStatus.excluded_count} excluded; ${importStatus.duplicate_count} duplicates skipped.`,
      });
    }

    if (refreshWebsiteList) onWebsiteQueued?.();
  }, [importStatus, onWebsiteQueued, showToast]);
  const importIsActive =
    importStatus?.status === "queued" ||
    importStatus?.status === "processing";
  const isCrawlPending =
    crawlMutation.isPending ||
    batchMutation.isPending ||
    importMutation.isPending ||
    importIsActive;
  const enteredWebsiteCount = websiteUrls
    .split(/\r?\n/)
    .filter((websiteUrl) => websiteUrl.trim().length > 0).length;

  function handleCrawlWebsite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    crawlMutation.reset();
    batchMutation.reset();
    importMutation.reset();
    setBatchImportId(null);
    completedImportIdRef.current = null;
    lastRefreshedImportProgressRef.current = 0;
    const parsed = parseWebsiteList(websiteUrls);
    setWebsiteInputError(parsed.error);
    if (parsed.error) return;
    const groupAssignment =
      groupChoice === CREATE_GROUP_OPTION
        ? { new_group_name: newGroupName.trim() }
        : groupChoice
          ? { group_id: groupChoice }
          : {};
    if (parsed.urls.length === 1) {
      crawlMutation.mutate({
        website_url: parsed.urls[0],
        ...groupAssignment,
      });
    } else if (parsed.urls.length <= SYNCHRONOUS_BATCH_LIMIT) {
      batchMutation.mutate({
        website_urls: parsed.urls,
        ...groupAssignment,
      });
    } else {
      importMutation.mutate({
        website_urls: parsed.urls,
        ...groupAssignment,
      });
    }
  }

  function handleDialogClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) onClose();
  }

  return (
    <dialog
      aria-labelledby="crawl-dialog-title"
      className="crawl-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={handleDialogClick}
      ref={dialogRef}
    >
      <header className="crawl-dialog-header">
        <div>
          <h2 id="crawl-dialog-title">Add websites</h2>
        </div>
        <button
          aria-label="Close indexing dialog"
          className="icon-button crawl-dialog-close"
          onClick={onClose}
          type="button"
        >
          <X aria-hidden="true" size={18} strokeWidth={2} />
        </button>
      </header>

      <section
        aria-labelledby="crawl-dialog-title"
        className="crawl-dialog-content"
      >
        <form className="crawl-dialog-form" onSubmit={handleCrawlWebsite}>
          <div className="crawl-dialog-url-field">
            <label htmlFor="website-urls">URLs</label>
            <textarea
              aria-describedby="crawl-dialog-url-hint"
              disabled={isCrawlPending}
              id="website-urls"
              onChange={(event) => {
                setWebsiteUrls(event.target.value);
                setWebsiteInputError(null);
                setBatchImportId(null);
                completedImportIdRef.current = null;
              }}
              placeholder={"example.com\nhttps://another-example.com"}
              required
              rows={5}
              value={websiteUrls}
            />
            <span aria-live="polite" id="crawl-dialog-url-hint">
              {enteredWebsiteCount}{" "}
              {enteredWebsiteCount === 1 ? "website" : "websites"} entered ·
              One URL per line · Up to {MAX_WEBSITES_PER_IMPORT} · HTTPS by
              default · Large imports run in the background
            </span>
          </div>
          <div className="crawl-dialog-group-field">
            <label htmlFor="website-group-choice">Group (optional)</label>
            <select
              disabled={isCrawlPending}
              id="website-group-choice"
              onChange={(event) => setGroupChoice(event.target.value)}
              value={groupChoice}
            >
              <option value="">No group</option>
              {websiteGroupsQuery.data?.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name} ({group.website_count})
                </option>
              ))}
              <option value={CREATE_GROUP_OPTION}>Create a new group</option>
            </select>
            {groupChoice === CREATE_GROUP_OPTION && (
              <label htmlFor="website-new-group-name">
                New group name
                <input
                  autoComplete="off"
                  disabled={isCrawlPending}
                  id="website-new-group-name"
                  maxLength={160}
                  onChange={(event) => setNewGroupName(event.target.value)}
                  placeholder="e.g. Q4 manufacturing websites"
                  required
                  value={newGroupName}
                />
              </label>
            )}
            {websiteGroupsQuery.isError && (
              <p className="crawl-dialog-group-error" role="alert">
                Could not load existing groups:{" "}
                {websiteGroupsQuery.error.message} You can still create a new
                group.
              </p>
            )}
            {groupChoice && groupChoice !== CREATE_GROUP_OPTION && (
              <p className="crawl-dialog-group-hint">
                Every website added here will be assigned to this group.
              </p>
            )}
            {groupChoice === CREATE_GROUP_OPTION && (
              <p className="crawl-dialog-group-hint">
                A group will be created and the queued websites added to it.
              </p>
            )}
          </div>
          <div className="crawl-dialog-actions">
            <Link
              className="button button-secondary crawl-csv-link"
              href="/websites/import"
              onClick={onClose}
            >
              <FileSpreadsheet aria-hidden="true" size={15} />
              Import CSV
            </Link>
            <button
              className="button button-primary"
              disabled={isCrawlPending || batchImportId !== null}
              type="submit"
            >
              {isCrawlPending
                ? "Adding..."
                : enteredWebsiteCount === 1
                  ? "Add website"
                  : "Add websites"}
              {!isCrawlPending && <span aria-hidden="true">→</span>}
            </button>
          </div>
        </form>

        {websiteInputError && (
          <div className="alert alert-error" role="alert">
            {websiteInputError}
          </div>
        )}

        {isCrawlPending && !importIsActive && (
          <div className="alert" role="status">
            {importMutation.isPending
              ? `Starting import for ${enteredWebsiteCount} websites…`
              : batchMutation.isPending
              ? `Adding ${enteredWebsiteCount} websites to the queue…`
              : "Adding website to the queue…"}
          </div>
        )}

        {crawlMutation.isError && (
          <div className="alert alert-error" role="alert">
            {crawlMutation.error.message}
          </div>
        )}

        {batchMutation.isError && (
          <div className="alert alert-error" role="alert">
            Could not queue websites: {batchMutation.error.message}
          </div>
        )}

        {importMutation.isError && (
          <div className="alert alert-error" role="alert">
            Could not start website import: {importMutation.error.message}
          </div>
        )}

        {batchImportId && importStatusQuery.isLoading && (
          <div className="alert" role="status">
            Loading website import progress…
          </div>
        )}

        {importStatusQuery.isError && (
          <div className="alert alert-error" role="alert">
            Could not load website import progress:{" "}
            {importStatusQuery.error.message}
          </div>
        )}

        {importStatus && (
          <div
            className={`crawl-import-status${importStatus.status === "failed" ? " alert-error" : ""}`}
          >
            <span className="sr-only" role="status">
              Website import {IMPORT_STATUS_LABELS[
                importStatus.status
              ].toLowerCase()}.
            </span>
            <div className="crawl-import-status-header">
              <strong>Website import</strong>
              <span className="crawl-import-status-badge">
                {IMPORT_STATUS_LABELS[importStatus.status]}
              </span>
            </div>
            <div className="crawl-import-progress-copy">
              <span>
                {importCountFormatter.format(importStatus.processed_url_count)}{" "}
                / {importCountFormatter.format(importStatus.unique_url_count)}{" "}
                URLs processed
              </span>
              <span>
                {importCountFormatter.format(importStatus.total_urls)} submitted
              </span>
            </div>
            <progress
              aria-label="Website import progress"
              aria-valuetext={`${importCountFormatter.format(importStatus.processed_url_count)} of ${importCountFormatter.format(importStatus.unique_url_count)} URLs processed`}
              max={importStatus.unique_url_count}
              value={importStatus.processed_url_count}
            />
            <div className="crawl-import-summary">
              <div>
                <strong>
                  {importCountFormatter.format(importStatus.queued_count)}
                </strong>
                <span>Queued</span>
              </div>
              <div>
                <strong>
                  {importCountFormatter.format(importStatus.excluded_count)}
                </strong>
                <span>Excluded</span>
              </div>
              <div>
                <strong>
                  {importCountFormatter.format(importStatus.duplicate_count)}
                </strong>
                <span>Duplicates skipped</span>
              </div>
            </div>
            {importStatus.error && (
              <p className="crawl-import-error">{importStatus.error}</p>
            )}
            {importStatus.excluded_details.length > 0 && (
              <details className="crawl-import-exclusions">
                <summary>
                  Review {importCountFormatter.format(importStatus.excluded_count)}{" "}
                  excluded websites
                </summary>
                {importStatus.excluded_count >
                  importStatus.excluded_details.length && (
                  <p>
                    Showing the first{" "}
                    {importCountFormatter.format(
                      importStatus.excluded_details.length,
                    )}{" "}
                    exclusions.
                  </p>
                )}
                <ul>
                  {importStatus.excluded_details.map((item) => (
                    <li key={`${item.website_url}-${item.reason}`}>
                      <span>{item.website_url}</span>
                      <span>{item.reason}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}

        {batchMutation.data && (
          <div className="alert" role="status">
            <p>
              {batchMutation.data.jobs.length} queued
              {batchMutation.data.excluded.length > 0 &&
                ` · ${batchMutation.data.excluded.length} excluded`}
            </p>
            {batchMutation.data.excluded.length > 0 && (
              <ul>
                {batchMutation.data.excluded.map((item) => (
                  <li key={`${item.website_url}-${item.reason}`}>
                    {item.website_url}: {item.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

      </section>
    </dialog>
  );
}

function parseWebsiteList(value: string): {
  urls: string[];
  error: string | null;
} {
  const entries = value
    .split(/\r?\n/)
    .map((websiteUrl, index) => ({
      line: index + 1,
      value: websiteUrl.trim(),
    }))
    .filter((entry) => entry.value.length > 0);

  if (entries.length === 0) {
    return { urls: [], error: "Enter at least one website URL." };
  }
  if (entries.length > MAX_WEBSITES_PER_IMPORT) {
    return {
      urls: [],
      error: `Add no more than ${MAX_WEBSITES_PER_IMPORT} websites at a time.`,
    };
  }

  const seenDomains = new Set<string>();
  const urls: string[] = [];
  for (const entry of entries) {
    const websiteUrl = /^[a-z][a-z\d+.-]*:\/\//i.test(entry.value)
      ? entry.value
      : `https://${entry.value.replace(/^\/\//, "")}`;
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(websiteUrl);
    } catch {
      return {
        urls: [],
        error: `Line ${entry.line}: enter a valid website URL.`,
      };
    }
    if (
      !["http:", "https:"].includes(parsedUrl.protocol) ||
      !parsedUrl.hostname ||
      parsedUrl.username ||
      parsedUrl.password
    ) {
      return {
        urls: [],
        error: `Line ${entry.line}: use a public HTTP or HTTPS website URL.`,
      };
    }

    const domain = parsedUrl.hostname.toLowerCase().replace(/^www\./, "");
    if (seenDomains.has(domain)) {
      continue;
    }
    seenDomains.add(domain);
    urls.push(parsedUrl.toString());
  }

  return { urls, error: null };
}
