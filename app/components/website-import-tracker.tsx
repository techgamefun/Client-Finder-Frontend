"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  getAuthSession,
  getWebsiteCrawlImport,
  type WebsiteCrawlBatchImport,
} from "@/lib/api";

const STORAGE_KEY = "prospectloop:website-imports:v1";
const importCountFormatter = new Intl.NumberFormat();
const statusLabels: Record<WebsiteCrawlBatchImport["status"], string> = {
  queued: "Queued",
  processing: "In progress",
  completed: "Completed",
  failed: "Failed",
};

interface TrackedWebsiteImport {
  id: string;
  userId: string;
  organizationId: string;
}

interface WebsiteImportTrackerContextValue {
  registerImport: (importId: string) => boolean;
}

interface WebsiteImportTrackerSnapshot {
  imports: TrackedWebsiteImport[];
  storageError: string | null;
  isReady: boolean;
}

const WebsiteImportTrackerContext =
  createContext<WebsiteImportTrackerContextValue | null>(null);

const serverSnapshot: WebsiteImportTrackerSnapshot = {
  imports: [],
  storageError: null,
  isReady: false,
};
let trackerSnapshot = serverSnapshot;
const trackerListeners = new Set<() => void>();

function subscribeToTrackedImports(listener: () => void) {
  trackerListeners.add(listener);
  return () => trackerListeners.delete(listener);
}

function getTrackedImportsSnapshot() {
  return trackerSnapshot;
}

function getServerTrackedImportsSnapshot() {
  return serverSnapshot;
}

function updateTrackerSnapshot(nextSnapshot: WebsiteImportTrackerSnapshot) {
  trackerSnapshot = nextSnapshot;
  trackerListeners.forEach((listener) => listener());
}

function restoreTrackedImports() {
  if (trackerSnapshot.isReady) return;

  try {
    const savedImports = window.sessionStorage.getItem(STORAGE_KEY);
    if (savedImports === null) {
      updateTrackerSnapshot({ ...serverSnapshot, isReady: true });
      return;
    }

    const parsed: unknown = JSON.parse(savedImports);
    if (!Array.isArray(parsed) || !parsed.every(isTrackedWebsiteImport)) {
      throw new Error("Saved website import progress has an invalid format.");
    }
    updateTrackerSnapshot({
      imports: parsed,
      storageError: null,
      isReady: true,
    });
  } catch (error) {
    console.error("Could not restore website import progress.", error);
    updateTrackerSnapshot({
      imports: [],
      storageError:
        "Import progress could not be restored from this tab's storage.",
      isReady: true,
    });
  }
}

function saveTrackedImports(imports: TrackedWebsiteImport[]) {
  let storageError: string | null = null;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(imports));
  } catch (error) {
    console.error("Could not save website import progress.", error);
    storageError =
      "Progress is available while this page is open but could not be saved for reload.";
  }

  updateTrackerSnapshot({
    imports,
    storageError,
    isReady: true,
  });
}

export function WebsiteImportTrackerProvider({
  children,
}: {
  children: ReactNode;
}) {
  const sessionQuery = useQuery({
    queryKey: ["auth-session"],
    queryFn: getAuthSession,
    retry: false,
  });
  const [expanded, setExpanded] = useState(true);
  const trackerState = useSyncExternalStore(
    subscribeToTrackedImports,
    getTrackedImportsSnapshot,
    getServerTrackedImportsSnapshot,
  );
  useEffect(restoreTrackedImports, []);

  const registerImport = useCallback(
    (importId: string) => {
      const session = sessionQuery.data;
      if (!session) return false;

      restoreTrackedImports();
      const imports = [
        ...trackerSnapshot.imports.filter((item) => item.id !== importId),
        {
          id: importId,
          userId: session.user.id,
          organizationId: session.organization_id,
        },
      ];
      saveTrackedImports(imports);
      setExpanded(true);
      return true;
    },
    [sessionQuery.data],
  );

  const removeImport = useCallback((importId: string) => {
    saveTrackedImports(
      trackerSnapshot.imports.filter((item) => item.id !== importId),
    );
  }, []);

  const currentUserId = sessionQuery.data?.user.id;
  const currentOrganizationId = sessionQuery.data?.organization_id;
  const visibleImports =
    currentUserId && currentOrganizationId
      ? trackerState.imports.filter(
          (item) =>
            item.userId === currentUserId &&
            item.organizationId === currentOrganizationId,
        )
      : [];

  return (
    <WebsiteImportTrackerContext.Provider value={{ registerImport }}>
      {children}
      {trackerState.isReady && sessionQuery.data && (
        <WebsiteImportPanel
          imports={visibleImports}
          expanded={expanded}
          onExpandedChange={setExpanded}
          onRemoveImport={removeImport}
          storageError={trackerState.storageError}
        />
      )}
    </WebsiteImportTrackerContext.Provider>
  );
}

export function useWebsiteImportTracker() {
  const context = useContext(WebsiteImportTrackerContext);
  if (!context) {
    throw new Error(
      "useWebsiteImportTracker must be used within WebsiteImportTrackerProvider.",
    );
  }
  return context.registerImport;
}

function WebsiteImportPanel({
  imports,
  expanded,
  onExpandedChange,
  onRemoveImport,
  storageError,
}: {
  imports: TrackedWebsiteImport[];
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onRemoveImport: (importId: string) => void;
  storageError: string | null;
}) {
  if (imports.length === 0 && !storageError) return null;

  return (
    <aside
      aria-label="Background website imports"
      className={`website-import-tracker${expanded ? " is-expanded" : ""}`}
    >
      <button
        aria-controls="website-import-tracker-list"
        aria-expanded={expanded}
        aria-label={
          expanded ? "Minimize background imports" : "Show import progress"
        }
        className="website-import-tracker-heading"
        onClick={() => onExpandedChange(!expanded)}
        type="button"
      >
        <span className="website-import-tracker-title">
          <Upload aria-hidden="true" size={16} />
          <strong>Background imports</strong>
          {imports.length > 0 && (
            <span className="website-import-tracker-count">
              {imports.length}
            </span>
          )}
        </span>
        {expanded ? (
          <ChevronDown aria-hidden="true" size={17} />
        ) : (
          <ChevronUp aria-hidden="true" size={17} />
        )}
      </button>
      {expanded && (
        <p className="website-import-tracker-hint">
          You can leave this page. Imports will keep running.
        </p>
      )}
      <div
        className={`website-import-tracker-list${expanded ? "" : " is-collapsed"}`}
        id="website-import-tracker-list"
      >
        {storageError && (
          <p className="website-import-tracker-storage-error" role="alert">
            {storageError}
          </p>
        )}
        {imports.map((item) => (
          <TrackedWebsiteImportRow
            expanded={expanded}
            importId={item.id}
            key={item.id}
            onDismiss={() => onRemoveImport(item.id)}
          />
        ))}
      </div>
    </aside>
  );
}

function TrackedWebsiteImportRow({
  expanded,
  importId,
  onDismiss,
}: {
  expanded: boolean;
  importId: string;
  onDismiss: () => void;
}) {
  const importQuery = useQuery({
    queryKey: ["website-crawl-import", importId],
    queryFn: () => getWebsiteCrawlImport(importId),
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.status === "queued" ||
      query.state.data?.status === "processing"
        ? 2_000
        : false,
  });
  const importStatus = importQuery.data;
  const isTerminal =
    importStatus?.status === "completed" ||
    importStatus?.status === "failed";
  const processedUrlCount = importStatus
    ? Math.min(
        importStatus.processed_url_count,
        importStatus.unique_url_count,
      )
    : 0;
  const progressMaximum = Math.max(importStatus?.unique_url_count ?? 0, 1);
  const progressPercent = importStatus?.unique_url_count
    ? Math.round(
        (processedUrlCount / importStatus.unique_url_count) * 100,
      )
    : 0;

  return (
    <article
      className={`website-import-tracker-item${importStatus?.status === "failed" ? " is-failed" : ""}${expanded ? "" : " is-compact"}`}
    >
      <div className="website-import-tracker-item-heading">
        <strong>Website import</strong>
        {importStatus && (
          <span
            className={`website-import-tracker-status is-${importStatus.status}`}
          >
            {statusLabels[importStatus.status]}
          </span>
        )}
      </div>
      {importQuery.isLoading && (
        <p className="website-import-tracker-message">
          Restoring import progress…
        </p>
      )}
      {importQuery.isError && (
        <div className="website-import-tracker-error" role="alert">
          <AlertCircle aria-hidden="true" size={15} />
          <span>Couldn’t load import progress: {importQuery.error.message}</span>
          <button
            aria-label="Retry loading import progress"
            className="website-import-tracker-icon-button"
            onClick={() => void importQuery.refetch()}
            type="button"
          >
            <RefreshCw aria-hidden="true" size={14} />
          </button>
          <button
            aria-label="Remove unavailable import"
            className="website-import-tracker-icon-button"
            onClick={onDismiss}
            type="button"
          >
            <X aria-hidden="true" size={15} />
          </button>
        </div>
      )}
      {importStatus && (
        <>
          <div className="website-import-tracker-progress-copy">
            <span>
              {importCountFormatter.format(processedUrlCount)} /{" "}
              {importCountFormatter.format(importStatus.unique_url_count)}{" "}
              processed
            </span>
            <span>{progressPercent}%</span>
          </div>
          <progress
            aria-label="Website import progress"
            aria-valuetext={`${progressPercent}% complete; ${importCountFormatter.format(processedUrlCount)} of ${importCountFormatter.format(importStatus.unique_url_count)} URLs processed`}
            max={progressMaximum}
            value={processedUrlCount}
          />
          <div className="website-import-tracker-metrics">
            <span>
              {importCountFormatter.format(importStatus.queued_count)} queued
            </span>
            <span>
              {importCountFormatter.format(importStatus.excluded_count)}{" "}
              excluded
            </span>
            <span>
              {importCountFormatter.format(importStatus.duplicate_count)}{" "}
              duplicates
            </span>
          </div>
          {importStatus.status === "failed" && (
            <p className="website-import-tracker-error-message" role="alert">
              {importStatus.error ?? "The import could not be completed."}
            </p>
          )}
          {isTerminal && (
            <button
              className="website-import-tracker-dismiss"
              onClick={onDismiss}
              type="button"
            >
              <CheckCircle2 aria-hidden="true" size={14} />
              Dismiss
            </button>
          )}
        </>
      )}
    </article>
  );
}

function isTrackedWebsiteImport(value: unknown): value is TrackedWebsiteImport {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "userId" in value &&
    typeof value.userId === "string" &&
    "organizationId" in value &&
    typeof value.organizationId === "string"
  );
}
