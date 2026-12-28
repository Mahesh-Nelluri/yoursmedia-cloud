import { useCallback, useEffect, useState } from "react";
import { Search, ShieldCheck, UserCheck, UserX, Users } from "lucide-react";
import { api, qs } from "../../lib/api";
import { formatDate, formatDateTime, useDebounced } from "../../lib/format";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { Badge, ConfirmDialog, EmptyState, ErrorBanner, PageLoader, Pagination, Spinner } from "../../components/ui";

export default function AdminUsersPage() {
  const toast = useToast();
  const { user: currentUser } = useAuth();
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounced(search, 350);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivating, setDeactivating] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, role]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await api(`/api/admin/users?${qs({ q: debouncedSearch, role, page, per_page: 15 })}`));
    } catch (err) {
      setError(err.message || "Could not load users.");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, role, page]);

  useEffect(() => {
    load();
  }, [load]);

  const patchUser = async (target, body, successMessage) => {
    setBusyId(target.id);
    try {
      const result = await api(`/api/admin/users/${target.id}`, { method: "PATCH", body });
      toast.success(successMessage || result.message || "User updated.");
      setData((current) =>
        current ? { ...current, items: current.items.map((item) => (item.id === target.id ? result.user : item)) } : current
      );
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const changeRole = (target, nextRole) => {
    if (nextRole === target.role) return;
    patchUser(target, { role: nextRole }, `${target.name} is now ${nextRole === "admin" ? "an administrator" : "a student"}.`);
  };

  const confirmDeactivate = async () => {
    if (!deactivateTarget) return;
    setDeactivating(true);
    await patchUser(deactivateTarget, { is_active: false }, `${deactivateTarget.name} has been deactivated.`);
    setDeactivating(false);
    setDeactivateTarget(null);
  };

  const items = data?.items || [];
  const pagination = data?.pagination;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Users</h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">View registered accounts. Change roles and disable accounts that should not sign in.</p>
      </div>

      <div className="card grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name or email"
            aria-label="Search users"
            className="input pl-9"
          />
        </div>
        <select value={role} onChange={(event) => setRole(event.target.value)} aria-label="Filter by role" className="input">
          <option value="">All roles</option>
          <option value="student">Students</option>
          <option value="admin">Administrators</option>
        </select>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading && !data ? (
        <PageLoader label="Loading users..." />
      ) : items.length === 0 && !error ? (
        <EmptyState icon={Users} title="No users found" message="No accounts match this search. Try a different name, email or role." />
      ) : (
        <>
          <div className="table-wrap">
            <table className={`min-w-full divide-y divide-slate-200 dark:divide-slate-800 ${loading ? "opacity-60" : ""}`}>
              <thead>
                <tr>
                  <th scope="col" className="th">
                    User
                  </th>
                  <th scope="col" className="th">
                    Role
                  </th>
                  <th scope="col" className="th">
                    Status
                  </th>
                  <th scope="col" className="th">
                    Joined
                  </th>
                  <th scope="col" className="th">
                    Last sign in
                  </th>
                  <th scope="col" className="th text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((account) => {
                  const isSelf = currentUser?.id === account.id;
                  return (
                    <tr key={account.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="td">
                        <p className="font-medium">
                          {account.name}
                          {isSelf && <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">(you)</span>}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{account.email}</p>
                        {account.institution && <p className="text-xs text-slate-500 dark:text-slate-400">{account.institution}</p>}
                      </td>
                      <td className="td">
                        <select
                          value={account.role}
                          onChange={(event) => changeRole(account, event.target.value)}
                          disabled={isSelf || busyId === account.id}
                          aria-label={`Role for ${account.name}`}
                          className="input w-36 py-1.5 text-xs"
                        >
                          <option value="student">Student</option>
                          <option value="admin">Administrator</option>
                        </select>
                      </td>
                      <td className="td">
                        {account.is_active ? <Badge color="emerald">Active</Badge> : <Badge color="rose">Disabled</Badge>}
                      </td>
                      <td className="td whitespace-nowrap text-slate-600 dark:text-slate-300">{formatDate(account.created_at)}</td>
                      <td className="td whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {account.last_login_at ? formatDateTime(account.last_login_at) : "Never"}
                      </td>
                      <td className="td text-right">
                        {account.is_active ? (
                          <button
                            type="button"
                            className="btn-secondary btn-sm text-rose-600 dark:text-rose-400"
                            onClick={() => setDeactivateTarget(account)}
                            disabled={isSelf || busyId === account.id}
                            title={isSelf ? "You cannot disable your own account" : "Disable this account"}
                          >
                            {busyId === account.id ? <Spinner className="h-3.5 w-3.5" /> : <UserX className="h-3.5 w-3.5" aria-hidden="true" />}
                            Disable
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn-secondary btn-sm text-emerald-700 dark:text-emerald-400"
                            onClick={() => patchUser(account, { is_active: true }, `${account.name} has been reactivated.`)}
                            disabled={busyId === account.id}
                          >
                            {busyId === account.id ? <Spinner className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                            Activate
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {pagination.total} {pagination.total === 1 ? "account" : "accounts"} found
            </p>
            <p className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> You cannot change your own role or disable the last administrator.
            </p>
          </div>
          <Pagination page={Number(pagination?.page) || 1} pages={pagination?.pages || 1} onChange={setPage} />
        </>
      )}

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title="Disable account"
        message={`Disable “${deactivateTarget?.name || ""}” (${deactivateTarget?.email || ""})? They will be signed out and cannot sign in again until you activate the account.`}
        confirmLabel="Disable account"
        danger
        loading={deactivating}
        onConfirm={confirmDeactivate}
        onCancel={() => setDeactivateTarget(null)}
      />
    </div>
  );
}
