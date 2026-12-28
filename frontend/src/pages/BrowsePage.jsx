import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FileSearch, Filter, Search, Star, X } from "lucide-react";
import { api, qs } from "../lib/api";
import { DOCUMENT_FORMATS, flattenCategories } from "../lib/format";
import DocumentCard from "../components/DocumentCard";
import { EmptyState, ErrorBanner, Pagination, SkeletonCard } from "../components/ui";

const SORT_OPTIONS = [
  { value: "latest", label: "Latest first" },
  { value: "popular", label: "Most downloaded" },
  { value: "trending", label: "Trending this month" },
  { value: "title", label: "Title (A–Z)" },
  { value: "oldest", label: "Oldest first" },
];

export default function BrowsePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const params = useMemo(() => Object.fromEntries(searchParams.entries()), [searchParams]);
  const { q = "", category = "", format = "", sort = "latest", date_from = "", date_to = "", featured = "", page = "1" } = params;

  const [searchInput, setSearchInput] = useState(q);
  const [data, setData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    setSearchInput(q);
  }, [q]);

  useEffect(() => {
    api("/api/categories")
      .then((result) => setCategories(flattenCategories(result.categories)))
      .catch(() => {});
  }, []);

  const update = useCallback(
    (patch) => {
      const next = { ...params, ...patch };
      if (!("page" in patch)) next.page = "";
      Object.keys(next).forEach((key) => {
        if (next[key] === "" || next[key] === undefined || next[key] === null) delete next[key];
      });
      if (next.page === "1") delete next.page;
      setSearchParams(next);
    },
    [params, setSearchParams]
  );

  // Debounced search: update the URL after the student stops typing.
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === (q || "")) return undefined;
    const timer = setTimeout(() => update({ q: trimmed }), 350);
    return () => clearTimeout(timer);
  }, [searchInput, q, update]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const query = qs({ q, category, format, sort, date_from, date_to, featured, page, per_page: 9 });
    api(`/api/documents?${query}`, { signal: controller.signal })
      .then((result) => setData(result))
      .catch((err) => {
        if (err.name !== "AbortError") setError(err.message || "Could not load documents.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [q, category, format, sort, date_from, date_to, featured, page]);

  const selectedFormats = format ? format.split(",").filter(Boolean) : [];
  const toggleFormat = (value) => {
    const next = selectedFormats.includes(value)
      ? selectedFormats.filter((item) => item !== value)
      : [...selectedFormats, value];
    update({ format: next.join(",") });
  };

  const activeFilterCount = [category, format, date_from, date_to, featured].filter(Boolean).length;
  const hasAnyFilter = activeFilterCount > 0 || Boolean(q);
  const items = data?.items || [];
  const pagination = data?.pagination;

  const searchForm = (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        update({ q: searchInput.trim() });
      }}
      className="relative flex-1"
      role="search"
    >
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      <input
        value={searchInput}
        onChange={(event) => setSearchInput(event.target.value)}
        placeholder="Search by title, keyword, subject or category"
        aria-label="Search documents"
        className="input pl-9"
      />
    </form>
  );

  const filtersPanel = (
    <div className="space-y-5">
      <div>
        <p className="label">Category</p>
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => update({ category: "" })}
            className={`block w-full rounded-lg px-3 py-1.5 text-left text-sm transition-colors ${
              !category
                ? "bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            All categories
          </button>
          {categories.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => update({ category: item.slug })}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-sm transition-colors ${
                item.depth > 0 ? "pl-6" : ""
              } ${
                category === item.slug || String(item.id) === category
                  ? "bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <span className="truncate">{item.name}</span>
              <span className="shrink-0 text-xs text-slate-400">{item.document_count}</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="label">File format</p>
        <div className="flex flex-wrap gap-2">
          {DOCUMENT_FORMATS.map((item) => {
            const active = selectedFormats.includes(item.value);
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => toggleFormat(item.value)}
                aria-pressed={active}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-slate-300 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="label">Upload date</p>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="date-from" className="sr-only">
              Uploaded from
            </label>
            <input
              id="date-from"
              type="date"
              value={date_from}
              max={date_to || undefined}
              onChange={(event) => update({ date_from: event.target.value })}
              className="input"
            />
          </div>
          <div>
            <label htmlFor="date-to" className="sr-only">
              Uploaded to
            </label>
            <input
              id="date-to"
              type="date"
              value={date_to}
              min={date_from || undefined}
              onChange={(event) => update({ date_to: event.target.value })}
              className="input"
            />
          </div>
        </div>
        <p className="help">From and to dates (optional).</p>
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
        <input
          type="checkbox"
          checked={featured === "1"}
          onChange={(event) => update({ featured: event.target.checked ? "1" : "" })}
          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
        />
        <Star className="h-4 w-4 text-amber-500" aria-hidden="true" /> Featured only
      </label>

      {activeFilterCount > 0 && (
        <button
          type="button"
          onClick={() => update({ category: "", format: "", date_from: "", date_to: "", featured: "" })}
          className="btn-ghost btn-sm w-full"
        >
          <X className="h-4 w-4" aria-hidden="true" /> Clear filters
        </button>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="page-title">Browse resources</h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Find study notes, guides and revision packs by subject, format and upload date.
        </p>
      </div>

      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center">
        {searchForm}
        <div className="flex gap-2">
          <button type="button" className="btn-secondary lg:hidden" onClick={() => setShowFilters((value) => !value)} aria-expanded={showFilters}>
            <Filter className="h-4 w-4" aria-hidden="true" /> Filters
            {activeFilterCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>
          <select
            value={sort}
            onChange={(event) => update({ sort: event.target.value })}
            aria-label="Sort documents"
            className="input sm:w-52"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <aside className={`${showFilters ? "block" : "hidden"} lg:block`} aria-label="Filters">
          <div className="card p-4 lg:sticky lg:top-24">{filtersPanel}</div>
        </aside>

        <section aria-live="polite" aria-busy={loading}>
          {error && (
            <div className="mb-5">
              <ErrorBanner message={error} onRetry={() => update({ page: String(pagination?.page || 1) })} />
            </div>
          )}

          {!error && !loading && data && (
            <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
              {pagination.total === 0
                ? "No resources found"
                : `Showing ${(pagination.page - 1) * pagination.per_page + 1}–${Math.min(
                    pagination.total,
                    pagination.page * pagination.per_page
                  )} of ${pagination.total} ${pagination.total === 1 ? "resource" : "resources"}`}
              {q && (
                <>
                  {" "}
                  for <span className="font-medium text-slate-700 dark:text-slate-200">“{q}”</span>
                </>
              )}
            </p>
          )}

          {loading && !data ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((item) => (
                <SkeletonCard key={item} />
              ))}
            </div>
          ) : items.length === 0 && !error ? (
            <EmptyState
              icon={FileSearch}
              title="No resources match your search"
              message="Try a different keyword, remove a filter, or clear everything to see the full library."
              action={
                hasAnyFilter ? (
                  <button type="button" className="btn-primary" onClick={() => setSearchParams({})}>
                    Clear search and filters
                  </button>
                ) : (
                  <span className="text-sm text-slate-500 dark:text-slate-400">New resources will appear here when published.</span>
                )
              }
            />
          ) : (
            <>
              <div className={`grid gap-5 transition-opacity sm:grid-cols-2 xl:grid-cols-3 ${loading ? "opacity-60" : ""}`}>
                {items.map((doc) => (
                  <DocumentCard key={doc.id} doc={doc} />
                ))}
              </div>
              <Pagination
                page={Number(pagination?.page) || 1}
                pages={pagination?.pages || 1}
                onChange={(next) => {
                  update({ page: String(next) });
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
