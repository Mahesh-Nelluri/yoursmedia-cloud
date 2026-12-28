"""Student download history and recently viewed documents."""
from flask import Blueprint, jsonify, request
from sqlalchemy import func

from ..extensions import db
from ..models import Document, DocumentView, DownloadLog
from ..utils import get_current_user, login_required, paginate, parse_int

bp = Blueprint("history", __name__, url_prefix="/api")


@bp.get("/history/downloads")
@login_required
def download_history():
    user = get_current_user()
    query = (
        DownloadLog.query.join(Document, DownloadLog.document_id == Document.id)
        .filter(DownloadLog.user_id == user.id, Document.status == "published")
        .order_by(DownloadLog.created_at.desc(), DownloadLog.id.desc())
    )
    rows, meta = paginate(query, default_per_page=15, max_per_page=50)
    items = [
        {
            "id": row.id,
            "document_id": row.document_id,
            "document": row.document.to_dict(),
            "downloaded_at": row.created_at.isoformat(timespec="seconds") + "Z",
        }
        for row in rows
    ]
    return jsonify({"items": items, "pagination": meta})


@bp.get("/history/recent")
@login_required
def recently_viewed():
    user = get_current_user()
    limit = parse_int(request.args.get("limit"), 12, 1, 48, "limit")

    last_viewed = (
        db.session.query(DocumentView.document_id.label("document_id"), func.max(DocumentView.created_at).label("viewed_at"))
        .filter(DocumentView.user_id == user.id)
        .group_by(DocumentView.document_id)
        .subquery()
    )
    rows = (
        db.session.query(Document, last_viewed.c.viewed_at)
        .join(last_viewed, last_viewed.c.document_id == Document.id)
        .filter(Document.status == "published")
        .order_by(last_viewed.c.viewed_at.desc())
        .limit(limit)
        .all()
    )
    items = []
    for doc, viewed_at in rows:
        data = doc.to_dict()
        data["viewed_at"] = viewed_at.isoformat(timespec="seconds") + "Z"
        items.append(data)
    return jsonify({"items": items})
