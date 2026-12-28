import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  Bookmark,
  CheckCheck,
  ChevronDown,
  GraduationCap,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  User as UserIcon,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { timeAgo } from "../lib/format";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

const linkClass = ({ isActive }) =>
  `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    isActive
      ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
  }`;

const mobileLinkClass = ({ isActive }) =>
  `block rounded-lg px-3 py-2.5 text-sm font-medium ${
    isActive
      ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
      : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
  }`;

export default function Navbar() {
  const { user, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [panel, setPanel] = useState(null); // "user" | "notifications" | null
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [search, setSearch] = useState("");
  const panelRef = useRef(null);

  useEffect(() => {
    setMobileOpen(false);
    setPanel(null);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!panel) return undefined;
    const onPointerDown = (event) => {
      if (panelRef.current && !panelRef.current.contains(event.target)) setPanel(null);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setPanel(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [panel]);

  useEffect(() => {
    if (!user) {
      setUnread(0);
      setNotifications([]);
      return undefined;
    }
    let active = true;
    const load = () => {
      api("/api/notifications/unread-count")
        .then((data) => {
          if (active) setUnread(data.unread || 0);
        })
        .catch(() => {});
    };
    load();
    const timer = window.setInterval(load, 60000);
    window.addEventListener("focus", load);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [user]);

  const onSubmitSearch = (event) => {
    event.preventDefault();
    const term = search.trim();
    navigate(term ? `/documents?q=${encodeURIComponent(term)}` : "/documents");
    setSearch("");
  };

  const toggleNotifications = async () => {
    if (panel === "notifications") {
      setPanel(null);
      return;
    }
    setPanel("notifications");
    try {
      const data = await api("/api/notifications?limit=12");
      setNotifications(data.items || []);
      setUnread(data.unread || 0);
    } catch {
      // Keep the previous list if loading fails.
    }
  };

  const openNotification = async (item) => {
    if (!item.is_read) {
      setNotifications((list) => list.map((note) => (note.id === item.id ? { ...note, is_read: true } : note)));
      setUnread((count) => Math.max(0, count - 1));
      api(`/api/notifications/${item.id}/read`, { method: "POST" }).catch(() => {});
    }
    setPanel(null);
    if (item.link) navigate(item.link);
  };

  const markAllRead = async () => {
    try {
      await api("/api/notifications/read-all", { method: "POST" });
      setNotifications((list) => list.map((note) => ({ ...note, is_read: true })));
      setUnread(0);
    } catch {
      // Ignore; the next poll corrects the badge.
    }
  };

  const handleLogout = async () => {
    await logout();
    setPanel(null);
    setMobileOpen(false);
    navigate("/");
  };

  const initials = user
    ? user.name
        .split(" ")
        .filter(Boolean)
        .map((part) => part[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "";

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex shrink-0 items-center gap-2 font-bold tracking-tight" aria-label="YoursMedia.cloud home">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <GraduationCap className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="text-lg">
            YoursMedia<span className="text-indigo-600 dark:text-indigo-400">.cloud</span>
          </span>
        </Link>

        <nav className="ml-4 hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          <NavLink to="/" end className={linkClass}>
            Home
          </NavLink>
          <NavLink to="/documents" className={linkClass}>
            Browse
          </NavLink>
          {user && (
            <NavLink to="/bookmarks" className={linkClass}>
              Bookmarks
            </NavLink>
          )}
          {user && (
            <NavLink to="/history" className={linkClass}>
              My downloads
            </NavLink>
          )}
          {user?.role === "admin" && (
            <NavLink to="/admin" className={linkClass}>
              Admin
            </NavLink>
          )}
        </nav>

        <div ref={panelRef} className="ml-auto flex items-center gap-1">
          <form onSubmit={onSubmitSearch} className="relative mr-2 hidden w-48 xl:block" role="search">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search resources"
              aria-label="Search resources"
              className="input pl-9"
            />
          </form>

          <button
            type="button"
            onClick={toggleTheme}
            className="btn-icon"
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            title={isDark ? "Light mode" : "Dark mode"}
          >
            {isDark ? <Sun className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
          </button>

          {user && (
            <div className="relative">
              <button
                type="button"
                onClick={toggleNotifications}
                className="btn-icon relative"
                aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
                aria-expanded={panel === "notifications"}
                title="Notifications"
              >
                <Bell className="h-5 w-5" aria-hidden="true" />
                {unread > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </button>

              {panel === "notifications" && (
                <div className="card absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden shadow-xl sm:w-96">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <p className="text-sm font-semibold">Notifications</p>
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline disabled:opacity-50 dark:text-indigo-400"
                      disabled={unread === 0}
                    >
                      <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" /> Mark all read
                    </button>
                  </div>
                  <div className="max-h-96 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">No notifications yet.</p>
                    ) : (
                      notifications.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => openNotification(item)}
                          className={`block w-full border-b border-slate-100 px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60 ${
                            item.is_read ? "" : "bg-indigo-50/60 dark:bg-indigo-500/10"
                          }`}
                        >
                          <span className="flex items-start gap-2">
                            {!item.is_read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-600 dark:bg-indigo-400" />}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-slate-900 dark:text-white">{item.title}</span>
                              <span className="mt-0.5 line-clamp-2 block text-xs text-slate-600 dark:text-slate-400">{item.message}</span>
                              <span className="mt-1 block text-[11px] text-slate-400">{timeAgo(item.created_at)}</span>
                            </span>
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {user ? (
            <div className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setPanel(panel === "user" ? null : "user")}
                className="flex items-center gap-2 rounded-lg px-1.5 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                aria-expanded={panel === "user"}
                aria-haspopup="menu"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                  {initials || <UserIcon className="h-4 w-4" />}
                </span>
                <span className="hidden max-w-[9rem] truncate md:inline">{user.name}</span>
                <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
              </button>
              {panel === "user" && (
                <div className="card absolute right-0 top-full z-50 mt-2 w-60 p-1.5 shadow-xl" role="menu">
                  <div className="border-b border-slate-200 px-3 py-2 dark:border-slate-800">
                    <p className="truncate text-sm font-semibold">{user.name}</p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
                  </div>
                  <Link to="/profile" className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800" role="menuitem">
                    <UserIcon className="h-4 w-4" aria-hidden="true" /> My profile
                  </Link>
                  <Link to="/bookmarks" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800" role="menuitem">
                    <Bookmark className="h-4 w-4" aria-hidden="true" /> Bookmarks
                  </Link>
                  <Link to="/history" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800" role="menuitem">
                    <History className="h-4 w-4" aria-hidden="true" /> Downloads history
                  </Link>
                  {user.role === "admin" && (
                    <Link to="/admin" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800" role="menuitem">
                      <LayoutDashboard className="h-4 w-4" aria-hidden="true" /> Admin dashboard
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-slate-200 px-3 py-2 text-sm text-rose-600 hover:bg-rose-50 dark:border-slate-800 dark:text-rose-400 dark:hover:bg-rose-500/10"
                    role="menuitem"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link to="/login" className="btn-ghost btn-sm">
                Sign in
              </Link>
              <Link to="/register" className="btn-primary btn-sm">
                Create account
              </Link>
            </div>
          )}

          <button
            type="button"
            className="btn-icon lg:hidden"
            onClick={() => setMobileOpen((value) => !value)}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 pb-5 pt-4 dark:border-slate-800 dark:bg-slate-950 lg:hidden">
          <form onSubmit={onSubmitSearch} className="relative mb-3" role="search">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search resources"
              aria-label="Search resources"
              className="input pl-9"
            />
          </form>
          <nav className="space-y-1" aria-label="Mobile navigation">
            <NavLink to="/" end className={mobileLinkClass}>
              Home
            </NavLink>
            <NavLink to="/documents" className={mobileLinkClass}>
              Browse resources
            </NavLink>
            {user && (
              <NavLink to="/bookmarks" className={mobileLinkClass}>
                Bookmarks
              </NavLink>
            )}
            {user && (
              <NavLink to="/history" className={mobileLinkClass}>
                My downloads
              </NavLink>
            )}
            {user && (
              <NavLink to="/profile" className={mobileLinkClass}>
                My profile
              </NavLink>
            )}
            {user?.role === "admin" && (
              <NavLink to="/admin" className={mobileLinkClass}>
                Admin dashboard
              </NavLink>
            )}
          </nav>
          <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            {user ? (
              <div className="space-y-2">
                <p className="px-3 text-xs text-slate-500 dark:text-slate-400">
                  Signed in as <span className="font-medium">{user.email}</span>
                </p>
                <button type="button" onClick={handleLogout} className="btn-secondary w-full">
                  <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link to="/login" className="btn-secondary">
                  Sign in
                </Link>
                <Link to="/register" className="btn-primary">
                  Create account
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
