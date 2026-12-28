import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertCircle, Bookmark, BookOpen, Clock, Download, FolderOpen, HardDrive, Star, Upload, Users } from "lucide-react";
import { api } from "../../lib/api";
import { formatBytes, formatDateTime, formatLabel, formatNumber, timeAgo } from "../../lib/format";
import { useTheme } from "../../context/ThemeContext";
import { Badge, EmptyState, ErrorBanner, PageLoader, StatusBadge } from "../../components/ui";

const PIE_COLORS = ["#6366f1", "#8b5cf6", "#06b6d4", "#10b981", "#f59e0b", "#f43f5e"];

export default function AdminDashboardPage() {
  const { isDark } = useTheme();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setStats(await api("/api/admin/stats"));
    } catch (err) {
      setError(err.message || "Could not load dashboard statistics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  if (loading && !stats) return <PageLoader label="Loading dashboard..." />;

  if (error && !stats) {
    return <ErrorBanner message={error} onRetry={() => setReloadKey((key) => key + 1)} />;
  }

  if (!stats) return null;

  const totals = stats.totals;
  const tickFill = isDark ? "#94a3b8" : "#64748b";
  const gridStroke = isDark ? "#1e293b" : "#e2e8f0";
  const tooltipStyle = {
    backgroundColor: isDark ? "#0f172a" : "#ffffff",
    border: `1px solid ${isDark ? "#334155" : "#e2e8f0"}`,
    borderRadius: 10,
    fontSize: 12,
    color: isDark ? "#e2e8f0" : "#0f172a",
  };

  const downloadsData = stats.downloads_by_day.map((item) => ({ day: item.date.slice(5), downloads: item.count }));
  const uploadsData = stats.uploads_by_day.map((item) => ({ day: item.date.slice(5), uploads: item.count }));
  const formatData = stats.documents_by_format.map((item) => ({ name: item.format.toUpperCase(), value: item.count }));
  const categoryData = stats.documents_by_category.map((item) => ({ name: item.name, count: item.count }));

  const cards = [
    {
      label: "Total documents",
      value: formatNumber(totals.documents),
      sub: `${totals.published} published · ${totals.pending} pending · ${totals.draft} draft`,
      icon: BookOpen,
      tone: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300",
      to: "/admin/documents",
    },
    {
      label: "Total downloads",
      value: formatNumber(totals.downloads),
      sub: `${formatNumber(totals.views)} document views`,
      icon: Download,
      tone: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
      to: "/admin/reports",
    },
    {
      label: "Registered users",
      value: formatNumber(totals.users),
      sub: `${totals.students} students · ${totals.admins} admins`,
      icon: Users,
      tone: "bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300",
      to: "/admin/users",
    },
    {
      label: "Categories",
      value: formatNumber(totals.categories),
      sub: `${formatNumber(totals.bookmarks)} bookmarks · ${formatNumber(totals.collections)} collections`,
      icon: FolderOpen,
      tone: "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300",
      to: "/admin/categories",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">Overview of the document library, downloads and portal activity.</p>
        </div>
        <div className="flex gap-2">
          <Link to="/admin/documents/new" className="btn-primary">
            <Upload className="h-4 w-4" aria-hidden="true" /> Upload document
          </Link>
          <Link to="/admin/bulk-upload" className="btn-secondary">
            Bulk upload
          </Link>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => setReloadKey((key) => key + 1)} />}

      {totals.pending > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {totals.pending} {totals.pending === 1 ? "document is" : "documents are"} waiting for approval.
          </span>
          <Link to="/admin/approvals" className="font-semibold underline underline-offset-2">
            Review approvals
          </Link>
        </div>
      )}

      {/* Stat cards */}
      <section aria-label="Key statistics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.label} to={card.to} className="card p-5 transition-shadow hover:shadow-md">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">{card.label}</p>
                  <p className="mt-1.5 text-3xl font-bold leading-none">{card.value}</p>
                </div>
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${card.tone}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{card.sub}</p>
            </Link>
          );
        })}
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="card flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <HardDrive className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold">{formatBytes(totals.storage_bytes)}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Storage used by documents</p>
          </div>
        </div>
        <div className="card flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold">{totals.pending} pending approval</p>
            <Link to="/admin/approvals" className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
              Open approval queue
            </Link>
          </div>
        </div>
        <div className="card flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
            <Bookmark className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold">{formatNumber(totals.bookmarks)} saved bookmarks</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{totals.active_users} active user accounts</p>
          </div>
        </div>
      </section>

      {/* Charts */}
      <section className="grid gap-5 xl:grid-cols-3">
        <div className="card p-5 xl:col-span-2">
          <h2 className="text-base font-semibold">Downloads in the last 14 days</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Daily document downloads recorded by the portal.</p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={downloadsData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="downloadsFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: tickFill }} tickLine={false} axisLine={{ stroke: gridStroke }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickFill }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="downloads" stroke="#6366f1" strokeWidth={2} fill="url(#downloadsFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="text-base font-semibold">Documents by format</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Share of PDF, DOC and DOCX resources.</p>
          {formatData.length === 0 ? (
            <p className="mt-8 text-center text-sm text-slate-500 dark:text-slate-400">No documents yet.</p>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={formatData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={3}>
                    {formatData.map((entry, index) => (
                      <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 12, color: tickFill }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-3">
        <div className="card p-5">
          <h2 className="text-base font-semibold">Documents by category</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Largest categories in the library.</p>
          {categoryData.length === 0 ? (
            <p className="mt-8 text-center text-sm text-slate-500 dark:text-slate-400">No documents yet.</p>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryData} layout="vertical" margin={{ top: 0, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: tickFill }} tickLine={false} axisLine={{ stroke: gridStroke }} />
                  <YAxis type="category" dataKey="name" width={104} tick={{ fontSize: 11, fill: tickFill }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: isDark ? "#1e293b" : "#f1f5f9" }} />
                  <Bar dataKey="count" fill="#6366f1" radius={[0, 4, 4, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card p-5 xl:col-span-2">
          <h2 className="text-base font-semibold">Uploads in the last 14 days</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">New documents added per day.</p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={uploadsData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: tickFill }} tickLine={false} axisLine={{ stroke: gridStroke }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickFill }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: isDark ? "#1e293b" : "#f1f5f9" }} />
                <Bar dataKey="uploads" fill="#8b5cf6" radius={[4, 4, 0, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Top documents and recent activity */}
      <section className="grid gap-5 xl:grid-cols-2">
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Star className="h-4 w-4 text-amber-500" aria-hidden="true" /> Most downloaded resources
            </h2>
            <Link to="/admin/reports" className="link text-sm">
              Reports
            </Link>
          </div>
          {stats.top_documents.length === 0 ? (
            <div className="p-5">
              <EmptyState icon={BookOpen} title="No published documents yet" message="Upload and publish a document to see analytics here." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800">
                <thead>
                  <tr>
                    <th scope="col" className="th">
                      Resource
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
                      <td className="td">
                        <Link to={`/documents/${doc.id}`} className="link">
                          {index + 1}. {doc.title}
                        </Link>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{doc.category || "Uncategorized"}</p>
                      </td>
                      <td className="td">
                        <Badge color="slate">{doc.file_type.toUpperCase()}</Badge>
                      </td>
                      <td className="td text-right font-semibold">{formatNumber(doc.download_count)}</td>
                      <td className="td text-right text-slate-600 dark:text-slate-300">{formatNumber(doc.view_count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-base font-semibold">Recent admin activity</h2>
            <Link to="/admin/activity" className="link text-sm">
              Full log
            </Link>
          </div>
          {stats.recent_activity.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">No admin activity recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.recent_activity.map((entry) => (
                <li key={entry.id} className="flex items-start justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      <Badge color="indigo">{formatLabel(entry.action)}</Badge>
                    </p>
                    <p className="mt-1 truncate text-sm text-slate-600 dark:text-slate-300">{entry.details || "—"}</p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{entry.user?.name || "System"}</p>
                  </div>
                  <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400" title={formatDateTime(entry.created_at)}>
                    {timeAgo(entry.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
