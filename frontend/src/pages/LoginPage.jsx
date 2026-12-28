import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { GraduationCap, LogIn } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Spinner } from "../components/ui";

export default function LoginPage() {
  const { user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = typeof location.state?.from === "string" && location.state.from.startsWith("/") ? location.state.from : "";

  const [form, setForm] = useState({ email: "", password: "" });
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (user && !submitting) {
    return <Navigate to={from || (user.role === "admin" ? "/admin" : "/")} replace />;
  }

  const onChange = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  const onSubmit = async (event) => {
    event.preventDefault();
    const errors = {};
    if (!form.email.trim()) errors.email = "Enter your email address";
    if (!form.password) errors.password = "Enter your password";
    setFieldErrors(errors);
    setError("");
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const signedIn = await login(form.email.trim(), form.password);
      toast.success(`Welcome back, ${signedIn.name.split(" ")[0]}!`);
      navigate(from || (signedIn.role === "admin" ? "/admin" : "/"), { replace: true });
    } catch (err) {
      if (err.details && typeof err.details === "object") setFieldErrors(err.details);
      setError(err.message || "Could not sign in.");
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col px-4 py-12 sm:px-6 sm:py-16">
      <div className="mb-6 text-center">
        <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white">
          <GraduationCap className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="page-title">Welcome back</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Sign in to download resources, save bookmarks and track your history.</p>
      </div>

      <form onSubmit={onSubmit} className="card space-y-4 p-6" noValidate>
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200" role="alert">
            {error}
          </div>
        )}
        <div>
          <label htmlFor="login-email" className="label">
            Email address
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={onChange}
            className="input"
            placeholder="you@university.edu"
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
          />
          {fieldErrors.email && (
            <p id="login-email-error" className="error-text">
              {fieldErrors.email}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="login-password" className="label">
            Password
          </label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={form.password}
            onChange={onChange}
            className="input"
            placeholder="Your password"
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
          />
          {fieldErrors.password && (
            <p id="login-password-error" className="error-text">
              {fieldErrors.password}
            </p>
          )}
        </div>
        <button type="submit" className="btn-primary w-full" disabled={submitting}>
          {submitting ? <Spinner className="h-4 w-4" /> : <LogIn className="h-4 w-4" aria-hidden="true" />}
          {submitting ? "Signing in..." : "Sign in"}
        </button>
        <p className="text-center text-sm text-slate-500 dark:text-slate-400">
          New to YoursMedia.cloud?{" "}
          <Link to="/register" state={from ? { from } : undefined} className="link">
            Create a student account
          </Link>
        </p>
      </form>
    </div>
  );
}
