"""Secure file validation and storage for uploaded documents."""
import hashlib
import io
import re
import uuid
import zipfile
from pathlib import Path

from flask import current_app

ALLOWED_EXTENSIONS = {"pdf", "doc", "docx"}
MAGIC_BY_EXTENSION = {
    "pdf": b"%PDF-",
    "doc": b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1",  # OLE compound document
    "docx": b"PK\x03\x04",  # ZIP container
}
STORED_NAME_RE = re.compile(r"^[a-f0-9]{32}\.(pdf|doc|docx)$")


class UploadError(Exception):
    def __init__(self, message, code="invalid_file", details=None):
        super().__init__(message)
        self.message = message
        self.code = code
        self.details = details


def safe_original_name(filename):
    """Keep a readable display name only. The file is stored under a random name."""
    name = (filename or "").replace("\\", "/").split("/")[-1]
    name = re.sub(r"[\x00-\x1f\x7f]+", "", name).strip().strip(".")
    if len(name) > 200:
        stem, dot, ext = name.rpartition(".")
        name = (stem[:180] + dot + ext)[:200]
    return name or "document"


def _validate_content(data, ext):
    valid = data.startswith(MAGIC_BY_EXTENSION[ext])
    if ext == "doc":
        # Word "doc" allows legacy OLE files and RTF-based documents.
        valid = valid or data.startswith(b"{\\rtf")
    if not valid:
        raise UploadError(f"The file content is not a valid {ext.upper()} file", "invalid_file_type")
    if ext == "docx":
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                names = set(archive.namelist())
        except zipfile.BadZipFile:
            raise UploadError("The file content is not a valid DOCX document", "invalid_file_type")
        if "word/document.xml" not in names or "[Content_Types].xml" not in names:
            raise UploadError("The file content is not a valid DOCX document", "invalid_file_type")


def save_upload(file_storage, max_bytes=None):
    """Validate and save one uploaded file. Returns a dict with storage metadata."""
    if file_storage is None or not getattr(file_storage, "filename", None):
        raise UploadError("Choose a file to upload", "missing_file")
    original = safe_original_name(file_storage.filename)
    ext = original.rsplit(".", 1)[-1].lower() if "." in original else ""
    if ext not in ALLOWED_EXTENSIONS:
        raise UploadError("Only PDF, DOC and DOCX files are allowed", "invalid_file_type")

    max_bytes = max_bytes or current_app.config["MAX_FILE_SIZE"]
    data = file_storage.read()
    if len(data) == 0:
        raise UploadError("The file is empty", "empty_file")
    if len(data) > max_bytes:
        limit_mb = max_bytes // (1024 * 1024)
        raise UploadError(f"The file is larger than the {limit_mb} MB limit", "file_too_large")

    _validate_content(data, ext)

    checksum = hashlib.sha256(data).hexdigest()
    stored_filename = f"{uuid.uuid4().hex}.{ext}"
    folder = Path(current_app.config["UPLOAD_FOLDER"]).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    target = (folder / stored_filename).resolve()
    if target.parent != folder:
        raise UploadError("Invalid file name", "invalid_file")
    target.write_bytes(data)

    return {
        "stored_filename": stored_filename,
        "original_filename": original if original.lower().endswith("." + ext) else f"{original}.{ext}",
        "file_type": ext,
        "file_size": len(data),
        "checksum": checksum,
    }


def delete_stored_file(stored_filename):
    """Remove a stored file. Only server-generated names are accepted."""
    if not stored_filename or not STORED_NAME_RE.match(stored_filename):
        return
    folder = Path(current_app.config["UPLOAD_FOLDER"]).resolve()
    target = (folder / stored_filename).resolve()
    if target.parent != folder:
        return
    try:
        target.unlink()
    except FileNotFoundError:
        pass
    except OSError:
        current_app.logger.warning("Could not delete stored file %s", stored_filename)


def stored_file_exists(document):
    path = Path(document.file_path)
    return path.is_file()
