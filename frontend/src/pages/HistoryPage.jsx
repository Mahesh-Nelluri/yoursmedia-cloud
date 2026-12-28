import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Clock, Download, Eye, History as HistoryIcon } from "lucide-react";
import { api, qs } from "../lib/api";
import { formatBytes, formatDateTime, timeAgo } from "../lib/format";
import DocumentCard from "../components/DocumentCard";
import { EmptyState, ErrorBanner, PageLoader, Pagination } from "../components/ui";

export default function HistoryPage() {
  const [tab, setTab] = useState("downloads");

  const [downloads, setDownloads] = useState({ items: [], pagination: null });
  const [page, setPage] = useState(1);
  const [downloadsLoading, setDownloadsLoading] = useState(true);
  const [downloadsError, setDownloadsError] = useState("");

  const [recent, setRecent] = useState([]);
  const [recentLoading, setRecentLoading] = useState(false);
  const [recentError, setRecentError] = useState("");

  const loadDownloads = useCallback(async () => {
    setDownloadsLoading(true);
    setDownloadsError("");
    try {
      const data = await api(`/api/history/downloads?${qs({ page, per_page: 12 })}`);
      setDownloads({ items: data.items || [], pagination: data.pagination });
    } catch (err) {
      setDownloadsError(err.message);
    } finally {
      setDownloadsLoading(false);
    }
  }, [page]);

  const loadRecent = useCallback(async () => {
    setRecentLoading(true);
    setRecentError("");
    try {
      const data = await api("/api/history/recent?limit=12");
      setRecent(data.items || []);
    } catch (err) {
      setRecentError(err.message);
    } finally {
      setRecentLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "downloads") loadDownloads();
  }, [tab, loadDownloads]);

  useEffect(() => {
    if (tab === "recent") loadRecent();
  }, [tab, loadRecent]);

  const tabClass = (value) =>
    `rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
      tab === value
        ? "bg-indigo-600 text-white"
        : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
    }`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="page-title">My activity</h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">Review the resources you downloaded and viewed recently.</p>
      </div>

      <div className="mb-6 inline-flex gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900" role="tablist" aria-label="Activity views">
        <button type="button" role="tab" aria-selected={tab === "downloads"} className={tabClass("downloads")} onClick={() => setTab("downloads")}>
          <Download className="mr-1.5 inline h-4 w-4" aria-hidden="true" /> Download history
        </button>
        <button type="button" role="tab" aria-selected={tab === "recent"} className={tabClass("recent")} onClick={() => setTab("recent")}>
          <Clock className="mr-1.5 inline h-4 w-4" aria-hidden="true" /> Recently viewed
        </button>
      </div>

      {tab === "downloads" && (
        <section aria-label="Download history">
          {downloadsError && (
            <div className="mb-5">
              <ErrorBanner message={downloadsError} onRetry={loadDownloads} />
            </div>
          )}
          {downloadsLoading ? (
            <PageLoader label="Loading download history..." />
          ) : downloads.items.length === 0 && !downloadsError ? (
            <EmptyState
              icon={HistoryIcon}
              title="No downloads yet"
              message="When you download a resource, it will be listed here with the date and time."
              action={
                <Link to="/documents" className="btn-primary">
                  Find resources
                </Link>
              }
            />
          ) : (
            <>
              <div className="table-wrap">
                <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800">
                  <thead>
                    <tr>
                      <th scope="col" className="th">
                        Resource
                      </th>
                      <th scope="col" className="th">
                        Format
                      </th>
                      <th scope="col" className="th">
                        Size
                      </th>
                      <th scope="col" className="th">
                        Downloaded
                      </th>
                      <th scope="col" className="th text-right">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {downloads.items.map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="td">
                          <Link to={`/documents/${entry.document_id}`} className="link">
                            {entry.document?.title || "Resource"}
                          </Link>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{entry.document?.category?.name || "Uncategorized"}</p>
                        </td>
                        <td className="td uppercase text-slate-600 dark:text-slate-300">{entry.document?.file_type || "—"}</td>
                        <td className="td text-slate-600 dark:text-slate-300">{formatBytes(entry.document?.file_size)}</td>
                        <td className="td text-slate-600 dark:text-slate-300">{formatDateTime(entry.downloaded_at)}</td>
                        <td className="td text-right">
                          <a href={`/api/documents/${entry.document_id}/download`} className="link text-sm">
                            Download again
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={Number(downloads.pagination?.page) || 1} pages={downloads.pagination?.pages || 1} onChange={setPage} />
            </>
          )}
        </section>
      )}

      {tab === "recent" && (
        <section aria-label="Recently viewed documents">
          {recentError && (
            <div className="mb-5">
              <ErrorBanner message={recentError} onRetry={loadRecent} />
            </div>
          )}
          {recentLoading ? (
            <PageLoader label="Loading recently viewed..." />
          ) : recent.length === 0 && !recentError ? (
            <EmptyState
              icon={Eye}
              title="Nothing viewed yet"
              message="Open a resource detail page and it will appear here so you can find it again quickly."
              action={
                <Link to="/documents" className="btn-primary">
                  Browse resources
                </Link>
              }
            />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {recent.map((doc) => (
                <div key={doc.id}>
                  <DocumentCard doc={doc} />
                  <p className="mt-1.5 px-1 text-xs text-slate-500 dark:text-slate-400">Viewed {timeAgo(doc.viewed_at)}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
