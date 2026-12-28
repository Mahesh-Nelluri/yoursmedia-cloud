import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, CheckCircle2, FileText, Info, Save, Upload, UploadCloud, X, XCircle } from "lucide-react";
import { api } from "../../lib/api";
import { DOCUMENT_FORMATS, flattenCategories, formatBytes, useDebounced } from "../../lib/format";
import { useToast } from "../../context/ToastContext";
import { ErrorBanner, PageLoader, Spinner } from "../../components/ui";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = DOCUMENT_FORMATS.map((item) => item.value);
const EMPTY_FORM = { title: "", description: "", category_id: "", status: "published", is_featured: false };

function validateFile(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext)) return "Only PDF, DOC and DOCX files are allowed.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > MAX_FILE_BYTES) return "The file is larger than the 25 MB limit.";
  return "";
}

export default function AdminDocumentFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();

  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [existing, setExisting] = useState(null);
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState("");
  const [loadKey, setLoadKey] = useState(0);

  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [duplicate, setDuplicate] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Version upload (edit mode)
  const [versionFile, setVersionFile] = useState(null);
  const [versionChangelog, setVersionChangelog] = useState("");
  const [versionError, setVersionError] = useState("");
  const [versionBusy, setVersionBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(isEdit);
    setLoadError("");
    const requests = [api("/api/categories")];
    if (isEdit) requests.push(api(`/api/admin/documents/${id}`));

    Promise.all(requests)
      .then(([categoryData, documentData]) => {
        if (!active) return;
        setCategories(flattenCategories(categoryData.categories));
        if (documentData?.document) {
          const doc = documentData.document;
          setExisting(doc);
          setForm({
            title: doc.title,
            description: doc.description || "",
            category_id: doc.category_id ? String(doc.category_id) : "",
            status: doc.status,
            is_featured: Boolean(doc.is_featured),
          });
        }
      })
      .catch((err) => {
        if (active) setLoadError(err.message || "Could not load this document.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, isEdit, loadKey]);

  // Duplicate title hint for new uploads (informational only; the server checks file content).
  const debouncedTitle = useDebounced(form.title, 500);
  const [duplicateTitleMatches, setDuplicateTitleMatches] = useState([]);
  useEffect(() => {
    if (isEdit || debouncedTitle.trim().length < 4) {
      setDuplicateTitleMatches([]);
      return undefined;
    }
    let active = true;
    const controller = new AbortController();
    api(`/api/documents?q=${encodeURIComponent(debouncedTitle.trim())}&per_page=3`, { signal: controller.signal })
      .then((result) => {
        if (!active) return;
        const term = debouncedTitle.trim().toLowerCase();
        setDuplicateTitleMatches(
          (result.items || []).filter((item) => item.title.toLowerCase().includes(term) || term.includes(item.title.toLowerCase()))
        );
      })
      .catch(() => {});
    return () => {
      active = false;
      controller.abort();
    };
  }, [debouncedTitle, isEdit]);

  const pickFile = useCallback(
    (candidate) => {
      setDuplicate(null);
      setFileError("");
      const error = validateFile(candidate);
      if (error) {
        setFileError(error);
        return;
      }
      setFile(candidate);
      setForm((current) => {
        if (current.title.trim()) return current;
        const title = candidate.name
          .replace(/\.[^.]+$/, "")
          .replace(/[_-]+/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 200);
        return { ...current, title };
      });
    },
    []
  );

  const checks = useMemo(() => {
    const title = form.title.trim();
    const description = form.description.trim();
    return [
      { ok: title.length >= 3, label: "Title has at least 3 characters", required: true },
      { ok: title.length >= 10, label: "Title is clear and descriptive (10+ characters)", required: false },
      { ok: description.length >= 20, label: "Description has at least 20 characters", required: true },
      { ok: description.length >= 40, label: "Description summarises the content (40+ characters)", required: false },
      { ok: Boolean(form.category_id), label: "A category is selected", required: false },
      { ok: isEdit ? true : Boolean(file), label: "File selected (PDF, DOC or DOCX, 25 MB max)", required: true },
    ];
  }, [form.title, form.description, form.category_id, file, isEdit]);

  const setField = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const onSubmit = async (event) => {
    event.preventDefault();
    setFormError("");
    setFieldErrors({});

    const errors = {};
    if (form.title.trim().length < 3) errors.title = "Title must be at least 3 characters.";
    if (form.title.trim().length > 200) errors.title = "Title must be 200 characters or fewer.";
    if (!isEdit && !file) errors.file = "Choose a PDF, DOC or DOCX file to upload.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      if (isEdit) {
        const result = await api(`/api/documents/${id}`, {
          method: "PUT",
          body: {
            title: form.title.trim(),
            description: form.description.trim(),
            category_id: form.category_id ? Number(form.category_id) : null,
            status: form.status,
            is_featured: form.is_featured,
          },
        });
        toast.success(result.message || "Document updated.");
      } else {
        const payload = new FormData();
        payload.append("title", form.title.trim());
        payload.append("description", form.description.trim());
        if (form.category_id) payload.append("category_id", form.category_id);
        payload.append("status", form.status);
        payload.append("is_featured", form.is_featured ? "true" : "false");
        if (duplicate) payload.append("allow_duplicate", "1");
        payload.append("file", file);
        const result = await api("/api/documents", { method: "POST", body: payload });
        toast.success(result.message || "Document uploaded.");
        if (result.warnings?.length) toast.info(result.warnings[0]);
      }
      navigate("/admin/documents");
    } catch (err) {
      if (err.code === "duplicate_document" && err.details?.duplicate_of) {
        setDuplicate(err.details.duplicate_of);
        setFormError(err.message);
      } else {
        if (err.details && typeof err.details === "object") setFieldErrors(err.details);
        setFormError(err.message || "Could not save the document.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const uploadVersion = async (event) => {
    event.preventDefault();
    setVersionError("");
    if (!versionFile) {
      setVersionError("Choose the new file for this version.");
      return;
    }
    const problem = validateFile(versionFile);
    if (problem) {
      setVersionError(problem);
      return;
    }
    setVersionBusy(true);
    try {
      const payload = new FormData();
      payload.append("file", versionFile);
      payload.append("changelog", versionChangelog.trim());
      const result = await api(`/api/documents/${id}/versions`, { method: "POST", body: payload });
      toast.success(result.message || "New version uploaded.");
      setVersionFile(null);
      setVersionChangelog("");
      setLoadKey((key) => key + 1);
    } catch (err) {
      setVersionError(err.message);
    } finally {
      setVersionBusy(false);
    }
  };

  if (loading) return <PageLoader label={isEdit ? "Loading document..." : "Loading form..."} />;

  if (loadError) {
    return (
      <div className="space-y-4">
        <Link to="/admin/documents" className="link inline-flex items-center gap-1.5 text-sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to documents
        </Link>
        <ErrorBanner message={loadError} onRetry={() => setLoadKey((key) => key + 1)} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <Link to="/admin/documents" className="link mb-2 inline-flex items-center gap-1.5 text-sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to documents
        </Link>
        <h1 className="page-title">{isEdit ? "Edit document" : "Upload document"}</h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          {isEdit
            ? "Update the title, description, category, status and featured setting."
            : "Add a PDF, DOC or DOCX file. Choose whether it is published now, sent for approval or saved as a draft."}
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <form onSubmit={onSubmit} className="card space-y-5 p-5 sm:p-6" noValidate>
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200" role="alert">
              <p>{formError}</p>
              {duplicate && (
                <p className="mt-2">
                  <Link to={`/documents/${duplicate.id}`} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
                    View existing document: {duplicate.title}
                  </Link>
                  . To add this file as a separate copy, press “Upload anyway”.
                </p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="doc-title" className="label">
              Title
            </label>
            <input
              id="doc-title"
              value={form.title}
              onChange={(event) => setField("title", event.target.value)}
              maxLength={200}
              placeholder="e.g. Linear Algebra: Matrices and Determinants"
              className="input"
              aria-invalid={Boolean(fieldErrors.title)}
              aria-describedby={fieldErrors.title ? "doc-title-error" : undefined}
            />
            {fieldErrors.title && (
              <p id="doc-title-error" className="error-text">
                {fieldErrors.title}
              </p>
            )}
            {!isEdit && duplicateTitleMatches.length > 0 && !duplicate && (
              <div className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Similar existing resources:{" "}
                  {duplicateTitleMatches.map((item, index) => (
                    <span key={item.id}>
                      {index > 0 ? ", " : ""}
                      <Link to={`/documents/${item.id}`} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
                        {item.title}
                      </Link>
                    </span>
                  ))}
                  . Check for duplicates before you upload.
                </span>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="doc-description" className="label">
              Description
            </label>
            <textarea
              id="doc-description"
              value={form.description}
              onChange={(event) => setField("description", event.target.value)}
              rows={5}
              maxLength={5000}
              placeholder="What does this resource cover? Who is it for?"
              className="input"
              aria-invalid={Boolean(fieldErrors.description)}
            />
            <p className="help">{form.description.trim().length} characters (recommended: 40 or more)</p>
            {fieldErrors.description && <p className="error-text">{fieldErrors.description}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="doc-category" className="label">
                Category
              </label>
              <select
                id="doc-category"
                value={form.category_id}
                onChange={(event) => setField("category_id", event.target.value)}
                className="input"
              >
                <option value="">Uncategorized</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.depth > 0 ? `— ${category.name}` : category.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="doc-status" className="label">
                Status
              </label>
              <select id="doc-status" value={form.status} onChange={(event) => setField("status", event.target.value)} className="input">
                <option value="published">Published (visible to students)</option>
                <option value="pending">Pending approval (review queue)</option>
                <option value="draft">Draft (hidden)</option>
              </select>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
            <input
              type="checkbox"
              checked={form.is_featured}
              onChange={(event) => setField("is_featured", event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>
              <span className="block font-medium">Feature this resource on the homepage</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">Featured resources are shown in the “Featured resources” section.</span>
            </span>
          </label>

          {!isEdit && (
            <div>
              <span className="label">Document file</span>
              {file ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                  <span className="flex min-w-0 items-center gap-3">
                    <FileText className="h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{file.name}</span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">{formatBytes(file.size)}</span>
                    </span>
                  </span>
                  <button type="button" className="btn-icon shrink-0" onClick={() => setFile(null)} aria-label="Remove selected file">
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <label
                  htmlFor="doc-file"
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    const dropped = event.dataTransfer.files?.[0];
                    if (dropped) pickFile(dropped);
                  }}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                    dragging
                      ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10"
                      : "border-slate-300 hover:border-indigo-400 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <UploadCloud className="mb-2 h-8 w-8 text-indigo-500" aria-hidden="true" />
                  <span className="text-sm font-semibold">Click to choose a file or drop it here</span>
                  <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">PDF, DOC or DOCX · up to 25 MB</span>
                  <input
                    id="doc-file"
                    type="file"
                    accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="sr-only"
                    onChange={(event) => {
                      const chosen = event.target.files?.[0];
                      if (chosen) pickFile(chosen);
                      event.target.value = "";
                    }}
                  />
                </label>
              )}
              {(fileError || fieldErrors.file) && <p className="error-text">{fileError || fieldErrors.file}</p>}
            </div>
          )}

          {isEdit && existing && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-800/50">
              <p className="font-medium">Current file</p>
              <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                {existing.original_filename} · {existing.file_type.toUpperCase()} · {formatBytes(existing.file_size)} · version {existing.version}
              </p>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <Link to="/admin/documents" className="btn-secondary">
              Cancel
            </Link>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? <Spinner className="h-4 w-4" /> : isEdit ? <Save className="h-4 w-4" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
              {isEdit ? "Save changes" : duplicate ? "Upload anyway" : "Upload document"}
            </button>
          </div>
        </form>

        <aside className="space-y-5">
          <div className="card p-5">
            <h2 className="text-sm font-semibold">Quality checklist</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Red items are required. Amber items are suggestions that help students.</p>
            <ul className="mt-4 space-y-2.5">
              {checks.map((check) => (
                <li key={check.label} className="flex items-start gap-2 text-sm">
                  {check.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                  ) : check.required ? (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                  )}
                  <span className={check.ok ? "text-slate-600 dark:text-slate-300" : "text-slate-700 dark:text-slate-200"}>{check.label}</span>
                </li>
              ))}
            </ul>
          </div>

          {isEdit && (
            <form onSubmit={uploadVersion} className="card space-y-3 p-5">
              <h2 className="text-sm font-semibold">Upload a new version</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Replace the file with an updated copy. The version number increases and older versions stay listed.
              </p>
              {versionError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{versionError}</p>}
              <input
                type="file"
                accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(event) => {
                  const chosen = event.target.files?.[0] || null;
                  setVersionError("");
                  if (chosen) {
                    const problem = validateFile(chosen);
                    if (problem) {
                      setVersionError(problem);
                      setVersionFile(null);
                      return;
                    }
                  }
                  setVersionFile(chosen);
                }}
                className="input file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-indigo-700 dark:file:bg-indigo-500/15 dark:file:text-indigo-300"
                aria-label="New version file"
              />
              <div>
                <label htmlFor="version-changelog" className="label">
                  What changed? (optional)
                </label>
                <input
                  id="version-changelog"
                  value={versionChangelog}
                  onChange={(event) => setVersionChangelog(event.target.value)}
                  maxLength={500}
                  placeholder="e.g. Fixed answers in section 3"
                  className="input"
                />
              </div>
              <button type="submit" className="btn-secondary w-full" disabled={versionBusy || !versionFile}>
                {versionBusy ? <Spinner className="h-4 w-4" /> : <UploadCloud className="h-4 w-4" aria-hidden="true" />}
                Upload version {existing ? existing.version + 1 : ""}
              </button>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
