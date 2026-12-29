"""YoursMedia.cloud Flask application factory."""
from pathlib import Path

from flask import Flask, abort, jsonify, send_from_directory
from sqlalchemy.exc import IntegrityError
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix

from .config import Config
from .extensions import cors, db, jwt
from .utils import STATUS_CODES, ApiError, error_response

HTTP_MESSAGES = {
    400: "Bad request",
    401: "Authentication required",
    403: "You do not have permission to do that",
    404: "Resource not found",
    405: "Method not allowed",
    409: "Conflict",
    413: "The uploaded file is too large",
    415: "Unsupported media type",
    422: "Validation failed",
    429: "Too many requests",
}


def register_error_handlers(app):
    @app.errorhandler(ApiError)
    def handle_api_error(err):
        return error_response(err.message, err.status, err.code, err.details)

    @app.errorhandler(HTTPException)
    def handle_http_error(err):
        message = HTTP_MESSAGES.get(err.code) or err.description or "Request failed"
        return error_response(message, err.code, STATUS_CODES.get(err.code, "error"))

    @app.errorhandler(IntegrityError)
    def handle_integrity_error(err):
        db.session.rollback()
        return error_response("This action conflicts with existing data", 409, "conflict")

    @app.errorhandler(Exception)
    def handle_unexpected_error(err):
        db.session.rollback()
        app.logger.exception("Unhandled error: %s", err)
        return error_response("An unexpected server error occurred", 500, "server_error")


def register_jwt_handlers(app):
    @jwt.unauthorized_loader
    def missing_token(reason):
        return error_response("Authentication required. Please sign in.", 401, "unauthorized")

    @jwt.invalid_token_loader
    def invalid_token(reason):
        return error_response("Invalid authentication token", 401, "invalid_token")

    @jwt.expired_token_loader
    def expired_token(jwt_header, jwt_payload):
        return error_response("Your session has expired. Please sign in again.", 401, "token_expired")

    @jwt.revoked_token_loader
    def revoked_token(jwt_header, jwt_payload):
        return error_response("This session is no longer valid. Please sign in again.", 401, "token_revoked")

    @jwt.needs_fresh_token_loader
    def fresh_token(jwt_header, jwt_payload):
        return error_response("Please sign in again to continue", 401, "fresh_token_required")


def register_frontend(app):
    """Serve the built React app (frontend/dist) from the same origin as /api.

    Unknown non-API paths return index.html so client-side routes work on reload.
    When the build folder is missing (development), nothing is registered.
    """
    dist = Path(app.config["FRONTEND_DIST"])
    if not (dist / "index.html").is_file():
        app.logger.info("Frontend build not found at %s; serving the API only.", dist)
        return
    dist_root = dist.resolve()

    @app.get("/", defaults={"path": ""})
    @app.get("/<path:path>")
    def serve_frontend(path):
        if path == "api" or path.startswith("api/"):
            abort(404)
        if path:
            candidate = (dist_root / path).resolve()
            if candidate.is_file() and dist_root in candidate.parents:
                return send_from_directory(dist_root, str(candidate.relative_to(dist_root)))
        return send_from_directory(dist_root, "index.html")


def create_app(config_overrides=None):
    app = Flask(__name__, instance_relative_config=True)
    app.config.from_object(Config)
    if config_overrides:
        app.config.update(config_overrides)

    Path(app.instance_path).mkdir(parents=True, exist_ok=True)
    Path(app.config["UPLOAD_FOLDER"]).mkdir(parents=True, exist_ok=True)
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)

    db.init_app(app)
    jwt.init_app(app)
    cors.init_app(
        app,
        resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
        supports_credentials=True,
    )

    register_error_handlers(app)
    register_jwt_handlers(app)

    from . import models  # noqa: F401  (register models before create_all)
    from .routes.admin import bp as admin_bp
    from .routes.auth import bp as auth_bp
    from .routes.bookmarks import bp as bookmarks_bp
    from .routes.categories import bp as categories_bp
    from .routes.documents import bp as documents_bp
    from .routes.history import bp as history_bp
    from .routes.notifications import bp as notifications_bp
    from .routes.public import bp as public_bp

    for blueprint in (auth_bp, documents_bp, categories_bp, bookmarks_bp, history_bp, notifications_bp, admin_bp, public_bp):
        app.register_blueprint(blueprint)

    @app.after_request
    def add_security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        return response

    @app.get("/api/health")
    def health():
        return jsonify({"status": "ok", "service": "yoursmedia-api"})

    register_frontend(app)

    with app.app_context():
        db.create_all()

    return app
