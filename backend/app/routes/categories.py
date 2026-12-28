"""Category and subcategory management."""
from flask import Blueprint, jsonify
from sqlalchemy import func

from ..extensions import db
from ..models import Category, Document
from ..utils import (
    ApiError,
    admin_required,
    clean_str,
    get_current_user,
    json_body,
    log_activity,
    parse_int,
    slugify,
    unique_slug,
)

bp = Blueprint("categories", __name__, url_prefix="/api")


def _counts():
    published = dict(
        db.session.query(Document.category_id, func.count(Document.id))
        .filter(Document.status == "published")
        .group_by(Document.category_id)
        .all()
    )
    total = dict(db.session.query(Document.category_id, func.count(Document.id)).group_by(Document.category_id).all())
    return published, total


@bp.get("/categories")
def list_categories():
    categories = Category.query.order_by(func.lower(Category.name).asc()).all()
    published, total = _counts()
    by_parent = {}
    for category in categories:
        by_parent.setdefault(category.parent_id, []).append(category)

    def build(category):
        children = [build(child) for child in by_parent.get(category.id, [])]
        return category.to_dict(
            document_count=published.get(category.id, 0),
            total_count=total.get(category.id, 0),
            children=children,
        )

    tree = [build(category) for category in by_parent.get(None, [])]
    # Safety: show any category whose parent no longer exists as a top-level item.
    known = {category.id for category in categories}
    for parent_id, items in by_parent.items():
        if parent_id is not None and parent_id not in known:
            tree.extend(build(item) for item in items)

    return jsonify({"categories": tree, "total": len(categories)})


def _parent_rule(parent_id, category=None):
    if parent_id is None:
        return
    parent = db.session.get(Category, parent_id)
    if parent is None:
        raise ApiError("Parent category not found", 422, "validation_error", {"parent_id": "Parent category not found"})
    if category is not None:
        if parent.id == category.id:
            raise ApiError("A category cannot be its own parent", 422, "validation_error", {"parent_id": "Choose a different parent"})
        if category.children:
            raise ApiError(
                "This category has subcategories. Move or delete them before making it a subcategory.",
                409,
                "category_has_children",
                {"parent_id": "A category with subcategories must stay at the top level"},
            )
    if parent.parent_id is not None:
        raise ApiError(
            "Subcategories can only be one level deep",
            422,
            "validation_error",
            {"parent_id": "Choose a top-level category as the parent"},
        )


@bp.post("/categories")
@admin_required
def create_category():
    admin = get_current_user()
    data = json_body()
    name = clean_str(data, "name", required=True, min_len=2, max_len=100, label="Category name")
    description = clean_str(data, "description", max_len=500, label="Description")
    parent_id = parse_int(data.get("parent_id"), None, 1, None, "parent_id")
    _parent_rule(parent_id)

    existing = Category.query.filter(func.lower(Category.name) == name.lower(), Category.parent_id == parent_id).first()
    if existing:
        raise ApiError("A category with this name already exists at this level", 409, "category_exists", {"name": "Name already in use"})

    category = Category(name=name, slug=unique_slug(Category, slugify(name)), description=description, parent_id=parent_id)
    db.session.add(category)
    db.session.flush()
    log_activity(admin.id, "category.create", "category", category.id, category.name)
    db.session.commit()
    return jsonify({"category": category.to_dict(document_count=0, total_count=0, children=[]), "message": "Category created"}), 201


@bp.put("/categories/<int:category_id>")
@admin_required
def update_category(category_id):
    admin = get_current_user()
    category = db.session.get(Category, category_id)
    if category is None:
        raise ApiError("Category not found", 404, "not_found")
    data = json_body()
    changes = []

    if "name" in data:
        name = clean_str(data, "name", required=True, min_len=2, max_len=100, label="Category name")
        if name != category.name:
            clash = (
                Category.query.filter(
                    func.lower(Category.name) == name.lower(),
                    Category.parent_id == category.parent_id,
                    Category.id != category.id,
                ).first()
            )
            if clash:
                raise ApiError("A category with this name already exists at this level", 409, "category_exists", {"name": "Name already in use"})
            category.name = name
            category.slug = unique_slug(Category, slugify(name), exclude_id=category.id)
            changes.append("name")
    if "description" in data:
        description = clean_str(data, "description", max_len=500, label="Description")
        if description != category.description:
            category.description = description
            changes.append("description")
    if "parent_id" in data:
        parent_id = parse_int(data.get("parent_id"), None, 1, None, "parent_id")
        if parent_id != category.parent_id:
            _parent_rule(parent_id, category=category)
            category.parent_id = parent_id
            changes.append("parent")

    log_activity(admin.id, "category.update", "category", category.id, f"{category.name}: {', '.join(changes) or 'no field changes'}")
    db.session.commit()
    return jsonify({"category": category.to_dict(), "message": "Category updated"})


@bp.delete("/categories/<int:category_id>")
@admin_required
def delete_category(category_id):
    admin = get_current_user()
    category = db.session.get(Category, category_id)
    if category is None:
        raise ApiError("Category not found", 404, "not_found")

    child_count = Category.query.filter_by(parent_id=category.id).count()
    if child_count:
        raise ApiError(
            "This category has subcategories. Delete or move them first.",
            409,
            "category_has_children",
            {"subcategories": child_count},
        )
    doc_count = Document.query.filter_by(category_id=category.id).count()
    if doc_count:
        raise ApiError(
            "This category still has documents. Move or delete them first.",
            409,
            "category_in_use",
            {"documents": doc_count},
        )

    name = category.name
    db.session.delete(category)
    log_activity(admin.id, "category.delete", "category", None, name)
    db.session.commit()
    return jsonify({"message": f"Deleted category \u201c{name}\u201d"})
