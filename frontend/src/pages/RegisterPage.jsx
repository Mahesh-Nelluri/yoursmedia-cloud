import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { GraduationCap, UserPlus } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Spinner } from "../components/ui";

const EMPTY_FORM = { name: "", email: "", institution: "", password: "", confirm: "" };

export default function RegisterPage() {
  const { user, register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = typeof location.state?.from === "string" && location.state.from.startsWith("/") ? location.state.from : "";

  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (user && !submitting) {
    return <Navigate to={from || "/"} replace />;
  }

  const onChange = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  const onSubmit = async (event) => {
    event.preventDefault();
    const errors = {};
    if (form.name.trim().length < 2) errors.name = "Enter your full name (at least 2 characters)";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(form.email.trim())) errors.email = "Enter a valid email address";
    if (form.password.length < 8) errors.password = "Use at least 8 characters";
    else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) errors.password = "Include at least one letter and one number";
    if (form.confirm !== form.password) errors.confirm = "Passwords do not match";
    setFieldErrors(errors);
    setError("");
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const created = await register({
        name: form.name.trim(),
        email: form.email.trim(),
        institution: form.institution.trim(),
        password: form.password,
      });
      toast.success("Account created. Welcome to YoursMedia.cloud!");
      navigate(from || (created.role === "admin" ? "/admin" : "/"), { replace: true });
    } catch (err) {
      if (err.details && typeof err.details === "object") {
        const mapped = { ...err.details };
        if (mapped.new_password) mapped.password = mapped.new_password;
        setFieldErrors(mapped);
      }
      setError(err.message || "Could not create your account.");
      setSubmitting(false);
    }
  };

  const fields = [
    { name: "name", label: "Full name", type: "text", autoComplete: "name", placeholder: "e.g. Amina Okafor", required: true },
    { name: "email", label: "Email address", type: "email", autoComplete: "email", placeholder: "you@university.edu", required: true },
    { name: "institution", label: "School or institution (optional)", type: "text", autoComplete: "organization", placeholder: "e.g. Demo University" },
    { name: "password", label: "Password", type: "password", autoComplete: "new-password", placeholder: "At least 8 characters with a number", required: true, hint: "Use at least 8 characters with one letter and one number." },
    { name: "confirm", label: "Confirm password", type: "password", autoComplete: "new-password", placeholder: "Repeat your password", required: true },
  ];

  return (
    <div className="mx-auto flex max-w-md flex-col px-4 py-12 sm:px-6 sm:py-16">
      <div className="mb-6 text-center">
        <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white">
          <GraduationCap className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="page-title">Create your student account</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Free forever. Bookmark resources, build collections and download files.</p>
      </div>

      <form onSubmit={onSubmit} className="card space-y-4 p-6" noValidate>
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200" role="alert">
            {error}
          </div>
        )}
        {fields.map((field) => (
          <div key={field.name}>
            <label htmlFor={`register-${field.name}`} className="label">
              {field.label}
            </label>
            <input
              id={`register-${field.name}`}
              name={field.name}
              type={field.type}
              autoComplete={field.autoComplete}
              value={form[field.name]}
              onChange={onChange}
              className="input"
              placeholder={field.placeholder}
              aria-invalid={Boolean(fieldErrors[field.name])}
              aria-describedby={fieldErrors[field.name] ? `register-${field.name}-error` : undefined}
            />
            {field.hint && !fieldErrors[field.name] && <p className="help">{field.hint}</p>}
            {fieldErrors[field.name] && (
              <p id={`register-${field.name}-error`} className="error-text">
                {fieldErrors[field.name]}
              </p>
            )}
          </div>
        ))}
        <button type="submit" className="btn-primary w-full" disabled={submitting}>
          {submitting ? <Spinner className="h-4 w-4" /> : <UserPlus className="h-4 w-4" aria-hidden="true" />}
          {submitting ? "Creating account..." : "Create account"}
        </button>
        <p className="text-center text-sm text-slate-500 dark:text-slate-400">
          Already have an account?{" "}
          <Link to="/login" state={from ? { from } : undefined} className="link">
            Sign in
          </Link>
        </p>
      </form>
    </div>
  );
}
