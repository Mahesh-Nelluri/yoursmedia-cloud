import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  ClipboardCheck,
  FileDown,
  FileText,
  FolderTree,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Sun,
  Upload,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";

const LINKS = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/admin/documents", label: "Documents", icon: FileText, end: true },
  { to: "/admin/approvals", label: "Approvals", icon: ClipboardCheck, badgeKey: "pending" },
  { to: "/admin/documents/new", label: "Upload document", icon: Upload, end: true },
  { to: "/admin/bulk-upload", label: "Bulk upload", icon: UploadCloud },
  { to: "/admin/categories", label: "Categories", icon: FolderTree },
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/activity", label: "Activity log", icon: Activity },
  { to: "/admin/reports", label: "Reports", icon: FileDown },
];

const navClass = ({ isActive }) =>
  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
    isActive
      ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
  }`;

function SidebarContent({ pending, onNavigate }) {
  return (
    <>
      <Link to="/admin" className="flex items-center gap-2 px-2 py-1 font-bold tracking-tight" onClick={onNavigate}>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
          <GraduationCap className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="leading-tight">
          <span className="block text-sm">YoursMedia.cloud</span>
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">Admin panel</span>
        </span>
      </Link>
      <nav className="mt-6 flex-1 space-y-1" aria-label="Admin navigation">
        {LINKS.map((item) => {
          const Icon = item.icon;
          const badge = item.badgeKey === "pending" ? pending : 0;
          return (
            <NavLink key={item.to} to={item.to} end={Boolean(item.end)} className={navClass} onClick={onNavigate}>
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1">{item.label}</span>
              {badge > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-100 px-1.5 text-[11px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                  {badge}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>
      <div className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-800">
        <Link to="/" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" onClick={onNavigate}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to student portal
        </Link>
      </div>
    </>
  );
}

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    api("/api/admin/documents?status=pending&per_page=1")
      .then((data) => setPending(data.pagination?.total || 0))
      .catch(() => {});
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  const initials = user?.name
    ? user.name
        .split(" ")
        .filter(Boolean)
        .map((part) => part[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "";

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:flex">
        <SidebarContent pending={pending} />
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900" aria-label="Admin navigation drawer">
            <button type="button" className="btn-icon absolute right-3 top-3" onClick={() => setDrawerOpen(false)} aria-label="Close menu">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            <SidebarContent pending={pending} onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-col lg:ml-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 sm:px-6">
          <div className="flex items-center gap-2">
            <button type="button" className="btn-icon lg:hidden" onClick={() => setDrawerOpen(true)} aria-label="Open admin menu">
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Administrator dashboard</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Link to="/" className="btn-ghost btn-sm hidden sm:inline-flex">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Student portal
            </Link>
            <button type="button" className="btn-icon" onClick={toggleTheme} aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}>
              {isDark ? <Sun className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
            </button>
            <div className="ml-1 flex items-center gap-2 border-l border-slate-200 pl-2 dark:border-slate-700">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">{initials || "A"}</span>
              <span className="hidden text-sm font-medium md:inline">{user?.name}</span>
            </div>
            <button type="button" className="btn-icon" onClick={handleLogout} aria-label="Sign out" title="Sign out">
              <LogOut className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
