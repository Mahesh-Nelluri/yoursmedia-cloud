"""Authentication and profile endpoints."""
from flask import Blueprint, jsonify
from flask_jwt_extended import create_access_token, set_access_cookies, unset_jwt_cookies
from sqlalchemy import func

from ..extensions import db
from ..models import User, utcnow
from ..utils import (
    ApiError,
    clean_str,
    get_current_user,
    json_body,
    login_required,
    validate_email,
    validate_password,
)

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def _issue_session(response, user):
    token = create_access_token(identity=str(user.id), additional_claims={"role": user.role})
    set_access_cookies(response, token)
    return response


@bp.post("/register")
def register():
    data = json_body()
    name = clean_str(data, "name", required=True, min_len=2, max_len=100, label="Name")
    email = validate_email(data.get("email"))
    password = validate_password(data.get("password"))
    institution = clean_str(data, "institution", max_len=160, label="Institution")

    if User.query.filter(func.lower(User.email) == email).first():
        raise ApiError(
            "An account with this email already exists",
            409,
            "email_taken",
            {"email": "This email is already registered"},
        )

    user = User(name=name, email=email, institution=institution, role="student")
    user.set_password(password)
    db.session.add(user)
    db.session.commit()

    response = jsonify({"user": user.to_dict(), "message": "Account created. Welcome to YoursMedia.cloud!"})
    response.status_code = 201
    return _issue_session(response, user)


@bp.post("/login")
def login():
    data = json_body()
    email = str(data.get("email") or "").strip().lower()
    password = data.get("password") if isinstance(data.get("password"), str) else ""
    if not email or not password:
        raise ApiError("Email and password are required", 422, "validation_error", {"email": "Enter your email and password"})

    user = User.query.filter(func.lower(User.email) == email).first()
    if user is None or not user.check_password(password):
        raise ApiError("Invalid email or password", 401, "invalid_credentials")
    if not user.is_active:
        raise ApiError("This account has been disabled. Contact an administrator.", 403, "account_disabled")

    user.last_login_at = utcnow()
    db.session.commit()

    first_name = user.name.split(" ")[0] if user.name else "there"
    response = jsonify({"user": user.to_dict(), "message": f"Welcome back, {first_name}!"})
    return _issue_session(response, user)


@bp.post("/logout")
def logout():
    response = jsonify({"message": "Signed out"})
    unset_jwt_cookies(response)
    return response


@bp.get("/me")
@login_required
def me():
    return jsonify({"user": get_current_user().to_dict()})


@bp.patch("/me")
@login_required
def update_me():
    user = get_current_user()
    data = json_body()

    if "name" in data:
        user.name = clean_str(data, "name", required=True, min_len=2, max_len=100, label="Name")
    if "institution" in data:
        user.institution = clean_str(data, "institution", max_len=160, label="Institution")
    if "email" in data:
        email = validate_email(data.get("email"))
        other = User.query.filter(func.lower(User.email) == email, User.id != user.id).first()
        if other:
            raise ApiError("An account with this email already exists", 409, "email_taken", {"email": "This email is already registered"})
        user.email = email

    db.session.commit()
    return jsonify({"user": user.to_dict(), "message": "Profile updated"})


@bp.post("/change-password")
@login_required
def change_password():
    user = get_current_user()
    data = json_body()
    current = data.get("current_password") if isinstance(data.get("current_password"), str) else ""
    new_password = validate_password(data.get("new_password"), field="new_password")

    if not user.check_password(current):
        raise ApiError("Your current password is not correct", 422, "validation_error", {"current_password": "Current password is not correct"})
    if current == new_password:
        raise ApiError("Choose a new password that is different from the current one", 422, "validation_error", {"new_password": "Must be different from the current password"})

    user.set_password(new_password)
    db.session.commit()
    return jsonify({"message": "Password updated"})
