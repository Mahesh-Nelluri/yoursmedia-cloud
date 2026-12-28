import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Bookmark, BookmarkMinus, Folder, FolderMinus, FolderPlus, Trash2 } from "lucide-react";
import { api, qs } from "../lib/api";
import { formatDate } from "../lib/format";
import { useToast } from "../context/ToastContext";
import DocumentCard from "../components/DocumentCard";
import { ConfirmDialog, EmptyState, ErrorBanner, PageLoader, Pagination, Spinner } from "../components/ui";

export default function BookmarksPage() {
  const toast = useToast();
  const [tab, setTab] = useState("saved");

  // Saved documents
  const [saved, setSaved] = useState({ items: [], pagination: null });
  const [savedPage, setSavedPage] = useState(1);
  const [savedLoading, setSavedLoading] = useState(true);
  const [savedError, setSavedError] = useState("");
  const [removingId, setRemovingId] = useState(null);

  // Collections
  const [collections, setCollections] = useState([]);
  const [collectionsLoading, setCollectionsLoading] = useState(false);
  const [collectionsError, setCollectionsError] = useState("");
  const [activeCollection, setActiveCollection] = useState(null);
  const [collectionItems, setCollectionItems] = useState([]);
  const [collectionItemsLoading, setCollectionItemsLoading] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadSaved = useCallback(async () => {
    setSavedLoading(true);
    setSavedError("");
    try {
      const data = await api(`/api/bookmarks?${qs({ page: savedPage, per_page: 9 })}`);
      setSaved({ items: data.items || [], pagination: data.pagination });
    } catch (err) {
      setSavedError(err.message);
    } finally {
      setSavedLoading(false);
    }
  }, [savedPage]);

  useEffect(() => {
    if (tab === "saved") loadSaved();
  }, [tab, loadSaved]);

  const loadCollections = useCallback(async () => {
    setCollectionsLoading(true);
    setCollectionsError("");
    try {
      const data = await api("/api/collections");
      setCollections(data.collections || []);
    } catch (err) {
      setCollectionsError(err.message);
    } finally {
      setCollectionsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "collections" && !activeCollection) loadCollections();
  }, [tab, activeCollection, loadCollections]);

  const removeBookmark = async (doc) => {
    setRemovingId(doc.id);
    try {
      await api(`/api/bookmarks/${doc.id}`, { method: "DELETE" });
      toast.success("Removed from bookmarks.");
      setSaved((current) => ({
        items: current.items.filter((item) => item.id !== doc.id),
        pagination: current.pagination
          ? { ...current.pagination, total: Math.max(0, current.pagination.total - 1) }
          : current.pagination,
      }));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRemovingId(null);
    }
  };

  const openCollection = async (collection) => {
    setActiveCollection(collection);
    setCollectionItemsLoading(true);
    try {
      const data = await api(`/api/collections/${collection.id}`);
      setActiveCollection(data.collection);
      setCollectionItems(data.items || []);
    } catch (err) {
      toast.error(err.message);
      setActiveCollection(null);
    } finally {
      setCollectionItemsLoading(false);
    }
  };

  const refreshCollections = async () => {
    try {
      const data = await api("/api/collections");
      setCollections(data.collections || []);
    } catch {
      // Keep the current list.
    }
  };

  const createCollection = async (event) => {
    event.preventDefault();
    if (newName.trim().length < 2) {
      toast.error("Collection name must be at least 2 characters.");
      return;
    }
    setCreating(true);
    try {
      await api("/api/collections", { method: "POST", body: { name: newName.trim(), description: newDescription.trim() } });
      setNewName("");
      setNewDescription("");
      toast.success("Collection created.");
      await refreshCollections();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCreating(false);
    }
  };

  const removeFromCollection = async (doc) => {
    try {
      await api(`/api/collections/${activeCollection.id}/documents/${doc.id}`, { method: "DELETE" });
      setCollectionItems((items) => items.filter((item) => item.id !== doc.id));
      setActiveCollection((current) => (current ? { ...current, document_count: Math.max(0, current.document_count - 1) } : current));
      toast.success("Removed from collection.");
    } catch (err) {
      toast.error(err.message);
    }
  };

  const deleteCollection = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/api/collections/${deleteTarget.id}`, { method: "DELETE" });
      toast.success("Collection deleted.");
      setDeleteTarget(null);
      if (activeCollection?.id === deleteTarget.id) setActiveCollection(null);
      await refreshCollections();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const tabClass = (value) =>
    `rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
      tab === value
        ? "bg-indigo-600 text-white"
        : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
    }`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="page-title">Saved resources</h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">Your bookmarks and study collections in one place.</p>
      </div>

      <div className="mb-6 inline-flex gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900" role="tablist" aria-label="Saved resources views">
        <button type="button" role="tab" aria-selected={tab === "saved"} className={tabClass("saved")} onClick={() => setTab("saved")}>
          <Bookmark className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
          Bookmarks
        </button>
        <button type="button" role="tab" aria-selected={tab === "collections"} className={tabClass("collections")} onClick={() => setTab("collections")}>
          <Folder className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
          Collections
        </button>
      </div>

      {tab === "saved" && (
        <section aria-label="Bookmarked documents">
          {savedError && (
            <div className="mb-5">
              <ErrorBanner message={savedError} onRetry={loadSaved} />
            </div>
          )}
          {savedLoading ? (
            <PageLoader label="Loading bookmarks..." />
          ) : saved.items.length === 0 && !savedError ? (
            <EmptyState
              icon={Bookmark}
              title="No bookmarks yet"
              message="Tap “Bookmark this resource” on any document and it will appear here."
              action={
                <Link to="/documents" className="btn-primary">
                  Browse resources
                </Link>
              }
            />
          ) : (
            <>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {saved.items.map((doc) => (
                  <DocumentCard
                    key={doc.id}
                    doc={doc}
                    actions={
                      <button
                        type="button"
                        className="btn-ghost btn-sm w-full text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                        onClick={() => removeBookmark(doc)}
                        disabled={removingId === doc.id}
                      >
                        {removingId === doc.id ? <Spinner className="h-4 w-4" /> : <BookmarkMinus className="h-4 w-4" aria-hidden="true" />}
                        Remove bookmark
                      </button>
                    }
                  />
                ))}
              </div>
              <Pagination page={Number(saved.pagination?.page) || 1} pages={saved.pagination?.pages || 1} onChange={setSavedPage} />
            </>
          )}
        </section>
      )}

      {tab === "collections" && (
        <section aria-label="Collections">
          {activeCollection ? (
            <div>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <button type="button" className="link mb-2 inline-flex items-center gap-1 text-sm" onClick={() => setActiveCollection(null)}>
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All collections
                  </button>
                  <h2 className="section-title">{activeCollection.name}</h2>
                  {activeCollection.description && (
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{activeCollection.description}</p>
                  )}
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {activeCollection.document_count} {activeCollection.document_count === 1 ? "document" : "documents"}
                  </p>
                </div>
                <button type="button" className="btn-secondary text-rose-600 dark:text-rose-400" onClick={() => setDeleteTarget(activeCollection)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete collection
                </button>
              </div>
              {collectionItemsLoading ? (
                <PageLoader label="Loading collection..." />
              ) : collectionItems.length === 0 ? (
                <EmptyState
                  icon={Folder}
                  title="This collection is empty"
                  message="Open a resource and use “Add to collection” to put it here."
                  action={
                    <Link to="/documents" className="btn-primary">
                      Browse resources
                    </Link>
                  }
                />
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {collectionItems.map((doc) => (
                    <DocumentCard
                      key={doc.id}
                      doc={doc}
                      actions={
                        <button
                          type="button"
                          className="btn-ghost btn-sm w-full text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                          onClick={() => removeFromCollection(doc)}
                        >
                          <FolderMinus className="h-4 w-4" aria-hidden="true" /> Remove from collection
                        </button>
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
              <div>
                {collectionsError && (
                  <div className="mb-5">
                    <ErrorBanner message={collectionsError} onRetry={loadCollections} />
                  </div>
                )}
                {collectionsLoading ? (
                  <PageLoader label="Loading collections..." />
                ) : collections.length === 0 && !collectionsError ? (
                  <EmptyState
                    icon={FolderPlus}
                    title="No collections yet"
                    message="Create a collection to group resources by course, topic or exam period."
                  />
                ) : (
                  <ul className="grid gap-4 sm:grid-cols-2">
                    {collections.map((collection) => (
                      <li key={collection.id} className="card flex flex-col p-5">
                        <button type="button" onClick={() => openCollection(collection)} className="group flex-1 text-left">
                          <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                            <Folder className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <span className="block text-base font-semibold group-hover:text-indigo-700 dark:group-hover:text-indigo-300">
                            {collection.name}
                          </span>
                          {collection.description && (
                            <span className="mt-1 line-clamp-2 block text-sm text-slate-600 dark:text-slate-400">{collection.description}</span>
                          )}
                          <span className="mt-2 block text-xs text-slate-500 dark:text-slate-400">
                            {collection.document_count} {collection.document_count === 1 ? "document" : "documents"} · Created {formatDate(collection.created_at)}
                          </span>
                        </button>
                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                          <button type="button" className="link text-sm" onClick={() => openCollection(collection)}>
                            Open collection
                          </button>
                          <button
                            type="button"
                            className="btn-icon text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                            onClick={() => setDeleteTarget(collection)}
                            aria-label={`Delete ${collection.name}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <form onSubmit={createCollection} className="card h-fit space-y-3 p-5">
                <h2 className="text-sm font-semibold">New collection</h2>
                <div>
                  <label htmlFor="collection-name" className="label">
                    Name
                  </label>
                  <input
                    id="collection-name"
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                    maxLength={120}
                    placeholder="e.g. Final exams"
                    className="input"
                  />
                </div>
                <div>
                  <label htmlFor="collection-description" className="label">
                    Description (optional)
                  </label>
                  <textarea
                    id="collection-description"
                    value={newDescription}
                    onChange={(event) => setNewDescription(event.target.value)}
                    maxLength={300}
                    rows={2}
                    className="input"
                    placeholder="What is this collection for?"
                  />
                </div>
                <button type="submit" className="btn-primary w-full" disabled={creating}>
                  {creating ? <Spinner className="h-4 w-4" /> : <FolderPlus className="h-4 w-4" aria-hidden="true" />}
                  Create collection
                </button>
              </form>
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete collection"
        message={`Delete “${deleteTarget?.name || ""}”? The documents stay in the library; only the collection is removed.`}
        confirmLabel="Delete collection"
        danger
        loading={deleting}
        onConfirm={deleteCollection}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
