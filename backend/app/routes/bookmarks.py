"""Bookmarks and student collections."""
from flask import Blueprint, jsonify, request

from ..extensions import db
from ..models import Bookmark, Collection, CollectionItem, Document
from ..utils import ApiError, clean_str, get_current_user, json_body, login_required, parse_int, paginate

bp = Blueprint("bookmarks", __name__, url_prefix="/api")

MAX_COLLECTIONS = 50


# ---------------------------------------------------------------------------
# Bookmarks
# ---------------------------------------------------------------------------
@bp.get("/bookmarks")
@login_required
def list_bookmarks():
    user = get_current_user()
    query = (
        Bookmark.query.join(Document, Bookmark.document_id == Document.id)
        .filter(Bookmark.user_id == user.id, Document.status == "published")
        .order_by(Bookmark.created_at.desc(), Bookmark.id.desc())
    )
    rows, meta = paginate(query, default_per_page=12, max_per_page=48)
    items = []
    for row in rows:
        data = row.document.to_dict(is_bookmarked=True)
        data["bookmarked_at"] = row.created_at.isoformat(timespec="seconds") + "Z"
        items.append(data)
    return jsonify({"items": items, "pagination": meta})


@bp.post("/bookmarks")
@login_required
def add_bookmark():
    user = get_current_user()
    data = json_body()
    document_id = parse_int(data.get("document_id"), None, 1, None, "document_id")
    if document_id is None:
        raise ApiError("document_id is required", 422, "validation_error", {"document_id": "This field is required"})
    doc = db.session.get(Document, document_id)
    if doc is None or doc.status != "published":
        raise ApiError("Document not found", 404, "not_found")

    existing = Bookmark.query.filter_by(user_id=user.id, document_id=doc.id).first()
    if existing is None:
        db.session.add(Bookmark(user_id=user.id, document_id=doc.id))
        db.session.commit()
    return jsonify({"bookmarked": True, "message": "Saved to your bookmarks", "document_id": doc.id})


@bp.delete("/bookmarks/<int:document_id>")
@login_required
def remove_bookmark(document_id):
    user = get_current_user()
    Bookmark.query.filter_by(user_id=user.id, document_id=document_id).delete()
    db.session.commit()
    return jsonify({"bookmarked": False, "message": "Removed from bookmarks", "document_id": document_id})


# ---------------------------------------------------------------------------
# Collections
# ---------------------------------------------------------------------------
def _own_collection(collection_id, user):
    collection = db.session.get(Collection, collection_id)
    if collection is None or collection.user_id != user.id:
        raise ApiError("Collection not found", 404, "not_found")
    return collection


def _collection_dict(collection):
    count = CollectionItem.query.filter_by(collection_id=collection.id).count()
    return {
        "id": collection.id,
        "name": collection.name,
        "description": collection.description,
        "document_count": count,
        "created_at": collection.created_at.isoformat(timespec="seconds") + "Z",
    }


@bp.get("/collections")
@login_required
def list_collections():
    user = get_current_user()
    collections = (
        Collection.query.filter_by(user_id=user.id).order_by(Collection.created_at.desc(), Collection.id.desc()).all()
    )
    return jsonify({"collections": [_collection_dict(item) for item in collections]})


@bp.post("/collections")
@login_required
def create_collection():
    user = get_current_user()
    if Collection.query.filter_by(user_id=user.id).count() >= MAX_COLLECTIONS:
        raise ApiError(f"You can create up to {MAX_COLLECTIONS} collections", 422, "limit_reached")
    data = json_body()
    name = clean_str(data, "name", required=True, min_len=2, max_len=120, label="Collection name")
    description = clean_str(data, "description", max_len=300, label="Description")
    if Collection.query.filter(Collection.user_id == user.id, db.func.lower(Collection.name) == name.lower()).first():
        raise ApiError("You already have a collection with this name", 409, "collection_exists")
    collection = Collection(user_id=user.id, name=name, description=description)
    db.session.add(collection)
    db.session.commit()
    return jsonify({"collection": _collection_dict(collection), "message": "Collection created"}), 201


@bp.get("/collections/<int:collection_id>")
@login_required
def get_collection(collection_id):
    user = get_current_user()
    collection = _own_collection(collection_id, user)
    rows = (
        CollectionItem.query.join(Document, CollectionItem.document_id == Document.id)
        .filter(CollectionItem.collection_id == collection.id, Document.status == "published")
        .order_by(CollectionItem.created_at.desc(), CollectionItem.id.desc())
        .all()
    )
    items = [row.document.to_dict(is_bookmarked=True) for row in rows]
    return jsonify({"collection": _collection_dict(collection), "items": items})


@bp.put("/collections/<int:collection_id>")
@login_required
def update_collection(collection_id):
    user = get_current_user()
    collection = _own_collection(collection_id, user)
    data = json_body()
    if "name" in data:
        name = clean_str(data, "name", required=True, min_len=2, max_len=120, label="Collection name")
        clash = Collection.query.filter(
            Collection.user_id == user.id,
            db.func.lower(Collection.name) == name.lower(),
            Collection.id != collection.id,
        ).first()
        if clash:
            raise ApiError("You already have a collection with this name", 409, "collection_exists")
        collection.name = name
    if "description" in data:
        collection.description = clean_str(data, "description", max_len=300, label="Description")
    db.session.commit()
    return jsonify({"collection": _collection_dict(collection), "message": "Collection updated"})


@bp.delete("/collections/<int:collection_id>")
@login_required
def delete_collection(collection_id):
    user = get_current_user()
    collection = _own_collection(collection_id, user)
    db.session.delete(collection)
    db.session.commit()
    return jsonify({"message": "Collection deleted"})


@bp.post("/collections/<int:collection_id>/documents")
@login_required
def add_to_collection(collection_id):
    user = get_current_user()
    collection = _own_collection(collection_id, user)
    data = json_body()
    document_id = parse_int(data.get("document_id"), None, 1, None, "document_id")
    if document_id is None:
        raise ApiError("document_id is required", 422, "validation_error", {"document_id": "This field is required"})
    doc = db.session.get(Document, document_id)
    if doc is None or doc.status != "published":
        raise ApiError("Document not found", 404, "not_found")

    existing = CollectionItem.query.filter_by(collection_id=collection.id, document_id=doc.id).first()
    if existing is None:
        db.session.add(CollectionItem(collection_id=collection.id, document_id=doc.id))
        db.session.commit()
    return jsonify({"message": f"Added to \u201c{collection.name}\u201d", "collection_id": collection.id, "document_id": doc.id})


@bp.delete("/collections/<int:collection_id>/documents/<int:document_id>")
@login_required
def remove_from_collection(collection_id, document_id):
    user = get_current_user()
    collection = _own_collection(collection_id, user)
    CollectionItem.query.filter_by(collection_id=collection.id, document_id=document_id).delete()
    db.session.commit()
    return jsonify({"message": f"Removed from \u201c{collection.name}\u201d", "collection_id": collection.id, "document_id": document_id})
