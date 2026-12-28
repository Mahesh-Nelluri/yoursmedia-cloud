import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Calendar,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FileType2,
  FolderPlus,
  HardDrive,
  Layers,
  Star,
  Tag,
} from "lucide-react";
import { API_BASE, api } from "../lib/api";
import { formatBytes, formatDate, formatNumber, timeAgo } from "../lib/format";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import DocumentCard from "../components/DocumentCard";
import { Badge, EmptyState, Modal, PageLoader, Spinner, StatusBadge } from "../components/ui";

export default function DocumentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const toast = useToast();

  const [document, setDocument] = useState(null);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState(0);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);

  const [collectionOpen, setCollectionOpen] = useState(false);
  const [collections, setCollections] = useState([]);
  const [collectionsLoading, setCollectionsLoading] = useState(false);
  const [newCollection, setNewCollection] = useState("");
  const [collectionBusy, setCollectionBusy] = useState(false);

  const load = useCallback(
    (signal) => {
      setLoading(true);
      setError("");
      api(`/api/documents/${id}`, { signal })
        .then((data) => {
          setDocument(data.document);
          setRelated(data.related || []);
        })
        .catch((err) => {
          if (err.name === "AbortError") return;
          setErrorStatus(err.status || 0);
          setError(err.message || "Could not load this document.");
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [id]
  );

  useEffect(() => {
    const controller = new AbortController();
    setDocument(null);
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const toggleBookmark = async () => {
    if (!user) {
      toast.info("Sign in to save resources to your bookmarks.");
      navigate("/login", { state: { from: location.pathname } });
      return;
    }
    setBookmarkBusy(true);
    const next = !document.is_bookmarked;
    try {
      if (next) {
        await api("/api/bookmarks", { method: "POST", body: { document_id: document.id } });
      } else {
        await api(`/api/bookmarks/${document.id}`, { method: "DELETE" });
      }
      setDocument((current) => ({ ...current, is_bookmarked: next }));
      toast.success(next ? "Saved to your bookmarks." : "Removed from your bookmarks.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBookmarkBusy(false);
    }
  };

  const handleDownload = (event) => {
    if (!user) {
      event.preventDefault();
      toast.info("Sign in to download this resource.");
      navigate("/login", { state: { from: location.pathname } });
      return;
    }
    toast.success("Your download is starting.");
    setDocument((current) => (current ? { ...current, download_count: current.download_count + 1 } : current));
  };

  const openCollections = async () => {
    if (!user) {
      toast.info("Sign in to add resources to a collection.");
      navigate("/login", { state: { from: location.pathname } });
      return;
    }
    setCollectionOpen(true);
    setCollectionsLoading(true);
    try {
      const data = await api("/api/collections");
      setCollections(data.collections || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCollectionsLoading(false);
    }
  };

  const addToCollection = async (collection) => {
    setCollectionBusy(true);
    try {
      await api(`/api/collections/${collection.id}/documents`, { method: "POST", body: { document_id: document.id } });
      toast.success(`Added to “${collection.name}”.`);
      setCollectionOpen(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCollectionBusy(false);
    }
  };

  const createAndAdd = async (event) => {
    event.preventDefault();
    const name = newCollection.trim();
    if (name.length < 2) {
      toast.error("Collection name must be at least 2 characters.");
      return;
    }
    setCollectionBusy(true);
    try {
      const created = await api("/api/collections", { method: "POST", body: { name } });
      await api(`/api/collections/${created.collection.id}/documents`, { method: "POST", body: { document_id: document.id } });
      toast.success(`Added to “${created.collection.name}”.`);
      setNewCollection("");
      setCollectionOpen(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCollectionBusy(false);
    }
  };

  if (loading && !document) return <PageLoader label="Loading document..." />;

  if (error && !document) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <EmptyState
          icon={FileText}
          title={errorStatus === 404 ? "Document not found" : "Could not load this document"}
          message={
            errorStatus === 404
              ? "This resource does not exist, or it is not published yet."
              : error
          }
          action={
            <Link to="/documents" className="btn-primary">
              Back to all resources
            </Link>
          }
        />
      </div>
    );
  }

  if (!document) return null;

  const FormatIcon = document.file_type === "pdf" ? FileText : FileType2;
  const previewSrc = `${API_BASE}${document.preview_url}`;
  const downloadHref = `${API_BASE}${document.download_url}`;

  const metaRows = [
    { icon: Tag, label: "Category", value: document.category?.name || "Uncategorized" },
    { icon: FormatIcon, label: "Format", value: document.file_type.toUpperCase() },
    { icon: HardDrive, label: "File size", value: formatBytes(document.file_size) },
    { icon: Layers, label: "Version", value: `v${document.version}` },
    { icon: Calendar, label: "Uploaded", value: formatDate(document.created_at) },
    { icon: Download, label: "Downloads", value: formatNumber(document.download_count) },
    { icon: Eye, label: "Views", value: formatNumber(document.view_count) },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link to="/documents" className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to resources
      </Link>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <header>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Badge color="indigo">
                <FormatIcon className="h-3.5 w-3.5" aria-hidden="true" /> {document.file_type.toUpperCase()}
              </Badge>
              {document.category && <Badge color="slate">{document.category.name}</Badge>}
              {document.is_featured && (
                <Badge color="amber">
                  <Star className="h-3 w-3 fill-current" aria-hidden="true" /> Featured
                </Badge>
              )}
              {document.status !== "published" && <StatusBadge status={document.status} />}
            </div>
            <h1 className="text-2xl font-bold leading-tight tracking-tight sm:text-3xl">{document.title}</h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              Added {timeAgo(document.created_at)} · {formatNumber(document.download_count)} downloads · {formatNumber(document.view_count)} views
            </p>
          </header>

          {/* Preview */}
          <section aria-labelledby="preview-heading" className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h2 id="preview-heading" className="text-sm font-semibold">
                Document preview
              </h2>
              <div className="flex items-center gap-3">
                <a href={previewSrc} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1 text-xs">
                  Open in new tab <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
            {document.file_type === "pdf" ? (
              <iframe
                key={document.id}
                src={previewSrc}
                title={`Preview of ${document.title}`}
                className="h-[70vh] min-h-[420px] w-full bg-slate-100 dark:bg-slate-950"
              />
            ) : (
              <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300">
                  <FileType2 className="h-7 w-7" aria-hidden="true" />
                </span>
                <h3 className="text-base font-semibold">Inline preview is not available for {document.file_type.toUpperCase()} files</h3>
                <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                  Download this Word document to open it in Microsoft Word, Google Docs or LibreOffice.
                </p>
                <a href={downloadHref} onClick={handleDownload} className="btn-secondary mt-5">
                  <Download className="h-4 w-4" aria-hidden="true" /> Download {document.file_type.toUpperCase()} file
                </a>
              </div>
            )}
          </section>

          {/* Description */}
          <section aria-labelledby="about-heading" className="card p-5 sm:p-6">
            <h2 id="about-heading" className="text-base font-semibold">
              About this resource
            </h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {document.description || "No description was provided for this resource."}
            </p>
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
              File name: <span className="font-medium text-slate-700 dark:text-slate-300">{document.original_filename}</span>
            </p>
          </section>
        </div>

        {/* Sidebar */}
        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <div className="card space-y-3 p-5">
            <a href={downloadHref} onClick={handleDownload} className="btn-primary w-full" download>
              <Download className="h-4 w-4" aria-hidden="true" />
              {user ? "Download resource" : "Sign in to download"}
            </a>
            <button type="button" onClick={toggleBookmark} className="btn-secondary w-full" disabled={bookmarkBusy} aria-pressed={document.is_bookmarked}>
              {bookmarkBusy ? (
                <Spinner className="h-4 w-4" />
              ) : document.is_bookmarked ? (
                <BookmarkCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              ) : (
                <Bookmark className="h-4 w-4" aria-hidden="true" />
              )}
              {document.is_bookmarked ? "Saved to bookmarks" : "Bookmark this resource"}
            </button>
            <button type="button" onClick={openCollections} className="btn-secondary w-full">
              <FolderPlus className="h-4 w-4" aria-hidden="true" /> Add to collection
            </button>
            {!user && <p className="text-center text-xs text-slate-500 dark:text-slate-400">Downloads and bookmarks need a free account.</p>}
          </div>

          <div className="card p-5">
            <h2 className="mb-3 text-sm font-semibold">Resource details</h2>
            <dl className="space-y-2.5 text-sm">
              {metaRows.map((row) => {
                const Icon = row.icon;
                return (
                  <div key={row.label} className="flex items-center justify-between gap-3">
                    <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                      <Icon className="h-4 w-4" aria-hidden="true" /> {row.label}
                    </dt>
                    <dd className="text-right font-medium text-slate-800 dark:text-slate-200">{row.value}</dd>
                  </div>
                );
              })}
            </dl>
          </div>
        </aside>
      </div>

      {/* Related */}
      {related.length > 0 && (
        <section aria-labelledby="related-heading" className="mt-12">
          <h2 id="related-heading" className="section-title mb-5">
            Related resources
          </h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((item) => (
              <DocumentCard key={item.id} doc={item} />
            ))}
          </div>
        </section>
      )}

      {/* Collection modal */}
      <Modal open={collectionOpen} onClose={() => setCollectionOpen(false)} title="Add to collection">
        {collectionsLoading ? (
          <div className="flex justify-center py-6">
            <Spinner className="h-6 w-6 text-indigo-600" />
          </div>
        ) : (
          <div className="space-y-4">
            {collections.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">You have no collections yet. Create one below.</p>
            ) : (
              <ul className="max-h-60 space-y-2 overflow-y-auto">
                {collections.map((collection) => (
                  <li key={collection.id}>
                    <button
                      type="button"
                      onClick={() => addToCollection(collection)}
                      disabled={collectionBusy}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 text-left text-sm transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 disabled:opacity-60 dark:border-slate-700 dark:hover:border-indigo-500/50 dark:hover:bg-indigo-500/10"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{collection.name}</span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                          {collection.document_count} {collection.document_count === 1 ? "document" : "documents"}
                        </span>
                      </span>
                      <FolderPlus className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={createAndAdd} className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <label htmlFor="new-collection" className="label">
                New collection
              </label>
              <div className="flex gap-2">
                <input
                  id="new-collection"
                  value={newCollection}
                  onChange={(event) => setNewCollection(event.target.value)}
                  placeholder="e.g. Semester 2 revision"
                  maxLength={120}
                  className="input"
                />
                <button type="submit" className="btn-primary shrink-0" disabled={collectionBusy}>
                  Create and add
                </button>
              </div>
            </form>
          </div>
        )}
      </Modal>
    </div>
  );
}
