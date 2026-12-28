"""API tests for YoursMedia.cloud backend."""
import io
import zipfile

import pytest

from app import create_app
from app.extensions import db
from app.models import ActivityLog, Category, Document, DownloadLog, Notification, User

ADMIN = {"email": "admin@test.com", "password": "Admin@12345", "name": "Test Admin"}
STUDENT = {"email": "student@test.com", "password": "Student@12345", "name": "Test Student"}
PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n"
ALT_PDF_BYTES = b"%PDF-1.4\n% different content\n%%EOF\n"


def make_docx(marker="first"):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr("word/document.xml", f"<w:document>{marker}</w:document>")
    return buffer.getvalue()


@pytest.fixture()
def app(tmp_path):
    application = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path / 'test.db'}",
            "UPLOAD_FOLDER": str(tmp_path / "uploads"),
            "SECRET_KEY": "test-secret-key-for-tests-0123456789abcdef",
            "JWT_SECRET_KEY": "test-jwt-secret-key-for-tests-0123456789abcdef",
            "JWT_COOKIE_SECURE": False,
            "MAX_FILE_SIZE": 2 * 1024 * 1024,
            "MAX_CONTENT_LENGTH": 8 * 1024 * 1024,
            "CORS_ORIGINS": ["http://localhost:3001"],
        }
    )
    with application.app_context():
        admin = User(name=ADMIN["name"], email=ADMIN["email"], role="admin")
        admin.set_password(ADMIN["password"])
        db.session.add(admin)
        db.session.commit()
    yield application


@pytest.fixture()
def client(app):
    return app.test_client()


def login(client, credentials):
    response = client.post("/api/auth/login", json={"email": credentials["email"], "password": credentials["password"]})
    assert response.status_code == 200, response.get_json()
    return response


def login_admin(client):
    return login(client, ADMIN)


def login_student(client, app):
    client.post("/api/auth/register", json={"name": STUDENT["name"], "email": STUDENT["email"], "password": STUDENT["password"]})
    client.post("/api/auth/logout")
    return login(client, STUDENT)


def upload_document(client, title="Algebra Notes", data=None, filename="algebra.pdf", **form):
    payload = {
        "title": title,
        "description": "Complete algebra notes with worked examples for first year students.",
        "status": "published",
        **form,
    }
    payload["file"] = (io.BytesIO(data if data is not None else PDF_BYTES), filename)
    return client.post("/api/documents", data=payload, content_type="multipart/form-data")


def make_category(app, name="Mathematics", parent_id=None):
    with app.app_context():
        category = Category(name=name, slug=name.lower().replace(" ", "-"), parent_id=parent_id)
        db.session.add(category)
        db.session.commit()
        return category.id


# ---------------------------------------------------------------------------
# Health, auth and registration
# ---------------------------------------------------------------------------
def test_health_and_public_overview(client):
    assert client.get("/api/health").get_json()["status"] == "ok"
    overview = client.get("/api/stats/overview")
    assert overview.status_code == 200
    assert set(overview.get_json()) >= {"documents", "downloads", "categories", "students"}


def test_register_login_me_logout_flow(client):
    response = client.post(
        "/api/auth/register",
        json={"name": "Ada Student", "email": "Ada@Example.com", "password": "Passw0rd1", "institution": "Demo University"},
    )
    assert response.status_code == 201
    user = response.get_json()["user"]
    assert user["email"] == "ada@example.com"
    assert user["role"] == "student"
    assert "password" not in user and "password_hash" not in user

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.get_json()["user"]["email"] == "ada@example.com"

    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/auth/me").status_code == 401

    assert client.post("/api/auth/login", json={"email": "ada@example.com", "password": "wrong-password1"}).status_code == 401
    login(client, {"email": "ada@example.com", "password": "Passw0rd1"})
    assert client.get("/api/auth/me").status_code == 200


def test_register_validation(client):
    url = "/api/auth/register"
    assert client.post(url, json={"name": "A", "email": "a@b.com", "password": "Passw0rd1"}).status_code == 422
    assert client.post(url, json={"name": "Valid Name", "email": "not-an-email", "password": "Passw0rd1"}).status_code == 422
    assert client.post(url, json={"name": "Valid Name", "email": "a@b.com", "password": "short"}).status_code == 422
    assert client.post(url, json={"name": "Valid Name", "email": "a@b.com", "password": "onlyletters"}).status_code == 422
    assert client.post(url, json="not-an-object").status_code == 400

    first = client.post(url, json={"name": "Valid Name", "email": "dup@example.com", "password": "Passw0rd1"})
    assert first.status_code == 201
    second = client.post(url, json={"name": "Other Name", "email": "DUP@example.com", "password": "Passw0rd1"})
    assert second.status_code == 409
    assert second.get_json()["error"]["code"] == "email_taken"


def test_profile_update_and_change_password(client):
    login_student(client, None)
    updated = client.patch("/api/auth/me", json={"name": "New Name", "institution": "Another College"})
    assert updated.status_code == 200
    assert updated.get_json()["user"]["institution"] == "Another College"

    wrong = client.post("/api/auth/change-password", json={"current_password": "nope", "new_password": "NewPassw0rd"})
    assert wrong.status_code == 422
    weak = client.post("/api/auth/change-password", json={"current_password": STUDENT["password"], "new_password": "short"})
    assert weak.status_code == 422
    ok = client.post("/api/auth/change-password", json={"current_password": STUDENT["password"], "new_password": "NewPassw0rd"})
    assert ok.status_code == 200
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"email": STUDENT["email"], "password": "NewPassw0rd"}).status_code == 200


# ---------------------------------------------------------------------------
# Authorization
# ---------------------------------------------------------------------------
def test_student_cannot_upload_or_access_admin(client, app):
    login_student(client, app)
    response = upload_document(client, status="published")
    assert response.status_code == 403
    assert client.get("/api/admin/stats").status_code == 403
    assert client.get("/api/admin/documents").status_code == 403
    assert client.get("/api/admin/users").status_code == 403
    assert client.patch("/api/admin/users/1", json={"role": "student"}).status_code == 403
    assert client.get("/api/admin/reports/documents.csv").status_code == 403


def test_anonymous_cannot_download_bookmark_or_use_admin(client, app):
    assert client.post("/api/documents", data={}, content_type="multipart/form-data").status_code == 401
    assert client.get("/api/admin/stats").status_code == 401
    assert client.get("/api/bookmarks").status_code == 401
    assert client.get("/api/collections").status_code == 401
    assert client.get("/api/notifications").status_code == 401
    assert client.get("/api/history/downloads").status_code == 401


# ---------------------------------------------------------------------------
# Uploads and validation
# ---------------------------------------------------------------------------
def test_admin_upload_pdf_and_duplicate_detection(client, app):
    login_admin(client)
    category_id = make_category(app, "Mathematics")

    response = upload_document(client, category_id=category_id, is_featured="true")
    assert response.status_code == 201, response.get_json()
    data = response.get_json()
    doc = data["document"]
    assert doc["file_type"] == "pdf"
    assert doc["status"] == "published"
    assert doc["is_featured"] is True
    assert doc["file_size"] == len(PDF_BYTES)
    assert doc["original_filename"] == "algebra.pdf"
    assert "warnings" in data

    duplicate = upload_document(client, title="Copy of algebra")
    assert duplicate.status_code == 409
    assert duplicate.get_json()["error"]["code"] == "duplicate_document"
    assert duplicate.get_json()["error"]["details"]["duplicate_of"]["id"] == doc["id"]

    allowed = upload_document(client, title="Allowed duplicate", allow_duplicate="1")
    assert allowed.status_code == 201

    with app.app_context():
        assert Document.query.count() == 2


def test_upload_accepts_docx_and_doc_content_checks(client):
    login_admin(client)
    docx = upload_document(client, title="Docx Resource", data=make_docx(), filename="notes.docx")
    assert docx.status_code == 201
    assert docx.get_json()["document"]["file_type"] == "docx"

    rtf_as_doc = upload_document(client, title="Legacy Doc", data=b"{\\rtf1\\ansi test}", filename="legacy.doc")
    assert rtf_as_doc.status_code == 201


def test_upload_rejects_bad_files(client, app):
    login_admin(client)
    assert upload_document(client, filename="script.exe", data=b"MZ....").status_code == 422
    assert upload_document(client, filename="shell.pdf", data=b"<html>not a pdf</html>").status_code == 422
    assert upload_document(client, filename="fake.docx", data=b"PK\x03\x04not a zip").status_code == 422
    assert upload_document(client, filename="evil.pdf", data=b"").status_code == 422
    assert upload_document(client, title="A", filename="short-title.pdf").status_code == 422

    no_file = client.post("/api/documents", data={"title": "No file here"}, content_type="multipart/form-data")
    assert no_file.status_code == 422

    too_big = upload_document(client, title="Big file", data=b"%PDF-" + b"0" * (3 * 1024 * 1024))
    assert too_big.status_code == 422

    text_file = client.post(
        "/api/documents",
        data={"title": "Wrong media", "file": (io.BytesIO(PDF_BYTES), "a.pdf")},
        content_type="multipart/form-data",
    )
    assert text_file.status_code == 201

    with app.app_context():
        assert Document.query.count() == 1


def test_path_traversal_filename_is_neutralised(client, app):
    login_admin(client)
    response = upload_document(client, title="Traversal Try", filename="../../etc/passwd.pdf", data=ALT_PDF_BYTES)
    assert response.status_code == 201
    with app.app_context():
        doc = Document.query.first()
        assert doc.original_filename == "passwd.pdf"
        assert "/" not in doc.stored_filename and ".." not in doc.stored_filename
        import os

        upload_dir = app.config["UPLOAD_FOLDER"]
        assert os.path.isfile(os.path.join(upload_dir, doc.stored_filename))


def test_bulk_upload_reports_results(client, app):
    login_admin(client)
    category_id = make_category(app, "Science")
    files = [
        (io.BytesIO(PDF_BYTES), "first.pdf"),
        (io.BytesIO(PDF_BYTES), "first-copy.pdf"),
        (io.BytesIO(b"not a pdf"), "broken.pdf"),
        (io.BytesIO(make_docx("bulk")), "second.docx"),
    ]
    response = client.post(
        "/api/documents/bulk",
        data={"files": files, "category_id": str(category_id), "status": "pending"},
        content_type="multipart/form-data",
    )
    assert response.status_code == 201, response.get_json()
    body = response.get_json()
    assert body["summary"] == {"uploaded": 2, "duplicate": 1, "failed": 1}
    statuses = [item["status"] for item in body["results"]]
    assert statuses == ["uploaded", "duplicate", "failed", "uploaded"]

    with app.app_context():
        docs = Document.query.all()
        assert len(docs) == 2
        assert all(doc.status == "pending" and doc.category_id == category_id for doc in docs)
        titles = {doc.title for doc in docs}
        assert titles == {"first", "second"}


# ---------------------------------------------------------------------------
# Browsing: search, filters, sort, pagination
# ---------------------------------------------------------------------------
def _seed_library(client, app):
    login_admin(client)
    math_id = make_category(app, "Mathematics")
    cs_id = make_category(app, "Computer Science")
    algebra_id = make_category(app, "Algebra", parent_id=math_id)
    python_id = make_category(app, "Python", parent_id=cs_id)

    upload_document(client, title="Zebra Algebra Basics", data=b"%PDF-1.4 zebra", filename="zebra.pdf", category_id=algebra_id)
    upload_document(client, title="Alpha Calculus Notes", data=b"%PDF-1.4 alpha", filename="alpha.pdf", category_id=math_id)
    upload_document(client, title="Python Lab Manual", data=make_docx("python"), filename="python.docx", category_id=python_id)
    upload_document(client, title="Legacy Word Guide", data=b"{\\rtf1 legacy}", filename="legacy.doc", category_id=cs_id)
    upload_document(client, title="Hidden Draft Notes", data=b"%PDF-1.4 hidden", filename="hidden.pdf", category_id=math_id, status="draft")
    upload_document(client, title="Waiting Review Notes", data=b"%PDF-1.4 waiting", filename="waiting.pdf", category_id=math_id, status="pending")

    with app.app_context():
        docs = {doc.title: doc for doc in Document.query.all()}
        docs["Python Lab Manual"].download_count = 30
        docs["Alpha Calculus Notes"].download_count = 5
        docs["Legacy Word Guide"].is_featured = True
        db.session.commit()
    client.post("/api/auth/logout")


def test_search_filters_sort_and_pagination(client, app):
    _seed_library(client, app)

    # Only published documents are public.
    all_docs = client.get("/api/documents?per_page=48").get_json()
    assert all_docs["pagination"]["total"] == 4
    assert {item["title"] for item in all_docs["items"]} == {
        "Zebra Algebra Basics",
        "Alpha Calculus Notes",
        "Python Lab Manual",
        "Legacy Word Guide",
    }

    # Search by keyword, title and category name.
    assert [d["title"] for d in client.get("/api/documents?q=zebra").get_json()["items"]] == ["Zebra Algebra Basics"]
    math_hits = client.get("/api/documents?q=math").get_json()["items"]
    assert [d["title"] for d in math_hits] == ["Alpha Calculus Notes"]  # category name match
    assert len(client.get("/api/documents?q=mathematics").get_json()["items"]) == 1
    assert len(client.get("/api/documents?q=worked").get_json()["items"]) >= 2  # description keyword match
    assert client.get("/api/documents?q=zzzznotfound").get_json()["pagination"]["total"] == 0

    # Parent category includes subcategories.
    with app.app_context():
        math = Category.query.filter_by(name="Mathematics").first().id
    items = client.get(f"/api/documents?category={math}").get_json()["items"]
    assert {d["title"] for d in items} == {"Zebra Algebra Basics", "Alpha Calculus Notes"}

    # Format filter (multiple values).
    items = client.get("/api/documents?format=pdf").get_json()["items"]
    assert {d["file_type"] for d in items} == {"pdf"}
    items = client.get("/api/documents?format=doc,docx").get_json()["items"]
    assert {d["file_type"] for d in items} == {"doc", "docx"}

    # Date filter.
    future = client.get("/api/documents?date_from=2999-01-01").get_json()
    assert future["pagination"]["total"] == 0
    bad_date = client.get("/api/documents?date_from=28-12-2026")
    assert bad_date.status_code == 422

    # Featured filter.
    items = client.get("/api/documents?featured=1").get_json()["items"]
    assert [d["title"] for d in items] == ["Legacy Word Guide"]

    # Sorting.
    popular = client.get("/api/documents?sort=popular").get_json()["items"]
    assert popular[0]["title"] == "Python Lab Manual"
    titled = client.get("/api/documents?sort=title").get_json()["items"]
    assert [d["title"] for d in titled] == sorted(d["title"] for d in titled)
    oldest = client.get("/api/documents?sort=oldest").get_json()["items"]
    newest = client.get("/api/documents?sort=latest").get_json()["items"]
    assert oldest[0]["id"] == newest[-1]["id"]
    trending = client.get("/api/documents?sort=trending").get_json()["items"]
    assert len(trending) == 4

    # Pagination.
    page1 = client.get("/api/documents?per_page=2&page=1&sort=title").get_json()
    page2 = client.get("/api/documents?per_page=2&page=2&sort=title").get_json()
    assert page1["pagination"] == {"page": 1, "per_page": 2, "total": 4, "pages": 2}
    assert len(page1["items"]) == 2 and len(page2["items"]) == 2
    assert page1["items"][0]["id"] != page2["items"][0]["id"]
    assert client.get("/api/documents?page=0").status_code == 422
    assert client.get("/api/documents?per_page=500").status_code == 422

    # Unknown category gives an empty list, not an error.
    assert client.get("/api/documents?category=does-not-exist").get_json()["pagination"]["total"] == 0

    # Unknown sort falls back to latest.
    assert client.get("/api/documents?sort=weird").status_code == 200

    # Draft / pending stay hidden from the public: a status filter is ignored for non-admins.
    for status in ("draft", "pending", "all"):
        leak = client.get(f"/api/documents?status={status}").get_json()
        assert leak["pagination"]["total"] == 4
        assert {item["status"] for item in leak["items"]} == {"published"}
    client.post("/api/auth/register", json={"name": "Curious Student", "email": "curious@test.com", "password": "Passw0rd1"})
    for status in ("draft", "pending"):
        leak = client.get(f"/api/documents?status={status}").get_json()
        assert leak["pagination"]["total"] == 4
        assert {item["status"] for item in leak["items"]} == {"published"}
    client.post("/api/auth/logout")

    # Featured, recent and trending endpoints.
    assert len(client.get("/api/documents/featured").get_json()["items"]) == 1
    assert len(client.get("/api/documents/recent?limit=2").get_json()["items"]) == 2
    assert len(client.get("/api/documents/trending?limit=3").get_json()["items"]) == 3


def test_document_detail_related_and_visibility(client, app):
    _seed_library(client, app)
    with app.app_context():
        docs = {doc.title: doc for doc in Document.query.all()}
        calc_id = docs["Alpha Calculus Notes"].id
        draft_id = docs["Hidden Draft Notes"].id
        pending_id = docs["Waiting Review Notes"].id

    anon = app.test_client()
    detail = anon.get(f"/api/documents/{calc_id}")
    assert detail.status_code == 200
    body = detail.get_json()
    assert body["document"]["title"] == "Alpha Calculus Notes"
    assert body["related"][0]["title"] == "Zebra Algebra Basics"  # same subject group first
    assert len(body["related"]) <= 4

    with app.app_context():
        assert db.session.get(Document, calc_id).view_count == 1
    anon.get(f"/api/documents/{calc_id}")
    with app.app_context():
        assert db.session.get(Document, calc_id).view_count == 2

    assert anon.get(f"/api/documents/{draft_id}").status_code == 404
    assert anon.get(f"/api/documents/{pending_id}").status_code == 404
    assert anon.get("/api/documents/99999").status_code == 404

    # Admin sees unpublished documents in list and detail.
    login_admin(client)
    listed = client.get("/api/admin/documents?status=draft").get_json()
    assert listed["pagination"]["total"] == 1
    assert listed["items"][0]["title"] == "Hidden Draft Notes"
    assert client.get(f"/api/documents/{draft_id}").status_code == 200
    assert client.get(f"/api/admin/documents/{draft_id}").get_json()["document"]["status"] == "draft"
    all_admin = client.get("/api/admin/documents?status=all&per_page=50").get_json()
    assert all_admin["pagination"]["total"] == 6
    filtered = client.get("/api/admin/documents?q=python&format=docx").get_json()
    assert [d["title"] for d in filtered["items"]] == ["Python Lab Manual"]


# ---------------------------------------------------------------------------
# Preview, download and history
# ---------------------------------------------------------------------------
def test_preview_download_and_history(client, app):
    login_admin(client)
    created = upload_document(client, title="Preview Test").get_json()["document"]
    doc_id = created["id"]
    client.post("/api/auth/logout")

    anon = app.test_client()
    preview = anon.get(f"/api/documents/{doc_id}/preview")
    assert preview.status_code == 200
    assert preview.mimetype == "application/pdf"
    assert preview.data == PDF_BYTES
    assert "inline" in preview.headers["Content-Disposition"]
    assert preview.headers["X-Content-Type-Options"] == "nosniff"

    # Download requires a signed-in user.
    assert anon.get(f"/api/documents/{doc_id}/download").status_code == 401

    login_student(client, app)
    download = client.get(f"/api/documents/{doc_id}/download")
    assert download.status_code == 200
    assert download.data == PDF_BYTES
    assert "attachment" in download.headers["Content-Disposition"]
    assert "algebra.pdf" in download.headers["Content-Disposition"]

    with app.app_context():
        assert db.session.get(Document, doc_id).download_count == 1
        log = DownloadLog.query.filter_by(document_id=doc_id).first()
        assert log is not None and log.user_email == STUDENT["email"]

    history = client.get("/api/history/downloads").get_json()
    assert history["pagination"]["total"] == 1
    assert history["items"][0]["document_id"] == doc_id

    # Detail view adds to recently viewed.
    client.get(f"/api/documents/{doc_id}")
    recent = client.get("/api/history/recent").get_json()["items"]
    assert recent[0]["id"] == doc_id
    assert recent[0]["viewed_at"]

    # A student cannot preview an unpublished document.
    login_admin(client)
    draft_id = upload_document(client, title="Secret Draft", data=ALT_PDF_BYTES, status="draft").get_json()["document"]["id"]
    client.post("/api/auth/logout")
    login(client, STUDENT)
    assert client.get(f"/api/documents/{draft_id}/preview").status_code == 404
    assert client.get(f"/api/documents/{draft_id}/download").status_code == 404


# ---------------------------------------------------------------------------
# Bookmarks, collections
# ---------------------------------------------------------------------------
def test_bookmarks_and_collections(client, app):
    login_admin(client)
    doc1 = upload_document(client, title="Bookmark One").get_json()["document"]
    doc2 = upload_document(client, title="Bookmark Two", data=ALT_PDF_BYTES).get_json()["document"]
    client.post("/api/auth/logout")
    login_student(client, app)

    added = client.post("/api/bookmarks", json={"document_id": doc1["id"]})
    assert added.status_code == 200 and added.get_json()["bookmarked"] is True
    assert client.post("/api/bookmarks", json={"document_id": doc1["id"]}).status_code == 200  # idempotent
    assert client.post("/api/bookmarks", json={"document_id": 99999}).status_code == 404
    assert client.post("/api/bookmarks", json={}).status_code == 422

    listed = client.get("/api/bookmarks").get_json()
    assert listed["pagination"]["total"] == 1
    assert listed["items"][0]["id"] == doc1["id"] and listed["items"][0]["is_bookmarked"] is True
    assert client.get(f"/api/documents/{doc1['id']}").get_json()["is_bookmarked"] is True

    removed = client.delete(f"/api/bookmarks/{doc1['id']}")
    assert removed.status_code == 200 and removed.get_json()["bookmarked"] is False
    assert client.get("/api/bookmarks").get_json()["pagination"]["total"] == 0

    # Collections
    created = client.post("/api/collections", json={"name": "Exam Revision", "description": "For finals"})
    assert created.status_code == 201
    collection = created.get_json()["collection"]
    assert client.post("/api/collections", json={"name": "Exam Revision"}).status_code == 409
    assert client.post("/api/collections", json={"name": "x"}).status_code == 422

    added_item = client.post(f"/api/collections/{collection['id']}/documents", json={"document_id": doc1["id"]})
    assert added_item.status_code == 200
    assert client.post(f"/api/collections/{collection['id']}/documents", json={"document_id": doc1["id"]}).status_code == 200
    client.post(f"/api/collections/{collection['id']}/documents", json={"document_id": doc2["id"]})

    listed_collections = client.get("/api/collections").get_json()["collections"]
    assert listed_collections[0]["document_count"] == 2

    detail = client.get(f"/api/collections/{collection['id']}").get_json()
    assert {item["id"] for item in detail["items"]} == {doc1["id"], doc2["id"]}

    renamed = client.put(f"/api/collections/{collection['id']}", json={"name": "Finals Pack"}).get_json()
    assert renamed["collection"]["name"] == "Finals Pack"

    assert client.delete(f"/api/collections/{collection['id']}/documents/{doc1['id']}").status_code == 200
    assert client.get(f"/api/collections/{collection['id']}").get_json()["collection"]["document_count"] == 1

    # Another user cannot read this collection.
    other = app.test_client()
    other.post("/api/auth/register", json={"name": "Other Person", "email": "other@test.com", "password": "Passw0rd1"})
    assert other.get(f"/api/collections/{collection['id']}").status_code == 404
    assert other.delete(f"/api/collections/{collection['id']}").status_code == 404

    assert client.delete(f"/api/collections/{collection['id']}").status_code == 200
    assert client.get("/api/collections").get_json()["collections"] == []


# ---------------------------------------------------------------------------
# Admin document lifecycle
# ---------------------------------------------------------------------------
def test_update_publish_feature_and_approval_workflow(client, app):
    login_admin(client)
    category_id = make_category(app, "Mathematics")
    created = upload_document(client, title="Workflow Resource", status="pending", category_id=category_id).get_json()["document"]
    doc_id = created["id"]

    client.post("/api/auth/logout")
    login_student(client, app)
    assert client.get(f"/api/documents/{doc_id}").status_code == 404
    client.post("/api/auth/logout")

    login_admin(client)
    pending = client.get("/api/admin/documents?status=pending").get_json()
    assert [d["id"] for d in pending["items"]] == [doc_id]

    approved = client.post(f"/api/documents/{doc_id}/approve")
    assert approved.status_code == 200
    assert approved.get_json()["document"]["status"] == "published"

    with app.app_context():
        student = User.query.filter_by(email=STUDENT["email"]).first()
        admin_user = User.query.filter_by(email=ADMIN["email"]).first()
        notes = Notification.query.filter_by(document_id=doc_id).all()
        assert {n.user_id for n in notes} == {student.id, admin_user.id}
        log = ActivityLog.query.filter_by(action="document.approve", entity_id=doc_id).first()
        assert log is not None

    updated = client.put(
        f"/api/documents/{doc_id}",
        json={"title": "Workflow Resource v2", "description": "An updated description for the resource library.", "is_featured": True, "category_id": None},
    )
    assert updated.status_code == 200
    body = updated.get_json()["document"]
    assert body["title"] == "Workflow Resource v2"
    assert body["is_featured"] is True and body["category_id"] is None

    bad = client.put(f"/api/documents/{doc_id}", json={"status": "unknown"})
    assert bad.status_code == 422
    bad = client.put(f"/api/documents/{doc_id}", json={"category_id": 9999})
    assert bad.status_code == 422
    bad = client.put(f"/api/documents/{doc_id}", json={"title": ""})
    assert bad.status_code == 422

    featurised = client.post(f"/api/documents/{doc_id}/feature", json={"featured": False})
    assert featurised.get_json()["document"]["is_featured"] is False
    toggled = client.post(f"/api/documents/{doc_id}/feature", json={})
    assert toggled.get_json()["document"]["is_featured"] is True

    unpublished = client.post(f"/api/documents/{doc_id}/unpublish")
    assert unpublished.get_json()["document"]["status"] == "draft"
    published = client.post(f"/api/documents/{doc_id}/publish")
    assert published.get_json()["document"]["status"] == "published"
    assert client.post(f"/api/documents/{doc_id}/publish").status_code == 200

    # Reject flow.
    second = upload_document(client, title="Second Pending", data=ALT_PDF_BYTES, status="pending").get_json()["document"]
    rejected = client.post(f"/api/documents/{second['id']}/reject", json={"reason": "Needs a better description"})
    assert rejected.status_code == 200
    assert rejected.get_json()["document"]["status"] == "draft"
    with app.app_context():
        log = ActivityLog.query.filter_by(action="document.reject", entity_id=second["id"]).first()
        assert "Needs a better description" in log.details


def test_version_management(client, app):
    login_admin(client)
    created = upload_document(client, title="Versioned Notes").get_json()["document"]
    doc_id = created["id"]

    same = client.post(
        f"/api/documents/{doc_id}/versions",
        data={"file": (io.BytesIO(PDF_BYTES), "again.pdf"), "changelog": "same file"},
        content_type="multipart/form-data",
    )
    assert same.status_code == 422
    assert same.get_json()["error"]["code"] == "duplicate_version"

    new_file = b"%PDF-1.4\n% version two content\n%%EOF\n"
    response = client.post(
        f"/api/documents/{doc_id}/versions",
        data={"file": (io.BytesIO(new_file), "notes-v2.pdf"), "changelog": "Fixed typo in chapter 2"},
        content_type="multipart/form-data",
    )
    assert response.status_code == 201, response.get_json()
    body = response.get_json()
    assert body["document"]["version"] == 2
    assert body["document"]["original_filename"] == "notes-v2.pdf"
    assert len(body["versions"]) == 2
    assert [v["is_current"] for v in body["versions"]] == [True, False]

    listed = client.get(f"/api/documents/{doc_id}/versions").get_json()
    assert listed["current_version"] == 2
    assert listed["versions"][0]["changelog"] == "Fixed typo in chapter 2"

    # Preview serves the new version content.
    preview = client.get(f"/api/documents/{doc_id}/preview")
    assert preview.data == new_file

    login_student(client, app)
    assert client.get(f"/api/documents/{doc_id}/versions").status_code == 403


def test_delete_document_cleans_files_and_relations(client, app):
    import os

    login_admin(client)
    created = upload_document(client, title="Delete Me").get_json()["document"]
    doc_id = created["id"]
    client.post(f"/api/documents/{doc_id}/versions", data={"file": (io.BytesIO(ALT_PDF_BYTES), "v2.pdf")}, content_type="multipart/form-data")

    upload_dir = app.config["UPLOAD_FOLDER"]
    with app.app_context():
        doc = db.session.get(Document, doc_id)
        stored_names = {doc.stored_filename} | {v.stored_filename for v in doc.versions}
        assert all(os.path.isfile(os.path.join(upload_dir, name)) for name in stored_names)
        admin_id = User.query.filter_by(email=ADMIN["email"]).first().id
        db.session.add(DownloadLog(document_id=doc_id, document_title=doc.title, user_id=admin_id, user_email=ADMIN["email"]))
        db.session.commit()

    client.post("/api/bookmarks", json={"document_id": doc_id})
    response = client.delete(f"/api/documents/{doc_id}")
    assert response.status_code == 200

    with app.app_context():
        assert db.session.get(Document, doc_id) is None
        assert not any(os.path.isfile(os.path.join(upload_dir, name)) for name in stored_names)
        remaining_log = DownloadLog.query.filter_by(document_title="Delete Me").first()
        assert remaining_log is not None and remaining_log.document_id is None
    assert client.delete(f"/api/documents/{doc_id}").status_code == 404


# ---------------------------------------------------------------------------
# Categories
# ---------------------------------------------------------------------------
def test_category_management_and_guards(client, app):
    login_admin(client)
    parent = client.post("/api/categories", json={"name": "Mathematics", "description": "Maths topics"})
    assert parent.status_code == 201
    parent_id = parent.get_json()["category"]["id"]
    assert client.post("/api/categories", json={"name": "Mathematics"}).status_code == 409

    child = client.post("/api/categories", json={"name": "Algebra", "parent_id": parent_id})
    assert child.status_code == 201
    child_id = child.get_json()["category"]["id"]
    assert child.get_json()["category"]["parent_id"] == parent_id

    # Only one level of nesting.
    deep = client.post("/api/categories", json={"name": "Too Deep", "parent_id": child_id})
    assert deep.status_code == 422
    assert client.post("/api/categories", json={"name": "Orphan", "parent_id": 9999}).status_code == 422
    assert client.post("/api/categories", json={"name": "x"}).status_code == 422

    tree = client.get("/api/categories").get_json()["categories"]
    assert len(tree) == 1 and tree[0]["name"] == "Mathematics"
    assert [c["name"] for c in tree[0]["children"]] == ["Algebra"]

    upload_document(client, title="Algebra Doc", category_id=child_id)
    assert client.delete(f"/api/categories/{child_id}").status_code == 409  # has documents
    assert client.delete(f"/api/categories/{parent_id}").status_code == 409  # has children

    renamed = client.put(f"/api/categories/{child_id}", json={"name": "Linear Algebra"})
    assert renamed.status_code == 200
    assert renamed.get_json()["category"]["slug"] == "linear-algebra"
    # A parent with children cannot become a subcategory; a category cannot parent itself.
    assert client.put(f"/api/categories/{parent_id}", json={"parent_id": child_id}).status_code == 409
    assert client.put(f"/api/categories/{child_id}", json={"parent_id": child_id}).status_code == 422

    with app.app_context():
        doc = Document.query.first()
        doc.category_id = None
        db.session.commit()
    assert client.delete(f"/api/categories/{child_id}").status_code == 200
    assert client.delete(f"/api/categories/{parent_id}").status_code == 200
    assert client.get("/api/categories").get_json()["categories"] == []
    assert client.delete("/api/categories/9999").status_code == 404


# ---------------------------------------------------------------------------
# Admin: users, stats, activity, reports
# ---------------------------------------------------------------------------
def test_user_management_and_guards(client, app):
    login_admin(client)
    client.post("/api/auth/logout")
    login_student(client, app)
    client.post("/api/auth/logout")
    login_admin(client)

    with app.app_context():
        admin_id = User.query.filter_by(email=ADMIN["email"]).first().id
        student_id = User.query.filter_by(email=STUDENT["email"]).first().id

    listed = client.get("/api/admin/users").get_json()
    assert listed["pagination"]["total"] == 2
    assert [u["email"] for u in client.get("/api/admin/users?q=student").get_json()["items"]] == [STUDENT["email"]]
    assert len(client.get("/api/admin/users?role=admin").get_json()["items"]) == 1

    # Self-protection and last-admin protection.
    assert client.patch(f"/api/admin/users/{admin_id}", json={"role": "student"}).status_code == 400
    assert client.patch(f"/api/admin/users/{admin_id}", json={"is_active": False}).status_code == 400
    assert client.patch("/api/admin/users/9999", json={"role": "admin"}).status_code == 404
    assert client.patch(f"/api/admin/users/{student_id}", json={"role": "superuser"}).status_code == 422

    promoted = client.patch(f"/api/admin/users/{student_id}", json={"role": "admin"})
    assert promoted.status_code == 200 and promoted.get_json()["user"]["role"] == "admin"

    # Promote then demote the second admin: allowed because another active admin exists.
    demoted = client.patch(f"/api/admin/users/{student_id}", json={"role": "student"})
    assert demoted.status_code == 200

    # Deactivated users cannot sign in and lose access with an existing session.
    other = app.test_client()
    other.post("/api/auth/register", json={"name": "Blocked User", "email": "blocked@test.com", "password": "Passw0rd1"})
    with app.app_context():
        blocked_id = User.query.filter_by(email="blocked@test.com").first().id
    deactivated = client.patch(f"/api/admin/users/{blocked_id}", json={"is_active": False})
    assert deactivated.status_code == 200 and deactivated.get_json()["user"]["is_active"] is False
    assert other.get("/api/auth/me").status_code == 403
    other.post("/api/auth/logout")
    denied = other.post("/api/auth/login", json={"email": "blocked@test.com", "password": "Passw0rd1"})
    assert denied.status_code == 403 and denied.get_json()["error"]["code"] == "account_disabled"

    reactivated = client.patch(f"/api/admin/users/{blocked_id}", json={"is_active": True})
    assert reactivated.status_code == 200
    login(other, {"email": "blocked@test.com", "password": "Passw0rd1"})

    with app.app_context():
        actions = {log.action for log in ActivityLog.query.all()}
        assert {"user.role_update", "user.deactivate", "user.activate"} <= actions


def test_admin_stats_activity_and_reports(client, app):
    _seed_library(client, app)
    login_admin(client)
    client.post("/api/auth/logout")
    login(client, STUDENT) if False else None
    anon = app.test_client()
    anon.post("/api/auth/register", json={"name": "Stats Student", "email": "stats@test.com", "password": "Passw0rd1"})
    with app.app_context():
        doc_id = Document.query.filter_by(title="Python Lab Manual").first().id
    assert anon.get(f"/api/documents/{doc_id}/download").status_code == 200
    anon.post("/api/bookmarks", json={"document_id": doc_id})
    anon.post("/api/auth/logout")

    login_admin(client)
    stats = client.get("/api/admin/stats")
    assert stats.status_code == 200
    totals = stats.get_json()["totals"]
    assert totals["documents"] == 6
    assert totals["published"] == 4 and totals["draft"] == 1 and totals["pending"] == 1
    assert totals["downloads"] == 1
    assert totals["users"] == 2 and totals["students"] == 1 and totals["admins"] == 1
    assert totals["bookmarks"] == 1
    assert totals["storage_bytes"] > 0
    body = stats.get_json()
    assert len(body["downloads_by_day"]) == 14
    assert sum(day["count"] for day in body["downloads_by_day"]) == 1
    assert sum(item["count"] for item in body["documents_by_format"]) == 6
    assert sum(item["count"] for item in body["documents_by_category"]) == 6
    assert body["top_documents"][0]["title"] == "Python Lab Manual"
    assert body["recent_activity"]

    activity = client.get("/api/admin/activity").get_json()
    assert activity["pagination"]["total"] >= 6
    assert activity["items"][0]["user"]["email"] == ADMIN["email"]
    uploads_only = client.get("/api/admin/activity?action=document.upload").get_json()
    assert uploads_only["pagination"]["total"] == 6

    docs_csv = client.get("/api/admin/reports/documents.csv")
    assert docs_csv.status_code == 200
    assert docs_csv.mimetype.startswith("text/csv")
    assert "attachment" in docs_csv.headers["Content-Disposition"]
    lines = docs_csv.data.decode("utf-8-sig").strip().splitlines()
    assert lines[0].startswith("id,title,category,format")
    assert len(lines) == 7

    downloads_csv = client.get("/api/admin/reports/downloads.csv?date_from=2000-01-01&date_to=2999-01-01")
    assert downloads_csv.status_code == 200
    download_lines = downloads_csv.data.decode("utf-8-sig").strip().splitlines()
    assert download_lines[0] == "id,document_id,document_title,user_email,downloaded_at,ip_address"
    assert len(download_lines) == 2
    assert "stats@test.com" in download_lines[1]
    assert client.get("/api/admin/reports/downloads.csv?date_from=bad").status_code == 422
    # Formula injection is neutralised in CSV output.
    upload_document(client, title="=HYPERLINK(\"http://evil.test\")", data=b"%PDF-1.4 formula", filename="formula.pdf")
    csv_after = client.get("/api/admin/reports/documents.csv").data.decode("utf-8-sig")
    assert "'=HYPERLINK" in csv_after


# ---------------------------------------------------------------------------
# Notifications
# ---------------------------------------------------------------------------
def test_notifications(client, app):
    login_student(client, app)
    client.post("/api/auth/logout")
    login_admin(client)
    upload_document(client, title="Notify Me")
    client.post("/api/auth/logout")
    login(client, STUDENT)

    listed = client.get("/api/notifications").get_json()
    assert listed["unread"] == 1
    notification = listed["items"][0]
    assert notification["title"] == "New resource: Notify Me"
    assert notification["link"].startswith("/documents/")
    assert client.get("/api/notifications/unread-count").get_json()["unread"] == 1

    # A student cannot mark another user's notification as read.
    with app.app_context():
        admin_note = Notification.query.filter(Notification.user_id != User.query.filter_by(email=STUDENT["email"]).first().id).first()
    assert client.post(f"/api/notifications/{admin_note.id}/read").status_code == 404

    assert client.post(f"/api/notifications/{notification['id']}/read").status_code == 200
    assert client.get("/api/notifications/unread-count").get_json()["unread"] == 0

    client.post("/api/auth/logout")
    login_admin(client)
    upload_document(client, title="Second Notice", data=ALT_PDF_BYTES)
    client.post("/api/auth/logout")
    login(client, STUDENT)
    assert client.get("/api/notifications/unread-count").get_json()["unread"] == 1
    assert client.post("/api/notifications/read-all").status_code == 200
    assert client.get("/api/notifications/unread-count").get_json()["unread"] == 0


# ---------------------------------------------------------------------------
# Misc: errors and headers
# ---------------------------------------------------------------------------
def test_json_404_and_security_headers(client):
    response = client.get("/api/does-not-exist")
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "not_found"
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "SAMEORIGIN"

    method = client.delete("/api/health")
    assert method.status_code == 405
    assert method.get_json()["error"]["code"] == "method_not_allowed"
