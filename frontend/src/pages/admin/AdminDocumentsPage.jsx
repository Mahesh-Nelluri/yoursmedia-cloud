import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, EyeOff, FileSearch, Pencil, Search, Send, Star, Trash2, Upload, UploadCloud } from "lucide-react";
import { api, qs } from "../../lib/api";
import { DOCUMENT_FORMATS, flattenCategories, formatDate, formatNumber, useDebounced } from "../../lib/format";
import { useToast } from "../../context/ToastContext";
import { Badge, ConfirmDialog, EmptyState, ErrorBanner, PageLoader, Pagination, Spinner, StatusBadge } from "../../components/ui";

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "published", label: "Published" },
  { value: "pending", label: "Pending approval" },
  { value: "draft", label: "Draft" },
];

const SORT_OPTIONS = [
  { value: "latest", label: "Latest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "popular", label: "Most downloaded" },
  { value: "title", label: "Title (A–Z)" },
  { value: "trending", label: "Trending" },
];

export default function AdminDocumentsPage() {
  const toast = useToast();
  const [filters, setFilters] = useState({ q: "", status: "all", category: "", format: "", sort: "latest" });
  const [page, setPage] = useState(1);
  const debouncedQ = useDebounced(filters.q, 350);

  const [data, setData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    api("/api/categories")
      .then((result) => setCategories(flattenCategories(result.categories)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setPage(1);
  }, [debouncedQ]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = qs({
        q: debouncedQ,
        status: filters.status,
        category: filters.category,
        format: filters.format,
        sort: filters.sort,
        page,
        per_page: 10,
      });
      const result = await api(`/api/admin/documents?${query}`);
      setData(result);
    } catch (err) {
      setError(err.message || "Could not load documents.");
    } finally {
      setLoading(false);
    }
  }, [debouncedQ, filters.status, filters.category, filters.format, filters.sort, page]);

  useEffect(() => {
    load();
  }, [load]);

  const updateFilter = (patch) => {
    setFilters((current) => ({ ...current, ...patch }));
    if (!("q" in patch)) setPage(1);
  };

  const changeStatus = async (doc, action) => {
    setBusyId(doc.id);
    try {
      const result = await api(`/api/documents/${doc.id}/${action}`, { method: "POST" });
      toast.success(result.message || "Document updated.");
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const toggleFeatured = async (doc) => {
    setBusyId(doc.id);
    try {
      const result = await api(`/api/documents/${doc.id}/feature`, {
        method: "POST",
        body: { featured: !doc.is_featured },
      });
      toast.success(result.message || "Updated.");
      setData((current) =>
        current
          ? { ...current, items: current.items.map((item) => (item.id === doc.id ? { ...item, is_featured: result.document.is_featured } : item)) }
          : current
      );
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const deleteDocument = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const result = await api(`/api/documents/${deleteTarget.id}`, { method: "DELETE" });
      toast.success(result.message || "Document deleted.");
      const wasLastOnPage = data && data.items.length === 1;
      setDeleteTarget(null);
      if (wasLastOnPage && page > 1) setPage(page - 1);
      else await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const items = data?.items || [];
  const pagination = data?.pagination;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Documents</h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">Search, filter, publish, feature and edit all uploaded resources.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/documents/new" className="btn-primary">
            <Upload className="h-4 w-4" aria-hidden="true" /> Upload document
          </Link>
          <Link to="/admin/bulk-upload" className="btn-secondary">
            <UploadCloud className="h-4 w-4" aria-hidden="true" /> Bulk upload
          </Link>
        </div>
      </div>

      {/* Toolbar */}
      <div className="card grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-5">
        <div className="relative xl:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            value={filters.q}
            onChange={(event) => updateFilter({ q: event.target.value })}
            placeholder="Search title, description, category..."
            aria-label="Search documents"
            className="input pl-9"
          />
        </div>
        <select value={filters.status} onChange={(event) => updateFilter({ status: event.target.value })} aria-label="Filter by status" className="input">
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select value={filters.category} onChange={(event) => updateFilter({ category: event.target.value })} aria-label="Filter by category" className="input">
          <option value="">All categories</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.depth > 0 ? `— ${category.name}` : category.name}
            </option>
          ))}
        </select>
        <div className="flex gap-3">
          <select value={filters.format} onChange={(event) => updateFilter({ format: event.target.value })} aria-label="Filter by format" className="input">
            <option value="">All formats</option>
            {DOCUMENT_FORMATS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <select value={filters.sort} onChange={(event) => updateFilter({ sort: event.target.value })} aria-label="Sort documents" className="input">
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading && !data ? (
        <PageLoader label="Loading documents..." />
      ) : items.length === 0 && !error ? (
        <EmptyState
          icon={FileSearch}
          title="No documents found"
          message="No uploaded documents match these filters. Try another search or clear the filters."
          action={
            <button type="button" className="btn-secondary" onClick={() => { setFilters({ q: "", status: "all", category: "", format: "", sort: "latest" }); setPage(1); }}>
              Clear filters
            </button>
          }
        />
      ) : (
        <>
          <div className="table-wrap">
            <table className={`min-w-full divide-y divide-slate-200 dark:divide-slate-800 ${loading ? "opacity-60" : ""}`}>
              <thead>
                <tr>
                  <th scope="col" className="th">
                    Title
                  </th>
                  <th scope="col" className="th">
                    Category
                  </th>
                  <th scope="col" className="th">
                    Format
                  </th>
                  <th scope="col" className="th">
                    Status
                  </th>
                  <th scope="col" className="th text-center">
                    Featured
                  </th>
                  <th scope="col" className="th text-right">
                    Downloads
                  </th>
                  <th scope="col" className="th">
                    Uploaded
                  </th>
                  <th scope="col" className="th text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((doc) => (
                  <tr key={doc.id} className="align-top hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="td max-w-xs">
                      <Link to={`/documents/${doc.id}`} className="link line-clamp-2">
                        {doc.title}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {doc.original_filename} · {doc.uploaded_by?.name || "Unknown"}
                      </p>
                    </td>
                    <td className="td text-slate-600 dark:text-slate-300">{doc.category?.name || "—"}</td>
                    <td className="td">
                      <Badge color={doc.file_type === "pdf" ? "rose" : "sky"}>{doc.file_type.toUpperCase()}</Badge>
                    </td>
                    <td className="td">
                      <StatusBadge status={doc.status} />
                    </td>
                    <td className="td text-center">
                      <button
                        type="button"
                        onClick={() => toggleFeatured(doc)}
                        disabled={busyId === doc.id}
                        className={`btn-icon ${doc.is_featured ? "text-amber-500 hover:text-amber-600" : ""}`}
                        aria-label={doc.is_featured ? `Remove ${doc.title} from featured` : `Mark ${doc.title} as featured`}
                        aria-pressed={doc.is_featured}
                        title={doc.is_featured ? "Remove from featured" : "Mark as featured"}
                      >
                        <Star className={`h-4 w-4 ${doc.is_featured ? "fill-current" : ""}`} aria-hidden="true" />
                      </button>
                    </td>
                    <td className="td text-right font-medium">{formatNumber(doc.download_count)}</td>
                    <td className="td whitespace-nowrap text-slate-600 dark:text-slate-300">{formatDate(doc.created_at)}</td>
                    <td className="td">
                      <div className="flex items-center justify-end gap-1">
                        <Link to={`/admin/documents/${doc.id}/edit`} className="btn-icon" aria-label={`Edit ${doc.title}`} title="Edit">
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Link>
                        {doc.status === "published" ? (
                          <button
                            type="button"
                            onClick={() => changeStatus(doc, "unpublish")}
                            disabled={busyId === doc.id}
                            className="btn-icon"
                            aria-label={`Unpublish ${doc.title}`}
                            title="Unpublish (move to drafts)"
                          >
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => changeStatus(doc, doc.status === "pending" ? "approve" : "publish")}
                            disabled={busyId === doc.id}
                            className="btn-icon text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10"
                            aria-label={`Publish ${doc.title}`}
                            title={doc.status === "pending" ? "Approve and publish" : "Publish"}
                          >
                            {busyId === doc.id ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(doc)}
                          disabled={busyId === doc.id}
                          className="btn-icon text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                          aria-label={`Delete ${doc.title}`}
                          title="Delete document"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {pagination.total} {pagination.total === 1 ? "document" : "documents"} found
              {pagination.pages > 1 ? ` · page ${pagination.page} of ${pagination.pages}` : ""}
            </p>
            <div className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
              <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Published items are visible to students
            </div>
          </div>
          <Pagination page={Number(pagination?.page) || 1} pages={pagination?.pages || 1} onChange={setPage} />
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete document"
        message={`Delete “${deleteTarget?.title || ""}” permanently? The stored file, versions, bookmarks and notifications for this document are removed. This cannot be undone.`}
        confirmLabel="Delete document"
        danger
        loading={deleting}
        onConfirm={deleteDocument}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
