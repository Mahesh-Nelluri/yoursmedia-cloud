"""Document browsing, preview, download and admin document management."""
import os
from datetime import timedelta
from pathlib import Path

from flask import Blueprint, jsonify, request, send_file
from sqlalchemy import false, func, or_

from ..extensions import db
from ..models import (
    Bookmark,
    Category,
    CollectionItem,
    Document,
    DocumentVersion,
    DocumentView,
    DownloadLog,
    Notification,
    User,
    utcnow,
)
from ..services.storage import (
    ALLOWED_EXTENSIONS,
    UploadError,
    delete_stored_file,
    save_upload,
)
from ..utils import (
    ApiError,
    admin_required,
    clean_str,
    get_current_user,
    json_body,
    log_activity,
    login_required,
    optional_user,
    paginate,
    parse_bool,
    parse_date,
    parse_int,
)

bp = Blueprint("documents", __name__, url_prefix="/api")

VALID_STATUSES = {"published", "pending", "draft"}
MIMETYPES = {
    "pdf": "application/pdf",
    "doc": "application/msword",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}
MAX_BULK_FILES = 25


# ---------------------------------------------------------------------------
# Query helpers (shared with the admin blueprint)
# ---------------------------------------------------------------------------
def apply_document_filters(query):
    term = (request.args.get("q") or "").strip()
    if term:
        query = query.outerjoin(Category, Document.category_id == Category.id)
        for token in term.split()[:6]:
            escaped = token.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            like = f"%{escaped}%"
            query = query.filter(
                or_(
                    Document.title.ilike(like, escape="\\"),
                    Document.description.ilike(like, escape="\\"),
                    Category.name.ilike(like, escape="\\"),
                    Document.original_filename.ilike(like, escape="\\"),
                )
            )

    category_param = (request.args.get("category") or "").strip()
    if category_param:
        category = None
        if category_param.isdigit():
            category = db.session.get(Category, int(category_param))
        else:
            category = Category.query.filter_by(slug=category_param).first()
        if category is None:
            query = query.filter(false())
        else:
            child_ids = [row.id for row in Category.query.filter_by(parent_id=category.id).all()]
            query = query.filter(Document.category_id.in_([category.id] + child_ids))

    formats = [item.strip().lower() for item in (request.args.get("format") or "").split(",") if item.strip()]
    formats = [item for item in formats if item in ALLOWED_EXTENSIONS]
    if formats:
        query = query.filter(Document.file_type.in_(formats))

    if parse_bool(request.args.get("featured")):
        query = query.filter(Document.is_featured.is_(True))

    date_from = parse_date(request.args.get("date_from"), "date_from")
    if date_from:
        query = query.filter(Document.created_at >= date_from)
    date_to = parse_date(request.args.get("date_to"), "date_to")
    if date_to:
        query = query.filter(Document.created_at < date_to + timedelta(days=1))

    return query


def sort_query(query, sort):
    if sort == "popular":
        return query.order_by(Document.download_count.desc(), Document.view_count.desc(), Document.id.desc())
    if sort == "title":
        return query.order_by(func.lower(Document.title).asc(), Document.id.asc())
    if sort == "oldest":
        return query.order_by(Document.created_at.asc(), Document.id.asc())
    if sort == "trending":
        since = utcnow() - timedelta(days=30)
        recent = (
            db.session.query(DownloadLog.document_id.label("document_id"), func.count(DownloadLog.id).label("recent_downloads"))
            .filter(DownloadLog.created_at >= since, DownloadLog.document_id.isnot(None))
            .group_by(DownloadLog.document_id)
            .subquery()
        )
        return query.outerjoin(recent, recent.c.document_id == Document.id).order_by(
            func.coalesce(recent.c.recent_downloads, 0).desc(),
            Document.download_count.desc(),
            Document.created_at.desc(),
        )
    return query.order_by(Document.created_at.desc(), Document.id.desc())


def apply_document_sort(query, default="latest"):
    sort = (request.args.get("sort") or default).strip().lower()
    return sort_query(query, sort)


def bookmark_ids_for(user, documents):
    if not user or not documents:
        return set()
    rows = Bookmark.query.filter(Bookmark.user_id == user.id, Bookmark.document_id.in_([doc.id for doc in documents])).all()
    return {row.document_id for row in rows}


def serialize_list(documents, user):
    marked = bookmark_ids_for(user, documents)
    return [doc.to_dict(is_bookmarked=doc.id in marked) for doc in documents]


def _visible_document(doc_id, user, allow_unpublished=False):
    doc = db.session.get(Document, doc_id)
    if doc is None:
        raise ApiError("Document not found", 404, "not_found")
    is_admin = bool(user and user.role == "admin")
    if doc.status != "published" and not (is_admin or allow_unpublished):
        raise ApiError("Document not found", 404, "not_found")
    return doc


def _validate_category(category_id):
    if category_id is None:
        return None
    category = db.session.get(Category, category_id)
    if category is None:
        raise ApiError("Selected category does not exist", 422, "validation_error", {"category_id": "Category not found"})
    return category


def _validate_status(status):
    status = (status or "").strip().lower()
    if status not in VALID_STATUSES:
        raise ApiError("Status must be published, pending or draft", 422, "validation_error", {"status": "Invalid status"})
    return status


def _notify_new_document(doc):
    """Create one notification for each active user when a resource is published."""
    message = (doc.description or "A new learning resource is now available.").strip()[:500]
    for user in User.query.filter_by(is_active=True).all():
        db.session.add(
            Notification(
                user_id=user.id,
                title=f"New resource: {doc.title}"[:200],
                message=message,
                link=f"/documents/{doc.id}",
                document_id=doc.id,
            )
        )


def _quality_warnings(title, description, category_id):
    warnings = []
    if len(title) < 10:
        warnings.append("The title is short. A clearer title helps students find this resource.")
    if len(description) < 40:
        warnings.append("The description is short. Add a summary of the topics covered.")
    if category_id is None:
        warnings.append("No category is selected. Students will not find this resource in category filters.")
    return warnings


# ---------------------------------------------------------------------------
# Public browsing
# ---------------------------------------------------------------------------
@bp.get("/documents")
def list_documents():
    user = optional_user()
    status = (request.args.get("status") or "").strip().lower()
    if status and user and user.role == "admin":
        query = Document.query if status == "all" else Document.query.filter(Document.status == status)
    else:
        query = Document.query.filter(Document.status == "published")

    query = apply_document_sort(apply_document_filters(query))
    items, meta = paginate(query)
    return jsonify({"items": serialize_list(items, user), "pagination": meta})


@bp.get("/documents/featured")
def featured_documents():
    user = optional_user()
    limit = parse_int(request.args.get("limit"), 6, 1, 24, "limit")
    docs = (
        Document.query.filter(Document.status == "published", Document.is_featured.is_(True))
        .order_by(Document.created_at.desc(), Document.id.desc())
        .limit(limit)
        .all()
    )
    return jsonify({"items": serialize_list(docs, user)})


@bp.get("/documents/recent")
def recent_documents():
    user = optional_user()
    limit = parse_int(request.args.get("limit"), 8, 1, 24, "limit")
    docs = (
        Document.query.filter(Document.status == "published")
        .order_by(Document.created_at.desc(), Document.id.desc())
        .limit(limit)
        .all()
    )
    return jsonify({"items": serialize_list(docs, user)})


@bp.get("/documents/trending")
def trending_documents():
    user = optional_user()
    limit = parse_int(request.args.get("limit"), 6, 1, 24, "limit")
    query = sort_query(Document.query.filter(Document.status == "published"), "trending").limit(limit)
    return jsonify({"items": serialize_list(query.all(), user)})


# ---------------------------------------------------------------------------
# Document detail, preview, download
# ---------------------------------------------------------------------------
@bp.get("/documents/<int:doc_id>")
def get_document(doc_id):
    user = optional_user()
    doc = _visible_document(doc_id, user, allow_unpublished=bool(user and user.role == "admin"))

    if not parse_bool(request.headers.get("X-Skip-View-Count")):
        doc.view_count += 1
        if user:
            db.session.add(DocumentView(user_id=user.id, document_id=doc.id))
        db.session.commit()

    marked = bookmark_ids_for(user, [doc])
    related_docs = _related_documents(doc)

    return jsonify(
        {
            "document": doc.to_dict(is_bookmarked=doc.id in marked),
            "related": serialize_list(related_docs, user),
            "is_bookmarked": doc.id in marked,
        }
    )


def _category_group_ids(category_id):
    """Return the category plus its parent/sibling categories (one group)."""
    category = db.session.get(Category, category_id)
    if category is None:
        return []
    root_id = category.parent_id or category.id
    group = Category.query.filter(or_(Category.id == root_id, Category.parent_id == root_id)).all()
    return [item.id for item in group]


def _related_documents(doc, limit=4):
    base = Document.query.filter(Document.status == "published", Document.id != doc.id)
    related = []
    group_ids = _category_group_ids(doc.category_id) if doc.category_id else []
    if group_ids:
        related = (
            base.filter(Document.category_id.in_(group_ids))
            .order_by(Document.download_count.desc(), Document.created_at.desc())
            .limit(limit)
            .all()
        )
    if len(related) < limit:
        seen = {item.id for item in related} | {doc.id}
        fill = (
            base.filter(~Document.id.in_(seen))
            .order_by(Document.download_count.desc(), Document.created_at.desc())
            .limit(limit - len(related))
            .all()
        )
        related += fill
    return related


@bp.get("/documents/<int:doc_id>/related")
def related_documents(doc_id):
    user = optional_user()
    doc = _visible_document(doc_id, user)
    return jsonify({"items": serialize_list(_related_documents(doc), user)})


@bp.get("/documents/<int:doc_id>/preview")
def preview_document(doc_id):
    user = optional_user()
    doc = _visible_document(doc_id, user, allow_unpublished=bool(user and user.role == "admin"))
    path = Path(doc.file_path)
    if not path.is_file():
        raise ApiError("The file for this document is missing", 404, "file_missing")
    response = send_file(
        path,
        mimetype=MIMETYPES.get(doc.file_type, "application/octet-stream"),
        as_attachment=False,
        download_name=doc.original_filename,
        conditional=True,
    )
    response.headers["Cache-Control"] = "private, max-age=0, must-revalidate"
    return response


@bp.get("/documents/<int:doc_id>/download")
@login_required
def download_document(doc_id):
    user = get_current_user()
    doc = _visible_document(doc_id, user, allow_unpublished=user.role == "admin")
    path = Path(doc.file_path)
    if not path.is_file():
        raise ApiError("The file for this document is missing", 404, "file_missing")

    doc.download_count += 1
    forwarded = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
    db.session.add(
        DownloadLog(
            document_id=doc.id,
            document_title=doc.title,
            user_id=user.id,
            user_email=user.email,
            ip_address=forwarded[:64],
            user_agent=(request.user_agent.string or "")[:255],
        )
    )
    db.session.commit()

    response = send_file(
        path,
        mimetype=MIMETYPES.get(doc.file_type, "application/octet-stream"),
        as_attachment=True,
        download_name=doc.original_filename,
        conditional=True,
    )
    response.headers["Cache-Control"] = "private, no-store"
    return response


# ---------------------------------------------------------------------------
# Admin: upload, bulk upload, update, lifecycle, versions, delete
# ---------------------------------------------------------------------------
@bp.post("/documents")
@admin_required
def create_document():
    admin = get_current_user()

    if "file" not in request.files:
        raise ApiError("Choose a file to upload", 422, "validation_error", {"file": "A PDF, DOC or DOCX file is required"})

    title = clean_str(request.form, "title", required=True, min_len=3, max_len=200, label="Title")
    description = clean_str(request.form, "description", max_len=5000, label="Description")
    category_id = parse_int(request.form.get("category_id"), None, 1, None, "category_id")
    _validate_category(category_id)
    status = _validate_status(request.form.get("status", "published"))
    is_featured = parse_bool(request.form.get("is_featured"))
    allow_duplicate = parse_bool(request.form.get("allow_duplicate"))

    try:
        saved = save_upload(request.files["file"])
    except UploadError as err:
        raise ApiError(err.message, 422, err.code, err.details)

    duplicate = Document.query.filter_by(checksum=saved["checksum"]).order_by(Document.id.asc()).first()
    if duplicate and not allow_duplicate:
        delete_stored_file(saved["stored_filename"])
        raise ApiError(
            f"This file is already in the library as \u201c{duplicate.title}\u201d",
            409,
            "duplicate_document",
            {"duplicate_of": {"id": duplicate.id, "title": duplicate.title}},
        )

    now = utcnow()
    doc = Document(
        title=title,
        description=description,
        category_id=category_id,
        file_type=saved["file_type"],
        file_size=saved["file_size"],
        original_filename=saved["original_filename"],
        stored_filename=saved["stored_filename"],
        checksum=saved["checksum"],
        version=1,
        status=status,
        is_featured=is_featured,
        uploaded_by=admin.id,
        approved_by=admin.id if status == "published" else None,
        published_at=now if status == "published" else None,
        created_at=now,
        updated_at=now,
    )
    db.session.add(doc)
    db.session.flush()
    db.session.add(
        DocumentVersion(
            document_id=doc.id,
            version=1,
            original_filename=saved["original_filename"],
            stored_filename=saved["stored_filename"],
            file_type=saved["file_type"],
            file_size=saved["file_size"],
            checksum=saved["checksum"],
            changelog="Initial upload",
            uploaded_by=admin.id,
            is_current=True,
        )
    )
    if status == "published":
        _notify_new_document(doc)
    log_activity(admin.id, "document.upload", "document", doc.id, f"{doc.title} ({doc.file_type.upper()}, {status})")
    db.session.commit()

    warnings = _quality_warnings(doc.title, doc.description, doc.category_id)
    if duplicate:
        warnings.insert(0, f"An identical file already exists as \u201c{duplicate.title}\u201d (duplicate allowed).")

    return jsonify({"document": doc.to_dict(include_admin=True), "warnings": warnings, "message": "Document uploaded"}), 201


@bp.post("/documents/bulk")
@admin_required
def bulk_upload_documents():
    admin = get_current_user()
    files = request.files.getlist("files")
    if not files:
        raise ApiError("Choose at least one file to upload", 422, "validation_error", {"files": "Select PDF, DOC or DOCX files"})
    if len(files) > MAX_BULK_FILES:
        raise ApiError(f"Upload at most {MAX_BULK_FILES} files at a time", 422, "validation_error", {"files": f"Maximum {MAX_BULK_FILES} files"})

    category_id = parse_int(request.form.get("category_id"), None, 1, None, "category_id")
    _validate_category(category_id)
    status = _validate_status(request.form.get("status", "pending"))
    allow_duplicate = parse_bool(request.form.get("allow_duplicate"))

    results = []
    summary = {"uploaded": 0, "duplicate": 0, "failed": 0}
    batch_checksums = {}

    for file_storage in files:
        raw_name = (file_storage.filename or "file").replace("\\", "/").split("/")[-1] or "file"
        if not file_storage.filename:
            continue
        try:
            saved = save_upload(file_storage)
        except UploadError as err:
            summary["failed"] += 1
            results.append({"filename": raw_name, "status": "failed", "message": err.message})
            continue

        duplicate = Document.query.filter_by(checksum=saved["checksum"]).order_by(Document.id.asc()).first()
        if duplicate is None and saved["checksum"] in batch_checksums:
            duplicate = batch_checksums[saved["checksum"]]
        if duplicate and not allow_duplicate:
            delete_stored_file(saved["stored_filename"])
            summary["duplicate"] += 1
            results.append(
                {
                    "filename": raw_name,
                    "status": "duplicate",
                    "message": f"Same file as existing document: {duplicate.title}",
                    "duplicate_of": {"id": duplicate.id, "title": duplicate.title},
                }
            )
            continue

        fallback_title = os.path.splitext(saved["original_filename"])[0].replace("_", " ").replace("-", " ").strip()
        title = (fallback_title or "Untitled resource")[:200]
        now = utcnow()
        doc = Document(
            title=title,
            description="",
            category_id=category_id,
            file_type=saved["file_type"],
            file_size=saved["file_size"],
            original_filename=saved["original_filename"],
            stored_filename=saved["stored_filename"],
            checksum=saved["checksum"],
            version=1,
            status=status,
            uploaded_by=admin.id,
            approved_by=admin.id if status == "published" else None,
            published_at=now if status == "published" else None,
            created_at=now,
            updated_at=now,
        )
        db.session.add(doc)
        db.session.flush()
        db.session.add(
            DocumentVersion(
                document_id=doc.id,
                version=1,
                original_filename=saved["original_filename"],
                stored_filename=saved["stored_filename"],
                file_type=saved["file_type"],
                file_size=saved["file_size"],
                checksum=saved["checksum"],
                changelog="Bulk upload",
                uploaded_by=admin.id,
                is_current=True,
            )
        )
        if status == "published":
            _notify_new_document(doc)
        batch_checksums.setdefault(saved["checksum"], doc)
        summary["uploaded"] += 1
        results.append({"filename": raw_name, "status": "uploaded", "message": "Uploaded", "document_id": doc.id})

    if summary["uploaded"]:
        log_activity(
            admin.id,
            "document.bulk_upload",
            "document",
            None,
            f"Uploaded {summary['uploaded']} file(s), {summary['duplicate']} duplicate(s), {summary['failed']} failed",
        )
    db.session.commit()
    return jsonify({"results": results, "summary": summary}), 201


@bp.put("/documents/<int:doc_id>")
@admin_required
def update_document(doc_id):
    admin = get_current_user()
    doc = _visible_document(doc_id, admin, allow_unpublished=True)
    data = json_body()
    changes = []

    if "title" in data:
        new_title = clean_str(data, "title", required=True, min_len=3, max_len=200, label="Title")
        if new_title != doc.title:
            changes.append("title")
            doc.title = new_title
    if "description" in data:
        new_description = clean_str(data, "description", max_len=5000, label="Description")
        if new_description != doc.description:
            changes.append("description")
            doc.description = new_description
    if "category_id" in data:
        new_category_id = parse_int(data.get("category_id"), None, 1, None, "category_id")
        _validate_category(new_category_id)
        if new_category_id != doc.category_id:
            changes.append("category")
            doc.category_id = new_category_id
    if "is_featured" in data:
        new_featured = parse_bool(data.get("is_featured"))
        if new_featured != doc.is_featured:
            changes.append("featured")
            doc.is_featured = new_featured
    if "status" in data:
        new_status = _validate_status(data.get("status"))
        if new_status != doc.status:
            changes.append(f"status {doc.status} -> {new_status}")
            doc.status = new_status
            if new_status == "published":
                doc.published_at = doc.published_at or utcnow()
                doc.approved_by = admin.id
                _notify_new_document(doc)

    doc.updated_at = utcnow()
    log_activity(admin.id, "document.update", "document", doc.id, f"{doc.title}: {', '.join(changes) if changes else 'no field changes'}")
    db.session.commit()
    return jsonify({"document": doc.to_dict(include_admin=True), "message": "Document updated", "changed": changes})


@bp.post("/documents/<int:doc_id>/publish")
@admin_required
def publish_document(doc_id):
    admin = get_current_user()
    doc = _visible_document(doc_id, admin, allow_unpublished=True)
    if doc.status == "published":
        return jsonify({"document": doc.to_dict(), "message": "Document is already published"})
    doc.status = "published"
    doc.published_at = utcnow()
    doc.approved_by = admin.id
    doc.updated_at = utcnow()
    _notify_new_document(doc)
    log_activity(admin.id, "document.publish", "document", doc.id, doc.title)
    db.session.commit()
    return jsonify({"document": doc.to_dict(), "message": "Document published"})


@bp.post("/documents/<int:doc_id>/unpublish")
@admin_required
def unpublish_document(doc_id):
    admin = get_current_user()
    doc = _visible_document(doc_id, admin, allow_unpublished=True)
    if doc.status == "draft":
        return jsonify({"document": doc.to_dict(), "message": "Document is already a draft"})
    doc.status = "draft"
    doc.updated_at = utcnow()
    log_activity(admin.id, "document.unpublish", "document", doc.id, doc.title)
    db.session.commit()
    return jsonify({"document": doc.to_dict(), "message": "Document unpublished and moved to drafts"})


@bp.post("/documents/<int:doc_id>/approve")
@admin_required
def approve_document(doc_id):
    admin = get_current_user()
    doc = _visible_document(doc_id, admin, allow_unpublished=True)
    if doc.status == "published":
        return jsonify({"document": doc.to_dict(), "message": "Document is already published"})
    doc.status = "published"
    doc.published_at = utcnow()
    doc.approved_by = admin.id
    doc.updated_at = utcnow()
    _notify_new_document(doc)
    log_activity(admin.id, "document.approve", "document", doc.id, doc.title)
    db.session.commit()
    return jsonify({"document": doc.to_dict(), "message": "Document approved and published"})


@bp.post("/documents/<int:doc_id>/reject")
@admin_required
def reject_document(doc_id):
    admin = get_current_user()
    doc = _visible_document(doc_id, admin, allow_unpublished=True)
    data = request.get_json(silent=True) or {}
    reason = ""
    if isinstance(data, dict) and isinstance(data.get("reason"), str):
        reason = data["reason"].strip()[:300]
    doc.status = "draft"
    doc.updated_at = utcnow()
    log_activity(admin.id, "document.reject", "document", doc.id, f"{doc.title}" + (f" - {reason}" if reason else ""))
    db.session.commit()
    return jsonify({"document": doc.to_dict(), "message": "Document rejected and moved to drafts"})


@bp.post("/documents/<int:doc_id>/feature")
@admin_required
def feature_document(doc_id):
    admin = get_current_user()
    doc = _visible_document(doc_id, admin, allow_unpublished=True)
    data = request.get_json(silent=True)
    requested = data.get("featured") if isinstance(data, dict) else None
    doc.is_featured = parse_bool(requested, not doc.is_featured)
    doc.updated_at = utcnow()
    log_activity(admin.id, "document.feature" if doc.is_featured else "document.unfeature", "document", doc.id, doc.title)
    db.session.commit()
    return jsonify(
        {
            "document": doc.to_dict(),
            "message": "Marked as featured" if doc.is_featured else "Removed from featured resources",
        }
    )


@bp.get("/documents/<int:doc_id>/versions")
@admin_required
def list_versions(doc_id):
    admin = get_current_user()
    doc = _visible_document(doc_id, admin, allow_unpublished=True)
    return jsonify({"versions": [version.to_dict() for version in doc.versions], "current_version": doc.version})


@bp.post("/documents/<int:doc_id>/versions")
@admin_required
def add_version(doc_id):
    admin = get_current_user()
    doc = _visible_document(doc_id, admin, allow_unpublished=True)
    if "file" not in request.files:
        raise ApiError("Choose a file for the new version", 422, "validation_error", {"file": "A PDF, DOC or DOCX file is required"})
    changelog = clean_str(request.form, "changelog", max_len=500, label="Changelog")

    try:
        saved = save_upload(request.files["file"])
    except UploadError as err:
        raise ApiError(err.message, 422, err.code, err.details)

    if saved["checksum"] == doc.checksum:
        delete_stored_file(saved["stored_filename"])
        raise ApiError("This file is identical to the current version", 422, "duplicate_version")

    for version in doc.versions:
        version.is_current = False

    new_version_number = doc.version + 1
    db.session.add(
        DocumentVersion(
            document_id=doc.id,
            version=new_version_number,
            original_filename=saved["original_filename"],
            stored_filename=saved["stored_filename"],
            file_type=saved["file_type"],
            file_size=saved["file_size"],
            checksum=saved["checksum"],
            changelog=changelog,
            uploaded_by=admin.id,
            is_current=True,
        )
    )
    doc.version = new_version_number
    doc.original_filename = saved["original_filename"]
    doc.stored_filename = saved["stored_filename"]
    doc.file_type = saved["file_type"]
    doc.file_size = saved["file_size"]
    doc.checksum = saved["checksum"]
    doc.updated_at = utcnow()
    log_activity(admin.id, "document.version", "document", doc.id, f"{doc.title}: version {new_version_number}")
    db.session.commit()
    return jsonify({"document": doc.to_dict(include_admin=True), "versions": [v.to_dict() for v in doc.versions], "message": f"Version {new_version_number} uploaded"}), 201


@bp.delete("/documents/<int:doc_id>")
@admin_required
def delete_document(doc_id):
    admin = get_current_user()
    doc = _visible_document(doc_id, admin, allow_unpublished=True)
    title = doc.title
    stored_names = {doc.stored_filename} | {version.stored_filename for version in doc.versions}

    # Keep analytics rows but remove the link to the deleted document.
    DownloadLog.query.filter_by(document_id=doc.id).update({"document_id": None})
    Notification.query.filter_by(document_id=doc.id).update({"document_id": None})
    DocumentView.query.filter_by(document_id=doc.id).delete()
    CollectionItem.query.filter_by(document_id=doc.id).delete()
    Bookmark.query.filter_by(document_id=doc.id).delete()

    db.session.delete(doc)
    log_activity(admin.id, "document.delete", "document", None, title)
    db.session.commit()

    for name in stored_names:
        delete_stored_file(name)

    return jsonify({"message": f"Deleted \u201c{title}\u201d"})
