import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2, FileText, Info, UploadCloud, X, XCircle } from "lucide-react";
import { api } from "../../lib/api";
import { DOCUMENT_FORMATS, flattenCategories, formatBytes } from "../../lib/format";
import { useToast } from "../../context/ToastContext";
import { Badge, EmptyState, Spinner } from "../../components/ui";

const MAX_FILES = 25;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = DOCUMENT_FORMATS.map((item) => item.value);

export default function AdminBulkUploadPage() {
  const toast = useToast();
  const [categories, setCategories] = useState([]);
  const [files, setFiles] = useState([]);
  const [rejected, setRejected] = useState([]);
  const [categoryId, setCategoryId] = useState("");
  const [status, setStatus] = useState("pending");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  useEffect(() => {
    api("/api/categories")
      .then((data) => setCategories(flattenCategories(data.categories)))
      .catch(() => {});
  }, []);

  const addFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    const problems = [];
    const accepted = [];
    incoming.forEach((candidate) => {
      const ext = candidate.name.split(".").pop().toLowerCase();
      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        problems.push(`${candidate.name}: only PDF, DOC and DOCX files are allowed`);
      } else if (candidate.size === 0) {
        problems.push(`${candidate.name}: the file is empty`);
      } else if (candidate.size > MAX_FILE_BYTES) {
        problems.push(`${candidate.name}: larger than 25 MB`);
      } else {
        accepted.push(candidate);
      }
    });
    setRejected(problems);
    setFiles((current) => {
      const merged = [...current];
      accepted.forEach((candidate) => {
        const duplicate = merged.some((item) => item.name === candidate.name && item.size === candidate.size);
        if (!duplicate) merged.push(candidate);
      });
      if (merged.length > MAX_FILES) {
        setRejected((list) => [...list, `Only the first ${MAX_FILES} files are accepted per batch`]);
        return merged.slice(0, MAX_FILES);
      }
      return merged;
    });
    setResult(null);
    setError("");
  };

  const removeFile = (index) => setFiles((current) => current.filter((_, position) => position !== index));

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (files.length === 0) {
      setError("Choose at least one file to upload.");
      return;
    }
    setSubmitting(true);
    try {
      const payload = new FormData();
      files.forEach((file) => payload.append("files", file));
      payload.append("status", status);
      if (categoryId) payload.append("category_id", categoryId);
      const data = await api("/api/documents/bulk", { method: "POST", body: payload });
      setResult(data);
      setFiles([]);
      toast.success(`Uploaded ${data.summary.uploaded} of ${data.results.length} files.`);
    } catch (err) {
      setError(err.message || "Bulk upload failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const statusBadge = (value) => {
    if (value === "uploaded") return <Badge color="emerald">Uploaded</Badge>;
    if (value === "duplicate") return <Badge color="amber">Duplicate skipped</Badge>;
    return <Badge color="rose">Failed</Badge>;
  };

  return (
    <div className="space-y-5">
      <div>
        <Link to="/admin/documents" className="link mb-2 inline-flex items-center gap-1.5 text-sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to documents
        </Link>
        <h1 className="page-title">Bulk upload</h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Add up to {MAX_FILES} PDF, DOC or DOCX files in one batch. Each file is checked for type, size and duplicates.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <form onSubmit={submit} className="card space-y-5 p-5 sm:p-6">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200" role="alert">
              {error}
            </div>
          )}

          <div>
            <span className="label">Files</span>
            <label
              htmlFor="bulk-files"
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 px-6 py-10 text-center transition-colors hover:border-indigo-400 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/50"
            >
              <UploadCloud className="mb-2 h-8 w-8 text-indigo-500" aria-hidden="true" />
              <span className="text-sm font-semibold">Click to choose files</span>
              <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">Select several files · PDF, DOC, DOCX · up to 25 MB each</span>
              <input
                id="bulk-files"
                type="file"
                multiple
                accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="sr-only"
                onChange={(event) => {
                  addFiles(event.target.files);
                  event.target.value = "";
                }}
              />
            </label>
          </div>

          {rejected.length > 0 && (
            <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              {rejected.map((message) => (
                <li key={message} className="flex items-start gap-1.5">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {message}
                </li>
              ))}
            </ul>
          )}

          {files.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-medium">
                {files.length} {files.length === 1 ? "file" : "files"} ready ({formatBytes(files.reduce((sum, item) => sum + item.size, 0))})
              </p>
              <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {files.map((file, index) => (
                  <li key={`${file.name}-${file.size}-${index}`} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-700">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <FileText className="h-4 w-4 shrink-0 text-indigo-500" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{file.name}</span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">{formatBytes(file.size)}</span>
                      </span>
                    </span>
                    <button type="button" className="btn-icon shrink-0" onClick={() => removeFile(index)} aria-label={`Remove ${file.name}`}>
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="bulk-category" className="label">
                Category for all files
              </label>
              <select id="bulk-category" value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className="input">
                <option value="">Uncategorized</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.depth > 0 ? `— ${category.name}` : category.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="bulk-status" className="label">
                Initial status
              </label>
              <select id="bulk-status" value={status} onChange={(event) => setStatus(event.target.value)} className="input">
                <option value="pending">Pending approval (review before publishing)</option>
                <option value="published">Published (visible to students now)</option>
                <option value="draft">Draft (hidden)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
            <button type="submit" className="btn-primary" disabled={submitting || files.length === 0}>
              {submitting ? <Spinner className="h-4 w-4" /> : <UploadCloud className="h-4 w-4" aria-hidden="true" />}
              {submitting ? "Uploading..." : `Upload ${files.length || ""} ${files.length === 1 ? "file" : "files"}`}
            </button>
          </div>
        </form>

        <aside className="space-y-5">
          <div className="card p-5">
            <h2 className="text-sm font-semibold">How bulk upload works</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-4 text-sm text-slate-600 dark:text-slate-300">
              <li>Document titles come from the file names. You can edit each title later.</li>
              <li>Files with the same content as an existing document are skipped.</li>
              <li>Uploaded files use the category you choose here.</li>
              <li>Use “Pending approval” to review titles and descriptions before students see them.</li>
            </ol>
          </div>

          {result && (
            <div className="card p-5">
              <h2 className="text-sm font-semibold">Last batch summary</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge color="emerald">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> {result.summary.uploaded} uploaded
                </Badge>
                <Badge color="amber">{result.summary.duplicate} duplicate</Badge>
                <Badge color="rose">
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> {result.summary.failed} failed
                </Badge>
              </div>
            </div>
          )}
        </aside>
      </div>

      {result && (
        <section aria-labelledby="bulk-results-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="bulk-results-heading" className="section-title">
              Upload results
            </h2>
            <Link to="/admin/documents" className="btn-secondary btn-sm">
              Go to documents
            </Link>
          </div>
          {result.results.length === 0 ? (
            <EmptyState icon={FileText} title="No files processed" message="The batch did not contain any usable files." />
          ) : (
            <div className="table-wrap">
              <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800">
                <thead>
                  <tr>
                    <th scope="col" className="th">
                      File
                    </th>
                    <th scope="col" className="th">
                      Result
                    </th>
                    <th scope="col" className="th">
                      Message
                    </th>
                    <th scope="col" className="th text-right">
                      Next step
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {result.results.map((item, index) => (
                    <tr key={`${item.filename}-${index}`}>
                      <td className="td font-medium">{item.filename}</td>
                      <td className="td">{statusBadge(item.status)}</td>
                      <td className="td text-slate-600 dark:text-slate-300">{item.message}</td>
                      <td className="td text-right">
                        {item.document_id ? (
                          <Link to={`/admin/documents/${item.document_id}/edit`} className="link text-sm">
                            Edit details
                          </Link>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
