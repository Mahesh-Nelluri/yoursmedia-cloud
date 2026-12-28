"""Administrator dashboard: statistics, users, activity and CSV reports."""
import csv
import io
from datetime import date, datetime, timedelta

from flask import Blueprint, Response, jsonify, request
from sqlalchemy import func, or_

from ..extensions import db
from ..models import ActivityLog, Bookmark, Category, Collection, Document, DownloadLog, User, iso, utcnow
from ..utils import (
    ApiError,
    admin_required,
    get_current_user,
    json_body,
    log_activity,
    paginate,
    parse_bool,
    parse_date,
    parse_int,
)
from .documents import VALID_STATUSES, _visible_document, apply_document_filters, apply_document_sort

bp = Blueprint("admin", __name__, url_prefix="/api/admin")


# ---------------------------------------------------------------------------
# Statistics
# ---------------------------------------------------------------------------
@bp.get("/stats")
@admin_required
def stats():
    today = utcnow().date()
    start_day = today - timedelta(days=13)
    start_dt = datetime.combine(start_day, datetime.min.time())

    log_rows = (
        db.session.query(func.date(DownloadLog.created_at), func.count(DownloadLog.id))
        .filter(DownloadLog.created_at >= start_dt)
        .group_by(func.date(DownloadLog.created_at))
        .all()
    )
    log_counts = {str(day): int(count) for day, count in log_rows}
    downloads_by_day = []
    for offset in range(14):
        day = start_day + timedelta(days=offset)
        downloads_by_day.append({"date": day.isoformat(), "count": log_counts.get(day.isoformat(), 0)})

    upload_rows = (
        db.session.query(func.date(Document.created_at), func.count(Document.id))
        .filter(Document.created_at >= start_dt)
        .group_by(func.date(Document.created_at))
        .all()
    )
    upload_counts = {str(day): int(count) for day, count in upload_rows}
    uploads_by_day = []
    for offset in range(14):
        day = start_day + timedelta(days=offset)
        uploads_by_day.append({"date": day.isoformat(), "count": upload_counts.get(day.isoformat(), 0)})

    status_counts = dict(db.session.query(Document.status, func.count(Document.id)).group_by(Document.status).all())
    total_documents = sum(status_counts.values())
    total_downloads = DownloadLog.query.count()
    users = User.query.all()

    storage_bytes = int(db.session.query(func.coalesce(func.sum(Document.file_size), 0)).scalar() or 0)

    category_names = {category.id: category.name for category in Category.query.all()}
    grouped = db.session.query(Document.category_id, func.count(Document.id)).group_by(Document.category_id).all()
    grouped.sort(key=lambda row: (-row[1], category_names.get(row[0], "Uncategorized")))
    documents_by_category = [
        {"name": category_names.get(category_id, "Uncategorized"), "count": int(count)} for category_id, count in grouped
    ][:10]

    format_rows = db.session.query(Document.file_type, func.count(Document.id)).group_by(Document.file_type).all()
    documents_by_format = [{"format": fmt, "count": int(count)} for fmt, count in sorted(format_rows, key=lambda r: -r[1])]

    top = (
        Document.query.filter(Document.status == "published")
        .order_by(Document.download_count.desc(), Document.view_count.desc())
        .limit(5)
        .all()
    )
    top_documents = [
        {
            "id": doc.id,
            "title": doc.title,
            "category": doc.category.name if doc.category else None,
            "file_type": doc.file_type,
            "download_count": doc.download_count,
            "view_count": doc.view_count,
        }
        for doc in top
    ]

    recent_activity = (
        ActivityLog.query.order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc()).limit(8).all()
    )

    views_total = int(db.session.query(func.coalesce(func.sum(Document.view_count), 0)).scalar() or 0)

    return jsonify(
        {
            "totals": {
                "documents": total_documents,
                "published": int(status_counts.get("published", 0)),
                "pending": int(status_counts.get("pending", 0)),
                "draft": int(status_counts.get("draft", 0)),
                "downloads": total_downloads,
                "views": views_total,
                "users": len(users),
                "students": sum(1 for u in users if u.role == "student"),
                "admins": sum(1 for u in users if u.role == "admin"),
                "active_users": sum(1 for u in users if u.is_active),
                "categories": len(category_names),
                "bookmarks": Bookmark.query.count(),
                "collections": Collection.query.count(),
                "storage_bytes": storage_bytes,
            },
            "downloads_by_day": downloads_by_day,
            "uploads_by_day": uploads_by_day,
            "documents_by_category": documents_by_category,
            "documents_by_format": documents_by_format,
            "top_documents": top_documents,
            "recent_activity": [entry.to_dict() for entry in recent_activity],
        }
    )


# ---------------------------------------------------------------------------
# Document management (all statuses)
# ---------------------------------------------------------------------------
@bp.get("/documents")
@admin_required
def admin_documents():
    status = (request.args.get("status") or "all").strip().lower()
    query = Document.query
    if status in VALID_STATUSES:
        query = query.filter(Document.status == status)

    query = apply_document_sort(apply_document_filters(query))
    items, meta = paginate(query, default_per_page=10, max_per_page=100)
    return jsonify({"items": [doc.to_dict(include_admin=True) for doc in items], "pagination": meta})


@bp.get("/documents/<int:doc_id>")
@admin_required
def admin_document(doc_id):
    admin = get_current_user()
    doc = _visible_document(doc_id, admin, allow_unpublished=True)
    return jsonify({"document": doc.to_dict(include_admin=True), "versions": [v.to_dict() for v in doc.versions]})


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------
@bp.get("/users")
@admin_required
def list_users():
    query = User.query
    term = (request.args.get("q") or "").strip()
    if term:
        escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        like = f"%{escaped}%"
        query = query.filter(or_(User.name.ilike(like, escape="\\"), User.email.ilike(like, escape="\\")))
    role = (request.args.get("role") or "").strip().lower()
    if role in ("student", "admin"):
        query = query.filter(User.role == role)
    query = query.order_by(User.created_at.desc(), User.id.desc())
    items, meta = paginate(query, default_per_page=15, max_per_page=100)
    return jsonify({"items": [user.to_dict() for user in items], "pagination": meta})


@bp.patch("/users/<int:user_id>")
@admin_required
def update_user(user_id):
    admin = get_current_user()
    target = db.session.get(User, user_id)
    if target is None:
        raise ApiError("User not found", 404, "not_found")

    data = json_body()
    new_role = target.role
    new_active = target.is_active

    if "role" in data:
        role = str(data.get("role") or "").strip().lower()
        if role not in ("student", "admin"):
            raise ApiError("Role must be student or admin", 422, "validation_error", {"role": "Choose student or admin"})
        if target.id == admin.id and role != target.role:
            raise ApiError("You cannot change your own role", 400, "self_change")
        new_role = role
    if "is_active" in data:
        new_active = parse_bool(data.get("is_active"), target.is_active)
        if target.id == admin.id and not new_active:
            raise ApiError("You cannot deactivate your own account", 400, "self_change")

    if target.role == "admin" and target.is_active and (new_role != "admin" or not new_active):
        remaining = User.query.filter(User.role == "admin", User.is_active.is_(True), User.id != target.id).count()
        if remaining == 0:
            raise ApiError("At least one active administrator must remain", 400, "last_admin")

    changes = []
    if new_role != target.role:
        changes.append(f"role {target.role} -> {new_role}")
        target.role = new_role
        log_activity(admin.id, "user.role_update", "user", target.id, f"{target.email}: {changes[-1]}")
    if new_active != target.is_active:
        target.is_active = new_active
        changes.append("activated" if new_active else "deactivated")
        log_activity(
            admin.id,
            "user.activate" if new_active else "user.deactivate",
            "user",
            target.id,
            f"{target.email}: {'activated' if new_active else 'deactivated'}",
        )

    db.session.commit()
    return jsonify({"user": target.to_dict(), "message": "User updated" if changes else "No changes", "changed": changes})


# ---------------------------------------------------------------------------
# Activity logs
# ---------------------------------------------------------------------------
@bp.get("/activity")
@admin_required
def activity_log():
    query = ActivityLog.query.order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
    action = (request.args.get("action") or "").strip()
    if action:
        query = query.filter(ActivityLog.action.ilike(f"%{action}%"))
    items, meta = paginate(query, default_per_page=20, max_per_page=100)
    return jsonify({"items": [entry.to_dict() for entry in items], "pagination": meta})


# ---------------------------------------------------------------------------
# CSV reports
# ---------------------------------------------------------------------------
def _csv_cell(value):
    """Protect spreadsheet apps from formula injection."""
    text = "" if value is None else str(value)
    if text[:1] in ("=", "+", "-", "@"):
        text = "'" + text
    return text


def _csv_response(rows, filename):
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    for row in rows:
        writer.writerow([_csv_cell(cell) for cell in row])
    response = Response("\ufeff" + buffer.getvalue(), mimetype="text/csv; charset=utf-8")
    response.headers["Content-Disposition"] = f'attachment; filename="{filename}"'
    response.headers["Cache-Control"] = "no-store"
    return response


@bp.get("/reports/documents.csv")
@admin_required
def export_documents():
    docs = Document.query.order_by(Document.id.asc()).all()
    rows = [["id", "title", "category", "format", "size_bytes", "version", "status", "featured", "downloads", "views", "uploaded_by", "created_at", "updated_at", "published_at"]]
    for doc in docs:
        rows.append(
            [
                doc.id,
                doc.title,
                doc.category.name if doc.category else "",
                doc.file_type,
                doc.file_size,
                doc.version,
                doc.status,
                "yes" if doc.is_featured else "no",
                doc.download_count,
                doc.view_count,
                doc.uploader.email if doc.uploader else "",
                iso(doc.created_at),
                iso(doc.updated_at),
                iso(doc.published_at) or "",
            ]
        )
    return _csv_response(rows, f"yoursmedia-documents-{date.today().isoformat()}.csv")


@bp.get("/reports/downloads.csv")
@admin_required
def export_downloads():
    query = DownloadLog.query
    date_from = parse_date(request.args.get("date_from"), "date_from")
    if date_from:
        query = query.filter(DownloadLog.created_at >= date_from)
    date_to = parse_date(request.args.get("date_to"), "date_to")
    if date_to:
        query = query.filter(DownloadLog.created_at < date_to + timedelta(days=1))

    logs = query.order_by(DownloadLog.created_at.asc(), DownloadLog.id.asc()).all()
    rows = [["id", "document_id", "document_title", "user_email", "downloaded_at", "ip_address"]]
    for log in logs:
        rows.append(
            [
                log.id,
                log.document_id or "",
                log.document_title,
                log.user_email,
                iso(log.created_at),
                log.ip_address,
            ]
        )
    return _csv_response(rows, f"yoursmedia-downloads-{date.today().isoformat()}.csv")
