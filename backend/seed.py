"""Seed the database with an admin, a demo student, categories and sample resources.

Usage (from the backend folder):
    python seed.py

The seed is safe to run again: existing records are kept.
Admin and student passwords come from backend/.env (SEED_* variables).
"""
import io
import os
import random
import uuid
import zipfile
from datetime import timedelta
from xml.sax.saxutils import escape as xml_escape

from app import create_app
from app.extensions import db
from app.models import (
    Category,
    Document,
    DocumentVersion,
    DocumentView,
    DownloadLog,
    Notification,
    User,
    utcnow,
)
from app.utils import slugify, unique_slug

app = create_app()

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SEED_UPLOADS = os.path.join(BASE_DIR, "seed_assets")


# ---------------------------------------------------------------------------
# Minimal valid PDF / DOCX generators (no extra dependencies)
# ---------------------------------------------------------------------------
def _wrap(text, width):
    words = text.split()
    lines, line = [], ""
    for word in words:
        if len(line) + len(word) + 1 > width:
            lines.append(line)
            line = word
        else:
            line = (line + " " + word).strip()
    if line:
        lines.append(line)
    return lines


def make_pdf(title, paragraphs):
    def esc(text):
        return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    lines = [(title, 18)]
    for paragraph in paragraphs:
        lines.append(("", 6))
        for chunk in _wrap(paragraph, 92):
            lines.append((chunk, 11))

    content = "BT\n"
    y = 800
    for text, size in lines:
        if y < 50:
            break
        if text:
            content += f"/F1 {size} Tf 1 0 0 1 50 {y} Tm ({esc(text)}) Tj\n"
        y -= size + 7
    content += "ET\n"

    objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        f"<< /Length {len(content.encode('latin-1'))} >>\nstream\n{content}endstream",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = "%PDF-1.4\n"
    offsets = []
    for index, obj in enumerate(objects, start=1):
        offsets.append(len(out.encode("latin-1")))
        out += f"{index} 0 obj\n{obj}\nendobj\n"
    xref_pos = len(out.encode("latin-1"))
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n"
    for offset in offsets:
        out += f"{offset:010d} 00000 n \n"
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n"
    return out.encode("latin-1")


def make_docx(title, paragraphs):
    body = (
        '<w:p><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr>'
        f'<w:t xml:space="preserve">{xml_escape(title)}</w:t></w:r></w:p>'
    )
    for paragraph in paragraphs:
        body += f'<w:p><w:r><w:t xml:space="preserve">{xml_escape(paragraph)}</w:t></w:r></w:p>'
    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{body}<w:sectPr/></w:body></w:document>"
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
        'Target="word/document.xml"/></Relationships>'
    )
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", content_types)
        archive.writestr("_rels/.rels", rels)
        archive.writestr("word/document.xml", document_xml)
    return buffer.getvalue()


# ---------------------------------------------------------------------------
# Seed content
# ---------------------------------------------------------------------------
CATEGORY_TREE = [
    ("Mathematics", "Numbers, proofs and problem solving.", ["Algebra", "Calculus", "Statistics"]),
    ("Computer Science", "Programming, data and systems.", ["Programming", "Databases", "Web Development"]),
    ("Science", "Physics, chemistry and biology.", ["Physics", "Chemistry", "Biology"]),
    ("Language & Literature", "Writing, reading and literary analysis.", ["Academic Writing"]),
    ("Business & Economics", "Management, finance and markets.", ["Economics", "Accounting"]),
    ("Exam Preparation", "Revision packs and past paper guides.", []),
]

SEED_DOCUMENTS = [
    {
        "title": "Linear Algebra: Matrices and Determinants",
        "description": "A clear introduction to matrices, determinants and systems of linear equations with worked examples and practice questions for first year students.",
        "category": "Algebra",
        "format": "pdf",
        "featured": True,
        "downloads": 48,
        "days_ago": 12,
    },
    {
        "title": "Calculus I - Limits and Derivatives",
        "description": "Step by step notes on limits, continuity and differentiation rules. Includes common exam questions and full solutions.",
        "category": "Calculus",
        "format": "pdf",
        "featured": True,
        "downloads": 64,
        "days_ago": 9,
    },
    {
        "title": "Probability and Statistics Formula Sheet",
        "description": "A compact revision sheet with probability rules, distributions, confidence intervals and hypothesis testing steps.",
        "category": "Statistics",
        "format": "pdf",
        "featured": False,
        "downloads": 39,
        "days_ago": 6,
    },
    {
        "title": "Python Programming Lab Manual",
        "description": "Ten guided lab exercises that cover variables, loops, functions, file handling and small projects for beginners.",
        "category": "Programming",
        "format": "docx",
        "featured": True,
        "downloads": 57,
        "days_ago": 8,
    },
    {
        "title": "Database Design: Normalization to Third Normal Form",
        "description": "Learn how to design relational tables and normalize them to 1NF, 2NF and 3NF with a student records case study.",
        "category": "Databases",
        "format": "pdf",
        "featured": False,
        "downloads": 31,
        "days_ago": 5,
    },
    {
        "title": "Responsive Web Design Project Checklist",
        "description": "A practical checklist for building accessible, mobile friendly pages with semantic HTML and modern CSS layout.",
        "category": "Web Development",
        "format": "docx",
        "featured": False,
        "downloads": 22,
        "days_ago": 3,
    },
    {
        "title": "Physics: Newton's Laws of Motion Notes",
        "description": "Concise notes with diagrams described in words, example problems and answers on force, mass, acceleration and momentum.",
        "category": "Physics",
        "format": "pdf",
        "featured": False,
        "downloads": 27,
        "days_ago": 7,
    },
    {
        "title": "Organic Chemistry Reaction Summary",
        "description": "Key reaction types, functional groups and mechanism tips for second year organic chemistry revision.",
        "category": "Chemistry",
        "format": "doc",
        "featured": False,
        "downloads": 18,
        "days_ago": 4,
    },
    {
        "title": "Cell Biology Revision Notes",
        "description": "A structured summary of cell structure, transport, division and energy processes with key terms highlighted.",
        "category": "Biology",
        "format": "pdf",
        "featured": False,
        "downloads": 15,
        "days_ago": 2,
    },
    {
        "title": "Academic Essay Writing Guide",
        "description": "How to plan, structure and reference an academic essay. Includes paragraph templates and a proofreading checklist.",
        "category": "Academic Writing",
        "format": "docx",
        "featured": True,
        "downloads": 44,
        "days_ago": 10,
    },
    {
        "title": "Microeconomics: Demand and Supply Workbook",
        "description": "Practice workbook with market equilibrium problems, elasticity exercises and short answer questions.",
        "category": "Economics",
        "format": "pdf",
        "featured": False,
        "downloads": 20,
        "days_ago": 1,
    },
    {
        "title": "Final Exam Revision Timetable and Study Plan",
        "description": "A simple weekly study planner with active recall techniques to prepare for end of semester examinations.",
        "category": "Exam Preparation",
        "format": "doc",
        "featured": False,
        "downloads": 12,
        "days_ago": 0,
    },
]

SAMPLE_PARAGRAPHS = [
    "This resource was prepared for students at YoursMedia.cloud. Read each section carefully and try the practice questions before checking the answers.",
    "Summary: define the key terms, study the worked examples, then complete the review questions at the end of the section.",
    "Tip: download the file, print it or keep it offline so you can revise without an internet connection. If you find an error, tell the portal administrator.",
]


# ---------------------------------------------------------------------------
# Seed logic
# ---------------------------------------------------------------------------
def _store_seed_file(filename, data):
    from flask import current_app

    ext = filename.rsplit(".", 1)[-1].lower()
    stored = f"{uuid.uuid4().hex}.{ext}"
    folder = current_app.config["UPLOAD_FOLDER"]
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, stored), "wb") as handle:
        handle.write(data)
    import hashlib

    return {
        "stored_filename": stored,
        "original_filename": filename,
        "file_type": ext,
        "file_size": len(data),
        "checksum": hashlib.sha256(data).hexdigest(),
    }


def _get_or_create_user(name, email, password, role, institution=""):
    user = User.query.filter_by(email=email.lower()).first()
    if user:
        return user, False
    user = User(name=name, email=email.lower(), role=role, institution=institution)
    user.set_password(password)
    db.session.add(user)
    db.session.flush()
    return user, True


def run_seed():
    admin_email = os.getenv("SEED_ADMIN_EMAIL", "admin@yoursmedia.cloud")
    admin_password = os.getenv("SEED_ADMIN_PASSWORD", "Admin@12345")
    student_email = os.getenv("SEED_STUDENT_EMAIL", "student@yoursmedia.cloud")
    student_password = os.getenv("SEED_STUDENT_PASSWORD", "Student@12345")

    admin, admin_created = _get_or_create_user(
        os.getenv("SEED_ADMIN_NAME", "Portal Administrator"), admin_email, admin_password, "admin", "YoursMedia.cloud"
    )
    student, student_created = _get_or_create_user(
        os.getenv("SEED_STUDENT_NAME", "Demo Student"), student_email, student_password, "student", "Demo University"
    )
    db.session.flush()

    categories = {}
    created_categories = 0
    for parent_name, description, children in CATEGORY_TREE:
        parent = Category.query.filter_by(name=parent_name, parent_id=None).first()
        if parent is None:
            parent = Category(name=parent_name, slug=unique_slug(Category, slugify(parent_name)), description=description)
            db.session.add(parent)
            db.session.flush()
            created_categories += 1
        categories[parent_name] = parent
        for child_name in children:
            child = Category.query.filter_by(name=child_name, parent_id=parent.id).first()
            if child is None:
                child = Category(name=child_name, slug=unique_slug(Category, slugify(child_name)), description="", parent_id=parent.id)
                db.session.add(child)
                db.session.flush()
                created_categories += 1
            categories[child_name] = child

    rng = random.Random(42)
    created_docs = 0
    now = utcnow()

    for item in SEED_DOCUMENTS:
        if Document.query.filter_by(title=item["title"]).first():
            continue

        category = categories.get(item["category"])
        file_title = item["title"]
        paragraphs = [item["description"]] + SAMPLE_PARAGRAPHS
        if item["format"] == "pdf":
            data = make_pdf(file_title, paragraphs)
        else:
            data = make_docx(file_title, paragraphs)

        safe_stem = "".join(ch if ch.isalnum() else "-" for ch in file_title.lower()).strip("-")[:60]
        saved = _store_seed_file(f"{safe_stem}.{item['format']}", data)

        created_at = now - timedelta(days=item["days_ago"], hours=rng.randint(1, 9))
        doc = Document(
            title=item["title"],
            description=item["description"],
            category_id=category.id if category else None,
            file_type=saved["file_type"],
            file_size=saved["file_size"],
            original_filename=saved["original_filename"],
            stored_filename=saved["stored_filename"],
            checksum=saved["checksum"],
            version=1,
            status="published",
            is_featured=item["featured"],
            download_count=0,
            view_count=rng.randint(item["downloads"], item["downloads"] * 4 + 10),
            uploaded_by=admin.id,
            approved_by=admin.id,
            created_at=created_at,
            updated_at=created_at,
            published_at=created_at,
        )
        db.session.add(doc)
        db.session.flush()
        db.session.add(
            DocumentVersion(
                document_id=doc.id,
                version=1,
                original_filename=saved["original_filename"],
                stored_filename=saved["stored_filename"],
                file_type=saved["file_type"],
                file_size=saved["file_size"],
                checksum=saved["checksum"],
                changelog="Initial upload",
                uploaded_by=admin.id,
                is_current=True,
                created_at=created_at,
            )
        )

        # Download history spread over the last 14 days (also drives trending analytics).
        for _ in range(item["downloads"]):
            days_back = rng.randint(0, 13)
            moment = now - timedelta(days=days_back, hours=rng.randint(0, 12), minutes=rng.randint(0, 59))
            if moment < created_at:
                moment = created_at + timedelta(hours=1)
            doc.download_count += 1
            db.session.add(
                DownloadLog(
                    document_id=doc.id,
                    document_title=doc.title,
                    user_id=student.id,
                    user_email=student.email,
                    ip_address="127.0.0.1",
                    user_agent="Seed data",
                    created_at=moment,
                )
            )
        db.session.add(DocumentView(user_id=student.id, document_id=doc.id, created_at=now - timedelta(hours=item["days_ago"] + 1)))
        created_docs += 1

    # Notify the demo student about the newest published resources.
    if created_docs and not Notification.query.filter_by(user_id=student.id).first():
        newest = (
            Document.query.filter(Document.status == "published")
            .order_by(Document.created_at.desc())
            .limit(3)
            .all()
        )
        for doc in newest:
            db.session.add(
                Notification(
                    user_id=student.id,
                    title=f"New resource: {doc.title}"[:200],
                    message=doc.description[:500],
                    link=f"/documents/{doc.id}",
                    document_id=doc.id,
                    created_at=now - timedelta(hours=1),
                )
            )

    db.session.commit()
    print(f"Seed complete: {created_categories} categories created, {created_docs} documents created.")
    print(f"Admin:   {admin.email} (password from SEED_ADMIN_PASSWORD, default: {'set' if admin_created else 'existing account kept'})")
    print(f"Student: {student.email}")


if __name__ == "__main__":
    with app.app_context():
        run_seed()
