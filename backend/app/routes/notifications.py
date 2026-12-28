"""In-app notifications for new resources."""
from flask import Blueprint, jsonify, request
from sqlalchemy import func

from ..extensions import db
from ..models import Notification
from ..utils import ApiError, get_current_user, login_required, parse_int

bp = Blueprint("notifications", __name__, url_prefix="/api")


@bp.get("/notifications")
@login_required
def list_notifications():
    user = get_current_user()
    limit = parse_int(request.args.get("limit"), 20, 1, 50, "limit")
    rows = (
        Notification.query.filter_by(user_id=user.id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(limit)
        .all()
    )
    unread = Notification.query.filter_by(user_id=user.id, is_read=False).count()
    return jsonify({"items": [row.to_dict() for row in rows], "unread": unread})


@bp.get("/notifications/unread-count")
@login_required
def unread_count():
    user = get_current_user()
    count = Notification.query.filter_by(user_id=user.id, is_read=False).count()
    return jsonify({"unread": count})


@bp.post("/notifications/<int:notification_id>/read")
@login_required
def mark_read(notification_id):
    user = get_current_user()
    notification = db.session.get(Notification, notification_id)
    if notification is None or notification.user_id != user.id:
        raise ApiError("Notification not found", 404, "not_found")
    notification.is_read = True
    db.session.commit()
    return jsonify({"message": "Notification marked as read"})


@bp.post("/notifications/read-all")
@login_required
def mark_all_read():
    user = get_current_user()
    updated = Notification.query.filter_by(user_id=user.id, is_read=False).update({"is_read": True})
    db.session.commit()
    return jsonify({"message": "All notifications marked as read", "updated": updated})
