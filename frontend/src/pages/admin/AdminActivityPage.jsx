import { useCallback, useEffect, useState } from "react";
import { Activity, Search } from "lucide-react";
import { api, qs } from "../../lib/api";
import { formatDateTime, formatLabel, useDebounced } from "../../lib/format";
import { Badge, EmptyState, ErrorBanner, PageLoader, Pagination } from "../../components/ui";

const ACTION_OPTIONS = [
  { value: "", label: "All actions" },
  { value: "document.upload", label: "Document upload" },
  { value: "document.bulk_upload", label: "Bulk upload" },
  { value: "document.update", label: "Document update" },
  { value: "document.delete", label: "Document delete" },
  { value: "document.publish", label: "Document publish" },
  { value: "document.unpublish", label: "Document unpublish" },
  { value: "document.approve", label: "Document approve" },
  { value: "document.reject", label: "Document reject" },
  { value: "document.feature", label: "Mark featured" },
  { value: "document.unfeature", label: "Remove featured" },
  { value: "document.version", label: "New version" },
  { value: "category.create", label: "Category create" },
  { value: "category.update", label: "Category update" },
  { value: "category.delete", label: "Category delete" },
  { value: "user.role_update", label: "User role change" },
  { value: "user.deactivate", label: "User deactivate" },
  { value: "user.activate", label: "User activate" },
];

export default function AdminActivityPage() {
  const [action, setAction] = useState("");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search, 350);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setPage(1);
  }, [action, debouncedSearch]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await api(`/api/admin/activity?${qs({ action: debouncedSearch || action, page, per_page: 20 })}`));
    } catch (err) {
      setError(err.message || "Could not load the activity log.");
    } finally {
      setLoading(false);
    }
  }, [action, debouncedSearch, page]);

  useEffect(() => {
    load();
  }, [load]);

  const items = data?.items || [];
  const pagination = data?.pagination;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Activity log</h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">A record of uploads, edits, deletions, publishing actions and user changes made by administrators.</p>
      </div>

      <div className="card grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Filter by action text, e.g. document.delete"
            aria-label="Filter activity log"
            className="input pl-9"
          />
        </div>
        <select value={action} onChange={(event) => setAction(event.target.value)} aria-label="Filter by action type" className="input">
          {ACTION_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading && !data ? (
        <PageLoader label="Loading activity log..." />
      ) : items.length === 0 && !error ? (
        <EmptyState icon={Activity} title="No activity found" message="No admin actions match this filter yet." />
      ) : (
        <>
          <div className="table-wrap">
            <table className={`min-w-full divide-y divide-slate-200 dark:divide-slate-800 ${loading ? "opacity-60" : ""}`}>
              <thead>
                <tr>
                  <th scope="col" className="th">
                    When
                  </th>
                  <th scope="col" className="th">
                    Administrator
                  </th>
                  <th scope="col" className="th">
                    Action
                  </th>
                  <th scope="col" className="th">
                    Details
                  </th>
                  <th scope="col" className="th">
                    Entity
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((entry) => (
                  <tr key={entry.id} className="align-top hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="td whitespace-nowrap text-slate-600 dark:text-slate-300">{formatDateTime(entry.created_at)}</td>
                    <td className="td">
                      {entry.user ? (
                        <>
                          <p className="font-medium">{entry.user.name}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{entry.user.email}</p>
                        </>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">System</span>
                      )}
                    </td>
                    <td className="td">
                      <Badge color="indigo">{formatLabel(entry.action)}</Badge>
                    </td>
                    <td className="td max-w-md text-slate-600 dark:text-slate-300">{entry.details || "—"}</td>
                    <td className="td whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">
                      {entry.entity_type ? `${entry.entity_type}${entry.entity_id ? ` #${entry.entity_id}` : ""}` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={Number(pagination?.page) || 1} pages={pagination?.pages || 1} onChange={setPage} />
        </>
      )}
    </div>
  );
}
