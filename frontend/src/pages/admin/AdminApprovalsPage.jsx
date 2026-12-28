import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, ClipboardCheck, Eye, X } from "lucide-react";
import { api, qs } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { useToast } from "../../context/ToastContext";
import { Badge, ConfirmDialog, EmptyState, ErrorBanner, PageLoader, Pagination, Spinner } from "../../components/ui";

export default function AdminApprovalsPage() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejecting, setRejecting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await api(`/api/admin/documents?${qs({ status: "pending", page, per_page: 10, sort: "oldest" })}`));
    } catch (err) {
      setError(err.message || "Could not load the approval queue.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  const approve = async (doc) => {
    setBusyId(doc.id);
    try {
      const result = await api(`/api/documents/${doc.id}/approve`, { method: "POST" });
      toast.success(result.message || "Document approved and published.");
      if (data && data.items.length === 1 && page > 1) setPage(page - 1);
      else await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const reject = async () => {
    if (!rejectTarget) return;
    setRejecting(true);
    try {
      const result = await api(`/api/documents/${rejectTarget.id}/reject`, {
        method: "POST",
        body: { reason: "Rejected in the approval queue" },
      });
      toast.success(result.message || "Document rejected and moved to drafts.");
      setRejectTarget(null);
      if (data && data.items.length === 1 && page > 1) setPage(page - 1);
      else await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRejecting(false);
    }
  };

  const items = data?.items || [];
  const pagination = data?.pagination;

  return (
    <div className="space-y-5">
      <div>
        <Link to="/admin/documents" className="link mb-2 inline-flex items-center gap-1.5 text-sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to documents
        </Link>
        <h1 className="page-title">Approval queue</h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Review documents with “Pending approval” status. Approve to publish them to students, or reject to move them back to drafts.
        </p>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading && !data ? (
        <PageLoader label="Loading approval queue..." />
      ) : items.length === 0 && !error ? (
        <EmptyState
          icon={ClipboardCheck}
          title="Nothing to review"
          message="There are no documents waiting for approval. New uploads with the “Pending approval” status will appear here."
          action={
            <Link to="/admin/documents/new" className="btn-primary">
              Upload document
            </Link>
          }
        />
      ) : (
        <>
          <div className="table-wrap">
            <table className={`min-w-full divide-y divide-slate-200 dark:divide-slate-800 ${loading ? "opacity-60" : ""}`}>
              <thead>
                <tr>
                  <th scope="col" className="th">
                    Title
                  </th>
                  <th scope="col" className="th">
                    Category
                  </th>
                  <th scope="col" className="th">
                    Format
                  </th>
                  <th scope="col" className="th">
                    Uploaded by
                  </th>
                  <th scope="col" className="th">
                    Uploaded
                  </th>
                  <th scope="col" className="th text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((doc) => (
                  <tr key={doc.id} className="align-top hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="td max-w-sm">
                      <p className="font-medium">{doc.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                        {doc.description || "No description provided."}
                      </p>
                    </td>
                    <td className="td text-slate-600 dark:text-slate-300">{doc.category?.name || "—"}</td>
                    <td className="td">
                      <Badge color={doc.file_type === "pdf" ? "rose" : "sky"}>{doc.file_type.toUpperCase()}</Badge>
                    </td>
                    <td className="td text-slate-600 dark:text-slate-300">{doc.uploaded_by?.name || "Unknown"}</td>
                    <td className="td whitespace-nowrap text-slate-600 dark:text-slate-300">{formatDate(doc.created_at)}</td>
                    <td className="td">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Link to={`/documents/${doc.id}`} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm" title="Open document page">
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Preview
                        </Link>
                        <Link to={`/admin/documents/${doc.id}/edit`} className="btn-secondary btn-sm">
                          Edit
                        </Link>
                        <button type="button" className="btn-primary btn-sm" onClick={() => approve(doc)} disabled={busyId === doc.id}>
                          {busyId === doc.id ? <Spinner className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" aria-hidden="true" />} Approve
                        </button>
                        <button
                          type="button"
                          className="btn-secondary btn-sm text-rose-600 dark:text-rose-400"
                          onClick={() => setRejectTarget(doc)}
                          disabled={busyId === doc.id}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" /> Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={Number(pagination?.page) || 1} pages={pagination?.pages || 1} onChange={setPage} />
        </>
      )}

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        title="Reject document"
        message={`Reject “${rejectTarget?.title || ""}”? It will move to drafts and stay hidden from students. You can edit it and publish it later.`}
        confirmLabel="Reject document"
        danger
        loading={rejecting}
        onConfirm={reject}
        onCancel={() => setRejectTarget(null)}
      />
    </div>
  );
}
