"""Public overview statistics for the homepage."""
from flask import Blueprint, jsonify
from sqlalchemy import func

from ..extensions import db
from ..models import Category, Document, User

bp = Blueprint("public", __name__, url_prefix="/api")


@bp.get("/stats/overview")
def overview():
    published = Document.query.filter(Document.status == "published")
    totals = db.session.query(
        func.count(Document.id),
        func.coalesce(func.sum(Document.download_count), 0),
    ).filter(Document.status == "published").one()
    students = User.query.filter_by(role="student", is_active=True).count()
    categories = Category.query.count()
    return jsonify(
        {
            "documents": totals[0] or 0,
            "downloads": int(totals[1] or 0),
            "categories": categories,
            "students": students,
            "featured": published.filter(Document.is_featured.is_(True)).count(),
        }
    )
