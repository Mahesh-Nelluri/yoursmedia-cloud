import { useCallback, useEffect, useState } from "react";
import { FolderTree, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { Badge, ConfirmDialog, EmptyState, ErrorBanner, Modal, PageLoader, Spinner } from "../../components/ui";

const EMPTY_FORM = { name: "", description: "", parent_id: "" };

export default function AdminCategoriesPage() {
  const toast = useToast();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [modal, setModal] = useState(null); // { mode: "create" | "edit", id, name, description, parent_id, hasChildren }
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api("/api/categories");
      setCategories(data.categories || []);
    } catch (err) {
      setError(err.message || "Could not load categories.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = (parentId = "") => {
    setFormError("");
    setFieldErrors({});
    setModal({ mode: "create", ...EMPTY_FORM, parent_id: parentId ? String(parentId) : "" });
  };

  const openEdit = (category) => {
    setFormError("");
    setFieldErrors({});
    setModal({
      mode: "edit",
      id: category.id,
      name: category.name,
      description: category.description || "",
      parent_id: category.parent_id ? String(category.parent_id) : "",
      hasChildren: (category.children || []).length > 0,
    });
  };

  const save = async (event) => {
    event.preventDefault();
    setFormError("");
    setFieldErrors({});
    if (!modal) return;

    const errors = {};
    if (modal.name.trim().length < 2) errors.name = "Category name must be at least 2 characters.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    const payload = {
      name: modal.name.trim(),
      description: modal.description.trim(),
      parent_id: modal.parent_id ? Number(modal.parent_id) : null,
    };
    try {
      if (modal.mode === "edit") {
        await api(`/api/categories/${modal.id}`, { method: "PUT", body: payload });
        toast.success("Category updated.");
      } else {
        await api("/api/categories", { method: "POST", body: payload });
        toast.success("Category created.");
      }
      setModal(null);
      await load();
    } catch (err) {
      if (err.details && typeof err.details === "object") setFieldErrors(err.details);
      setFormError(err.message || "Could not save the category.");
    } finally {
      setSaving(false);
    }
  };

  const deleteCategory = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const result = await api(`/api/categories/${deleteTarget.id}`, { method: "DELETE" });
      toast.success(result.message || "Category deleted.");
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast.error(err.message);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const total = categories.reduce((sum, category) => sum + 1 + (category.children?.length || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Categories</h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Organise the library with subjects and one level of subcategories. {total} categories in total.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => openCreate()}>
          <Plus className="h-4 w-4" aria-hidden="true" /> New category
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading ? (
        <PageLoader label="Loading categories..." />
      ) : categories.length === 0 && !error ? (
        <EmptyState
          icon={FolderTree}
          title="No categories yet"
          message="Create your first subject category so students can browse resources by topic."
          action={
            <button type="button" className="btn-primary" onClick={() => openCreate()}>
              <Plus className="h-4 w-4" aria-hidden="true" /> New category
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {categories.map((category) => (
            <div key={category.id} className="card overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold">{category.name}</h2>
                    <Badge color="slate">/{category.slug}</Badge>
                    <Badge color="indigo">
                      {category.document_count} published · {category.total_count} total
                    </Badge>
                  </div>
                  {category.description && <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{category.description}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button type="button" className="btn-secondary btn-sm" onClick={() => openCreate(category.id)}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add subcategory
                  </button>
                  <button type="button" className="btn-icon" onClick={() => openEdit(category)} aria-label={`Edit ${category.name}`} title="Edit category">
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn-icon text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                    onClick={() => setDeleteTarget(category)}
                    aria-label={`Delete ${category.name}`}
                    title="Delete category"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {(category.children || []).length > 0 && (
                <ul className="divide-y divide-slate-100 border-t border-slate-200 bg-slate-50/60 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/40">
                  {category.children.map((child) => (
                    <li key={child.id} className="flex flex-wrap items-center justify-between gap-3 py-3 pl-6 pr-4 sm:pl-10 sm:pr-5">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{child.name}</span>
                        <Badge color="slate">/{child.slug}</Badge>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {child.document_count} published · {child.total_count} total
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button type="button" className="btn-icon" onClick={() => openEdit(child)} aria-label={`Edit ${child.name}`} title="Edit subcategory">
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="btn-icon text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                          onClick={() => setDeleteTarget(child)}
                          aria-label={`Delete ${child.name}`}
                          title="Delete subcategory"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(modal)}
        onClose={() => (saving ? null : setModal(null))}
        title={modal?.mode === "edit" ? "Edit category" : "New category"}
      >
        {modal && (
          <form onSubmit={save} className="space-y-4" noValidate>
            {formError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200" role="alert">
                {formError}
              </div>
            )}
            <div>
              <label htmlFor="category-name" className="label">
                Name
              </label>
              <input
                id="category-name"
                value={modal.name}
                onChange={(event) => setModal((current) => ({ ...current, name: event.target.value }))}
                maxLength={100}
                placeholder="e.g. Mathematics"
                className="input"
                aria-invalid={Boolean(fieldErrors.name)}
              />
              {fieldErrors.name && <p className="error-text">{fieldErrors.name}</p>}
            </div>
            <div>
              <label htmlFor="category-description" className="label">
                Description (optional)
              </label>
              <textarea
                id="category-description"
                value={modal.description}
                onChange={(event) => setModal((current) => ({ ...current, description: event.target.value }))}
                rows={2}
                maxLength={500}
                placeholder="What resources belong in this category?"
                className="input"
              />
            </div>
            <div>
              <label htmlFor="category-parent" className="label">
                Parent category
              </label>
              <select
                id="category-parent"
                value={modal.parent_id}
                onChange={(event) => setModal((current) => ({ ...current, parent_id: event.target.value }))}
                className="input"
                disabled={modal.mode === "edit" && modal.hasChildren}
              >
                <option value="">None (top-level category)</option>
                {categories
                  .filter((category) => category.id !== modal.id)
                  .map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
              </select>
              {modal.mode === "edit" && modal.hasChildren && (
                <p className="help">This category has subcategories, so it must stay at the top level.</p>
              )}
              {fieldErrors.parent_id && <p className="error-text">{fieldErrors.parent_id}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button type="button" className="btn-secondary" onClick={() => setModal(null)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving && <Spinner className="h-4 w-4" />}
                {modal.mode === "edit" ? "Save changes" : "Create category"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete category"
        message={`Delete “${deleteTarget?.name || ""}”? Categories that still contain subcategories or documents cannot be deleted.`}
        confirmLabel="Delete category"
        danger
        loading={deleting}
        onConfirm={deleteCategory}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
