"""Shared validation, error handling, auth decorators and helpers."""
import re
import unicodedata
from datetime import datetime
from functools import wraps

from flask import jsonify, request
from flask_jwt_extended import get_jwt_identity, verify_jwt_in_request

from .extensions import db

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")

STATUS_CODES = {
    400: "bad_request",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    413: "file_too_large",
    415: "unsupported_media_type",
    422: "validation_error",
    429: "rate_limited",
    500: "server_error",
}


class ApiError(Exception):
    """Raise this for any expected API error. Handled centrally in create_app."""

    def __init__(self, message, status=400, code=None, details=None):
        super().__init__(message)
        self.message = message
        self.status = status
        self.code = code or STATUS_CODES.get(status, "error")
        self.details = details


def error_response(message, status=400, code=None, details=None):
    body = {"error": {"code": code or STATUS_CODES.get(status, "error"), "message": message}}
    if details:
        body["error"]["details"] = details
    return jsonify(body), status


def json_body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError("Request body must be a JSON object", 400, "invalid_body")
    return data


def clean_str(data, key, required=False, max_len=255, min_len=0, default="", label=None):
    label = label or key.replace("_", " ")
    value = data.get(key, default)
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ApiError(f"{label} must be text", 422, "validation_error", {key: "Must be text"})
    value = value.strip()
    if len(value) > max_len:
        raise ApiError(
            f"{label} must be {max_len} characters or fewer",
            422,
            "validation_error",
            {key: f"Must be {max_len} characters or fewer"},
        )
    if required and not value:
        raise ApiError(f"{label} is required", 422, "validation_error", {key: "This field is required"})
    if value and len(value) < min_len:
        raise ApiError(
            f"{label} must be at least {min_len} characters",
            422,
            "validation_error",
            {key: f"Must be at least {min_len} characters"},
        )
    return value


def parse_int(value, default=None, minimum=None, maximum=None, name="value"):
    if value is None or value == "":
        return default
    try:
        number = int(value)
    except (TypeError, ValueError):
        raise ApiError(f"{name} must be a whole number", 422, "validation_error", {name: "Must be a whole number"})
    if minimum is not None and number < minimum:
        raise ApiError(f"{name} must be at least {minimum}", 422, "validation_error", {name: f"Must be at least {minimum}"})
    if maximum is not None and number > maximum:
        raise ApiError(f"{name} must be at most {maximum}", 422, "validation_error", {name: f"Must be at most {maximum}"})
    return number


def parse_bool(value, default=False):
    if value is None or value == "":
        return default
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in ("1", "true", "yes", "on")


def parse_date(value, name="date"):
    if not value:
        return None
    try:
        return datetime.strptime(str(value), "%Y-%m-%d")
    except ValueError:
        raise ApiError(f"{name} must use the YYYY-MM-DD format", 422, "validation_error", {name: "Use YYYY-MM-DD"})


def validate_email(email):
    email = (email or "").strip().lower() if isinstance(email, str) else ""
    if not EMAIL_RE.match(email) or len(email) > 255:
        raise ApiError("Enter a valid email address", 422, "validation_error", {"email": "Enter a valid email address"})
    return email


def validate_password(password, field="password"):
    if not isinstance(password, str) or len(password) < 8:
        raise ApiError("Password must be at least 8 characters", 422, "validation_error", {field: "Must be at least 8 characters"})
    if len(password) > 128:
        raise ApiError("Password must be 128 characters or fewer", 422, "validation_error", {field: "Must be 128 characters or fewer"})
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        raise ApiError(
            "Password must contain at least one letter and one number",
            422,
            "validation_error",
            {field: "Must contain at least one letter and one number"},
        )
    return password


def slugify(text):
    text = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode("ascii")
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text).strip("-").lower()
    return text or "category"


def unique_slug(model, base, exclude_id=None):
    candidate = base
    n = 2
    while True:
        query = model.query.filter_by(slug=candidate)
        if exclude_id:
            query = query.filter(model.id != exclude_id)
        if query.first() is None:
            return candidate
        candidate = f"{base}-{n}"
        n += 1


def get_current_user():
    """Return the User for the current JWT identity, or None."""
    identity = get_jwt_identity()
    if identity is None:
        return None
    from .models import User

    try:
        user_id = int(identity)
    except (TypeError, ValueError):
        return None
    return db.session.get(User, user_id)


def optional_user():
    """Return the signed-in active user if a valid token is present, else None."""
    try:
        verify_jwt_in_request(optional=True)
    except Exception:
        return None
    user = get_current_user()
    if user and user.is_active:
        return user
    return None


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        verify_jwt_in_request()
        user = get_current_user()
        if user is None:
            raise ApiError("Authentication required. Please sign in.", 401, "unauthorized")
        if not user.is_active:
            raise ApiError("This account has been disabled", 403, "account_disabled")
        return fn(*args, **kwargs)

    return wrapper


def admin_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        verify_jwt_in_request()
        user = get_current_user()
        if user is None:
            raise ApiError("Authentication required. Please sign in.", 401, "unauthorized")
        if not user.is_active:
            raise ApiError("This account has been disabled", 403, "account_disabled")
        if user.role != "admin":
            raise ApiError("Administrator access is required", 403, "forbidden")
        return fn(*args, **kwargs)

    return wrapper


def log_activity(user_id, action, entity_type=None, entity_id=None, details=""):
    from .models import ActivityLog

    entry = ActivityLog(
        user_id=user_id,
        action=action,
        entity_type=entity_type or "",
        entity_id=entity_id,
        details=(details or "")[:500],
    )
    db.session.add(entry)
    return entry


def paginate(query, default_per_page=12, max_per_page=48):
    page = parse_int(request.args.get("page"), 1, 1, 100000, "page")
    per_page = parse_int(request.args.get("per_page"), default_per_page, 1, max_per_page, "per_page")
    total = query.order_by(None).count()
    items = query.limit(per_page).offset((page - 1) * per_page).all()
    pages = (total + per_page - 1) // per_page if total else 0
    return items, {"page": page, "per_page": per_page, "total": total, "pages": pages}
