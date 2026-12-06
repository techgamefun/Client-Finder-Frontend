"use client";

import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  getPlatformAdminJobs,
  getPlatformAdminOrganizations,
  getPlatformAdminSummary,
  getPlatformAdminUsers,
  type PlatformAdminJob,
  type PlatformAdminOrganization,
  type PlatformAdminUser,
} from "@/lib/api";

type AdminView = "overview" | "jobs" | "organizations" | "users";
const PAGE_SIZE = 25;

const views: { id: AdminView; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "jobs", label: "Jobs" },
  { id: "organizations", label: "Organizations" },
  { id: "users", label: "Users" },
];

export default function PlatformAdminDashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedView = searchParams.get("view");
  const view: AdminView = views.some((item) => item.id === requestedView)
    ? (requestedView as AdminView)
    : "overview";
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);

  const summaryQuery = useQuery({
    queryKey: ["platform-admin", "summary"],
    queryFn: getPlatformAdminSummary,
    staleTime: 30_000,
  });
  const organizationsQuery = useQuery({
    queryKey: ["platform-admin", "organizations", page, search],
    queryFn: () =>
      getPlatformAdminOrganizations(page, PAGE_SIZE, search),
    enabled: view === "organizations",
  });
  const usersQuery = useQuery({
    queryKey: ["platform-admin", "users", page, search],
    queryFn: () => getPlatformAdminUsers(page, PAGE_SIZE, search),
    enabled: view === "users",
  });
  const jobsQuery = useQuery({
    queryKey: ["platform-admin", "jobs", page, search, statusFilter],
    queryFn: () =>
      getPlatformAdminJobs(page, PAGE_SIZE, search, statusFilter),
    enabled: view === "jobs",
    refetchInterval: 15_000,
  });

  function navigateToView(nextView: AdminView) {
    setPage(1);
    setSearch("");
    setStatusFilter("");
    router.replace(
      nextView === "overview" ? pathname : `${pathname}?view=${nextView}`,
      { scroll: false },
    );
  }

  const activePage =
    view === "jobs"
      ? jobsQuery.data
      : view === "organizations"
        ? organizationsQuery.data
        : view === "users"
          ? usersQuery.data
          : undefined;
  const activeError =
    view === "jobs"
      ? jobsQuery.error
      : view === "organizations"
        ? organizationsQuery.error
        : usersQuery.error;
  const isLoading =
    (view === "jobs" && jobsQuery.isLoading) ||
    (view === "organizations" && organizationsQuery.isLoading) ||
    (view === "users" && usersQuery.isLoading);

  return (
    <main className="platform-admin-page">
      <header className="platform-admin-header">
        <div>
          <p className="overview-eyebrow">PLATFORM</p>
          <h1>Platform administration</h1>
          <p>Global organizations, users, websites, and processing queues.</p>
        </div>
        {summaryQuery.data && (
          <div className="platform-admin-job-total">
            {summaryQuery.data.job_count.toLocaleString()} total jobs
          </div>
        )}
      </header>

      <nav aria-label="Platform administration" className="platform-admin-tabs">
        {views.map((item) => (
          <button
            aria-current={view === item.id ? "page" : undefined}
            className={view === item.id ? "is-active" : ""}
            key={item.id}
            onClick={() => navigateToView(item.id)}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </nav>

      {summaryQuery.isError ? (
        <AdminError
          message={summaryQuery.error.message}
          onRetry={() => void summaryQuery.refetch()}
        />
      ) : (
        <section
          aria-label="Platform totals"
          className="platform-admin-metrics"
        >
          <Metric label="Organizations" value={summaryQuery.data?.organization_count} />
          <Metric label="Users" value={summaryQuery.data?.user_count} />
          <Metric label="Active users" value={summaryQuery.data?.active_user_count} />
          <Metric label="Website assignments" value={summaryQuery.data?.website_assignment_count} />
          <Metric label="Unique websites" value={summaryQuery.data?.unique_website_count} />
          <Metric label="Jobs" value={summaryQuery.data?.job_count} />
        </section>
      )}

      {view === "overview" ? (
        <section
          aria-labelledby="platform-job-status-title"
          className="platform-admin-panel"
        >
          <h2 id="platform-job-status-title">Job status across the platform</h2>
          {summaryQuery.data ? (
            <div className="platform-admin-status-grid">
              {Object.entries(summaryQuery.data.job_status_counts)
                .sort(([left], [right]) => left.localeCompare(right))
                .map(([status, count]) => (
                  <div className="platform-admin-status-item" key={status}>
                    <span>{formatLabel(status)}</span>
                    <strong>{count.toLocaleString()}</strong>
                  </div>
                ))}
            </div>
          ) : (
            <p className="platform-admin-muted">Loading global job status…</p>
          )}
        </section>
      ) : (
        <section aria-label={`${view} list`} className="platform-admin-panel">
          <div className="platform-admin-list-toolbar">
            <h2>{views.find((item) => item.id === view)?.label}</h2>
            <div className="platform-admin-filters">
              <label>
                <span className="sr-only">Search {view}</span>
                <input
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder={`Search ${view}…`}
                  value={search}
                />
              </label>
              {view === "jobs" && (
                <label>
                  <span className="sr-only">Filter jobs by status</span>
                  <select
                    onChange={(event) => {
                      setStatusFilter(event.target.value);
                      setPage(1);
                    }}
                    value={statusFilter}
                  >
                    <option value="">All statuses</option>
                    {Object.keys(jobsQuery.data?.status_counts ?? {})
                      .sort()
                      .map((status) => (
                        <option key={status} value={status}>
                          {formatLabel(status)}
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </div>
          </div>

          {activeError ? (
            <AdminError
              message={activeError.message}
              onRetry={() => {
                if (view === "jobs") void jobsQuery.refetch();
                if (view === "organizations") void organizationsQuery.refetch();
                if (view === "users") void usersQuery.refetch();
              }}
            />
          ) : isLoading ? (
            <p className="platform-admin-muted">Loading {view}…</p>
          ) : view === "jobs" ? (
            <JobsTable items={jobsQuery.data?.items ?? []} />
          ) : view === "organizations" ? (
            <OrganizationsTable
              items={organizationsQuery.data?.items ?? []}
            />
          ) : (
            <UsersTable items={usersQuery.data?.items ?? []} />
          )}

          {activePage && (
            <footer className="platform-admin-pagination">
              <span>
                {activePage.total_count.toLocaleString()} total · Page{" "}
                {activePage.page} of{" "}
                {Math.max(1, Math.ceil(activePage.total_count / PAGE_SIZE))}
              </span>
              <div>
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  type="button"
                >
                  Previous
                </button>
                <button
                  disabled={page * PAGE_SIZE >= activePage.total_count}
                  onClick={() => setPage((value) => value + 1)}
                  type="button"
                >
                  Next
                </button>
              </div>
            </footer>
          )}
        </section>
      )}
    </main>
  );
}

function Metric({ label, value }: { label: string; value?: number }) {
  return (
    <article className="platform-admin-metric">
      <span>{label}</span>
      <strong>{value === undefined ? "—" : value.toLocaleString()}</strong>
    </article>
  );
}

function AdminError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="platform-admin-error" role="alert">
      <span>{message}</span>
      <button onClick={onRetry} type="button">
        Retry
      </button>
    </div>
  );
}

function OrganizationsTable({
  items,
}: {
  items: PlatformAdminOrganization[];
}) {
  return (
    <div className="platform-admin-table-wrap">
      <table className="platform-admin-table">
        <thead>
          <tr>
            <th>Organization</th>
            <th>Type</th>
            <th>Users</th>
            <th>Websites</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>{item.name}</td>
              <td>{item.is_personal ? "Personal" : "Organization"}</td>
              <td>{item.user_count}</td>
              <td>{item.website_count}</td>
              <td>{formatDate(item.created_at)}</td>
            </tr>
          ))}
          {items.length === 0 && <EmptyRow columns={5} />}
        </tbody>
      </table>
    </div>
  );
}

function UsersTable({ items }: { items: PlatformAdminUser[] }) {
  return (
    <div className="platform-admin-table-wrap">
      <table className="platform-admin-table">
        <thead>
          <tr>
            <th>User</th>
            <th>Organization</th>
            <th>Role</th>
            <th>Account</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <strong>
                  {[item.first_name, item.last_name].filter(Boolean).join(" ") ||
                    item.email}
                </strong>
                <small>{item.email}</small>
              </td>
              <td>{item.organization_name}</td>
              <td>
                {item.is_platform_admin
                  ? "Platform admin"
                  : formatLabel(item.role)}
              </td>
              <td>{item.is_active ? "Active" : "Inactive"}</td>
              <td>{formatDate(item.created_at)}</td>
            </tr>
          ))}
          {items.length === 0 && <EmptyRow columns={5} />}
        </tbody>
      </table>
    </div>
  );
}

function JobsTable({ items }: { items: PlatformAdminJob[] }) {
  return (
    <div className="platform-admin-table-wrap">
      <table className="platform-admin-table">
        <thead>
          <tr>
            <th>Type</th>
            <th>Target</th>
            <th>Status</th>
            <th>Organization</th>
            <th>Created</th>
            <th>Error</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={`${item.job_type}-${item.id}`}>
              <td>{formatLabel(item.job_type)}</td>
              <td className="platform-admin-target">{item.target ?? "—"}</td>
              <td>
                <span className={`platform-admin-job-status is-${item.status}`}>
                  {formatLabel(item.status)}
                </span>
              </td>
              <td>
                <strong>{item.organization_name}</strong>
                <small className="platform-admin-id">
                  {item.organization_id}
                </small>
              </td>
              <td>{formatDate(item.created_at)}</td>
              <td className="platform-admin-error-detail">
                {item.error ?? "—"}
              </td>
            </tr>
          ))}
          {items.length === 0 && <EmptyRow columns={6} />}
        </tbody>
      </table>
    </div>
  );
}

function EmptyRow({ columns }: { columns: number }) {
  return (
    <tr>
      <td className="platform-admin-empty" colSpan={columns}>
        No matching records.
      </td>
    </tr>
  );
}

function formatLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) =>
    letter.toUpperCase(),
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
