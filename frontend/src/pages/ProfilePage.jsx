import { useState } from "react";
import { KeyRound, Save, UserCog } from "lucide-react";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Badge, Spinner } from "../components/ui";

export default function ProfilePage() {
  const { user, setUser } = useAuth();
  const toast = useToast();

  const [profile, setProfile] = useState({
    name: user?.name || "",
    email: user?.email || "",
    institution: user?.institution || "",
  });
  const [profileErrors, setProfileErrors] = useState({});
  const [profileBusy, setProfileBusy] = useState(false);

  const [passwords, setPasswords] = useState({ current_password: "", new_password: "", confirm: "" });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordBusy, setPasswordBusy] = useState(false);

  const saveProfile = async (event) => {
    event.preventDefault();
    const errors = {};
    if (profile.name.trim().length < 2) errors.name = "Name must be at least 2 characters";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(profile.email.trim())) errors.email = "Enter a valid email address";
    setProfileErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setProfileBusy(true);
    try {
      const data = await api("/api/auth/me", {
        method: "PATCH",
        body: { name: profile.name.trim(), email: profile.email.trim(), institution: profile.institution.trim() },
      });
      setUser(data.user);
      toast.success("Profile updated.");
    } catch (err) {
      if (err.details && typeof err.details === "object") setProfileErrors(err.details);
      toast.error(err.message);
    } finally {
      setProfileBusy(false);
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    const errors = {};
    if (!passwords.current_password) errors.current_password = "Enter your current password";
    if (passwords.new_password.length < 8) errors.new_password = "Use at least 8 characters";
    else if (!/[A-Za-z]/.test(passwords.new_password) || !/\d/.test(passwords.new_password)) errors.new_password = "Include at least one letter and one number";
    if (passwords.confirm !== passwords.new_password) errors.confirm = "Passwords do not match";
    setPasswordErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setPasswordBusy(true);
    try {
      await api("/api/auth/change-password", {
        method: "POST",
        body: { current_password: passwords.current_password, new_password: passwords.new_password },
      });
      setPasswords({ current_password: "", new_password: "", confirm: "" });
      toast.success("Password updated.");
    } catch (err) {
      if (err.details && typeof err.details === "object") setPasswordErrors(err.details);
      toast.error(err.message);
    } finally {
      setPasswordBusy(false);
    }
  };

  if (!user) return null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">My profile</h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">Manage your personal details and password.</p>
        </div>
        <Badge color={user.role === "admin" ? "violet" : "indigo"}>{user.role === "admin" ? "Administrator" : "Student"}</Badge>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-6">
          <form onSubmit={saveProfile} className="card space-y-4 p-5 sm:p-6" noValidate>
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <UserCog className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" /> Personal details
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-name" className="label">
                  Full name
                </label>
                <input
                  id="profile-name"
                  value={profile.name}
                  onChange={(event) => setProfile((current) => ({ ...current, name: event.target.value }))}
                  className="input"
                  autoComplete="name"
                  aria-invalid={Boolean(profileErrors.name)}
                />
                {profileErrors.name && <p className="error-text">{profileErrors.name}</p>}
              </div>
              <div>
                <label htmlFor="profile-email" className="label">
                  Email address
                </label>
                <input
                  id="profile-email"
                  type="email"
                  value={profile.email}
                  onChange={(event) => setProfile((current) => ({ ...current, email: event.target.value }))}
                  className="input"
                  autoComplete="email"
                  aria-invalid={Boolean(profileErrors.email)}
                />
                {profileErrors.email && <p className="error-text">{profileErrors.email}</p>}
              </div>
            </div>
            <div>
              <label htmlFor="profile-institution" className="label">
                School or institution
              </label>
              <input
                id="profile-institution"
                value={profile.institution}
                onChange={(event) => setProfile((current) => ({ ...current, institution: event.target.value }))}
                className="input"
                autoComplete="organization"
                placeholder="e.g. Demo University"
              />
            </div>
            <div className="flex justify-end">
              <button type="submit" className="btn-primary" disabled={profileBusy}>
                {profileBusy ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                Save changes
              </button>
            </div>
          </form>

          <form onSubmit={changePassword} className="card space-y-4 p-5 sm:p-6" noValidate>
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <KeyRound className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" /> Change password
            </h2>
            <div>
              <label htmlFor="current-password" className="label">
                Current password
              </label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                value={passwords.current_password}
                onChange={(event) => setPasswords((current) => ({ ...current, current_password: event.target.value }))}
                className="input"
                aria-invalid={Boolean(passwordErrors.current_password)}
              />
              {passwordErrors.current_password && <p className="error-text">{passwordErrors.current_password}</p>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="new-password" className="label">
                  New password
                </label>
                <input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={passwords.new_password}
                  onChange={(event) => setPasswords((current) => ({ ...current, new_password: event.target.value }))}
                  className="input"
                  aria-invalid={Boolean(passwordErrors.new_password)}
                />
                {passwordErrors.new_password && <p className="error-text">{passwordErrors.new_password}</p>}
              </div>
              <div>
                <label htmlFor="confirm-password" className="label">
                  Confirm new password
                </label>
                <input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={passwords.confirm}
                  onChange={(event) => setPasswords((current) => ({ ...current, confirm: event.target.value }))}
                  className="input"
                  aria-invalid={Boolean(passwordErrors.confirm)}
                />
                {passwordErrors.confirm && <p className="error-text">{passwordErrors.confirm}</p>}
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="btn-primary" disabled={passwordBusy}>
                {passwordBusy ? <Spinner className="h-4 w-4" /> : <KeyRound className="h-4 w-4" aria-hidden="true" />}
                Update password
              </button>
            </div>
          </form>
        </div>

        <aside className="card h-fit p-5">
          <h2 className="mb-3 text-sm font-semibold">Account summary</h2>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Member since</dt>
              <dd className="font-medium">{formatDate(user.created_at)}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Last sign in</dt>
              <dd className="font-medium">{formatDate(user.last_login_at)}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Account status</dt>
              <dd className="font-medium">{user.is_active ? "Active" : "Disabled"}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
