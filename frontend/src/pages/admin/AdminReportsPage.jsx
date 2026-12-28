import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, FileDown, FileSpreadsheet, Star } from "lucide-react";
import { API_BASE, api, qs } from "../../lib/api";
import { formatDate, formatNumber } from "../../lib/format";
import { EmptyState, ErrorBanner, PageLoader } from "../../components/ui";

export default function AdminReportsPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setStats(await api("/api/admin/stats"));
    } catch (err) {
      setError(err.message || "Could not load report data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const documentsHref = `${API_BASE}/api/admin/reports/documents.csv`;
  const downloadsHref = `${API_BASE}/api/admin/reports/downloads.csv?${qs({ date_from: dateFrom, date_to: dateTo })}`;

  if (loading && !stats) return <PageLoader label="Loading reports..." />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Reports</h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Export library data as CSV files that open in Excel, Google Sheets or LibreOffice.
        </p>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card flex flex-col p-5 sm:p-6">
          <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
            <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="text-base font-semibold">Document library report</h2>
          <p className="mt-1.5 flex-1 text-sm text-slate-600 dark:text-slate-400">
            Every document with its category, format, size, version, status, featured flag, downloads, views, uploader and
            dates.
          </p>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            {stats ? `${formatNumber(stats.totals.documents)} documents in the library` : ""}
          </p>
          <a href={documentsHref} className="btn-primary mt-4 self-start" download>
            <FileDown className="h-4 w-4" aria-hidden="true" /> Export documents CSV
          </a>
        </div>

        <div className="card flex flex-col p-5 sm:p-6">
          <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
            <Download className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="text-base font-semibold">Download analytics report</h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            One row per download with the document title, student email, date and time. Optional date range filters below.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="report-from" className="label">
                From
              </label>
              <input id="report-from" type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} className="input" />
            </div>
            <div>
              <label htmlFor="report-to" className="label">
                To
              </label>
              <input id="report-to" type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} className="input" />
            </div>
          </div>
          <a href={downloadsHref} className="btn-primary mt-4 self-start" download>
            <FileDown className="h-4 w-4" aria-hidden="true" /> Export downloads CSV
          </a>
        </div>
      </div>

      <section aria-labelledby="report-top-heading" className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 id="report-top-heading" className="flex items-center gap-2 text-base font-semibold">
            <Star className="h-4 w-4 text-amber-500" aria-hidden="true" /> Most downloaded resources
          </h2>
          <Link to="/admin" className="link text-sm">
            Back to dashboard
          </Link>
        </div>
        {!stats || stats.top_documents.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={Download} title="No download data yet" message="Publish resources and share them with students to collect analytics." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800">
              <thead>
                <tr>
                  <th scope="col" className="th">
                    #
                  </th>
                  <th scope="col" className="th">
                    Resource
                  </th>
                  <th scope="col" className="th">
                    Category
                  </th>
                  <th scope="col" className="th">
                    Format
                  </th>
                  <th scope="col" className="th text-right">
                    Downloads
                  </th>
                  <th scope="col" className="th text-right">
                    Views
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stats.top_documents.map((doc, index) => (
                  <tr key={doc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="td text-slate-500 dark:text-slate-400">{index + 1}</td>
                    <td className="td">
                      <Link to={`/documents/${doc.id}`} className="link">
                        {doc.title}
                      </Link>
                    </td>
                    <td className="td text-slate-600 dark:text-slate-300">{doc.category || "Uncategorized"}</td>
                    <td className="td uppercase text-slate-600 dark:text-slate-300">{doc.file_type}</td>
                    <td className="td text-right font-semibold">{formatNumber(doc.download_count)}</td>
                    <td className="td text-right text-slate-600 dark:text-slate-300">{formatNumber(doc.view_count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {stats && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Reporting period data generated on {formatDate(new Date().toISOString())}. Download report entries: {formatNumber(stats.totals.downloads)}.
        </p>
      )}
    </div>
  );
}
