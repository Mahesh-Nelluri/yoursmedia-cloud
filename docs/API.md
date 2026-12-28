# YoursMedia.cloud API Reference

Base URL (development): `http://localhost:5000` — or `/api` through the Vite dev server on `http://localhost:3001`.

All endpoints are under `/api`. Request and response bodies are JSON unless marked as multipart or CSV.

## Authentication

- `POST /api/auth/login` sets an httpOnly cookie (`access_token_cookie`, SameSite=Lax, 12-hour lifetime by default).
- API clients can instead send the token as `Authorization: Bearer <token>`.
- Admin endpoints return `403` for signed-in students and `401` for guests.
- Disabled accounts receive `403 account_disabled`, even with a previously issued token.

### Error format

Every error uses the same shape:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Password must be at least 8 characters",
    "details": { "password": "Must be at least 8 characters" }
  }
}
```

`details` is optional. Common codes: `bad_request`, `unauthorized`, `invalid_token`, `token_expired`, `forbidden`, `account_disabled`, `not_found`, `method_not_allowed`, `conflict`, `validation_error`, `invalid_credentials`, `email_taken`, `duplicate_document`, `duplicate_version`, `file_too_large`, `invalid_file_type`, `empty_file`, `missing_file`, `category_exists`, `category_has_children`, `category_in_use`, `collection_exists`, `self_change`, `last_admin`, `server_error`.

Common status codes: `200` OK, `201` created, `400` bad request, `401` not signed in, `403` not allowed, `404` not found, `409` conflict, `413` request too large, `422` validation failed, `500` server error.

### Pagination

List endpoints that paginate accept `page` (default `1`) and `per_page` (default and maximum vary by endpoint) and return:

```json
{
  "items": [],
  "pagination": { "page": 1, "per_page": 12, "total": 42, "pages": 4 }
}
```

### Document object

```json
{
  "id": 2,
  "title": "Calculus I - Limits and Derivatives",
  "description": "Step by step notes on limits, continuity and differentiation rules.",
  "category_id": 3,
  "category": { "id": 3, "name": "Calculus", "slug": "calculus", "parent_id": 1 },
  "file_type": "pdf",
  "file_size": 1427,
  "original_filename": "calculus-i---limits-and-derivatives.pdf",
  "version": 1,
  "status": "published",
  "is_featured": true,
  "download_count": 64,
  "view_count": 110,
  "uploaded_by": { "id": 1, "name": "Portal Administrator" },
  "created_at": "2026-12-19T01:04:30Z",
  "updated_at": "2026-12-19T01:04:30Z",
  "published_at": "2026-12-19T01:04:30Z",
  "preview_url": "/api/documents/2/preview",
  "download_url": "/api/documents/2/download",
  "is_bookmarked": false
}
```

`is_bookmarked` is included for signed-in users on list and detail responses. Admin responses add `checksum`.

Statuses: `published` (visible to students), `pending` (waiting in the approval queue), `draft` (hidden). Public endpoints only ever return `published` documents (except for signed-in administrators).

---

## Health and public statistics

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/health` | Public | `{ "status": "ok", "service": "yoursmedia-api" }` |
| GET | `/api/stats/overview` | Public | `{ documents, downloads, categories, students, featured }` for the homepage |

---

## Authentication and profile

| Method | Path | Auth | Body | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | `{ name, email, password, institution? }` | Creates a `student` account, sets the auth cookie. `name` 2–100 chars, valid email, password 8–128 chars with at least one letter and one number. `409 email_taken` on duplicate email. |
| POST | `/api/auth/login` | Public | `{ email, password }` | Sets the auth cookie. `401 invalid_credentials`, `403 account_disabled`. |
| POST | `/api/auth/logout` | Public | — | Clears the auth cookie. |
| GET | `/api/auth/me` | Signed in | — | `{ user }`. Returns `401` when no valid session exists. |
| PATCH | `/api/auth/me` | Signed in | `{ name?, email?, institution? }` | Updates the profile. `409 email_taken` if the email belongs to another account. |
| POST | `/api/auth/change-password` | Signed in | `{ current_password, new_password }` | `422` with field error if the current password is wrong or the new password is weak. |

User object: `{ id, name, email, role, institution, is_active, created_at, last_login_at }`. Password hashes are never returned.

---

## Documents (public browsing)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/documents` | Public (optional session) | Paginated list of published documents. Default `per_page` 12, maximum 48. |
| GET | `/api/documents/featured?limit=6` | Public | Published documents with `is_featured = true`, newest first. `limit` 1–24. |
| GET | `/api/documents/recent?limit=8` | Public | Newest published documents. `limit` 1–24. |
| GET | `/api/documents/trending?limit=6` | Public | Published documents ordered by downloads in the last 30 days, then total downloads. |
| GET | `/api/documents/:id` | Public | `{ document, related, is_bookmarked }`. Increments `view_count`; signed-in users also get a "recently viewed" entry. Unpublished documents return `404` for non-admins. |
| GET | `/api/documents/:id/related` | Public | `{ items }` — up to 4 related published documents. |
| GET | `/api/documents/:id/preview` | Public | Inline file response (`Content-Disposition: inline`). PDF is `application/pdf`. |
| GET | `/api/documents/:id/download` | Signed in | Attachment download. Increments `download_count`, writes a download log with user, IP and user agent. |

### Query parameters for `GET /api/documents`

| Parameter | Example | Effect |
| --- | --- | --- |
| `q` | `q=linear algebra` | Searches title, description, file name and category name. All words must match. |
| `category` | `category=mathematics` or `category=5` | Category slug or id. A parent category includes its subcategories. |
| `format` | `format=pdf,docx` | Comma-separated list from `pdf`, `doc`, `docx`. |
| `date_from`, `date_to` | `date_from=2026-01-01` | Upload date range in `YYYY-MM-DD` format (inclusive). Invalid dates return `422`. |
| `featured` | `featured=1` | Only featured documents. |
| `sort` | `latest` (default), `oldest`, `popular`, `trending`, `title` | Sort order. Unknown values fall back to `latest`. |
| `status` | `status=pending` | Ignored for non-admins. For admins: `published`, `pending`, `draft`, or `all`. |
| `page`, `per_page` | `page=2&per_page=9` | Pagination. |

---

## Documents (administrator)

All routes below require an administrator session.

| Method | Path | Body | Description |
| --- | --- | --- | --- |
| POST | `/api/documents` | `multipart/form-data`: `file` (required), `title` (3–200 chars), `description?`, `category_id?`, `status?` (`published` default, `pending`, `draft`), `is_featured?`, `allow_duplicate?` | Uploads one file. Returns `201 { document, warnings, message }`. `409 duplicate_document` with `details.duplicate_of` when an identical file exists and `allow_duplicate` is not set. The stored file is deleted when the request fails. |
| POST | `/api/documents/bulk` | `multipart/form-data`: repeated `files` (max 25), `category_id?`, `status?` (`pending` default, `published`, `draft`) | Uploads a batch. Returns `201 { results: [{ filename, status, message, document_id? }], summary: { uploaded, duplicate, failed } }`. Titles come from file names. |
| PUT | `/api/documents/:id` | JSON: any of `title`, `description`, `category_id` (null allowed), `status`, `is_featured` | Updates fields. Moving to `published` sets `published_at` and `approved_by` and creates notifications. |
| DELETE | `/api/documents/:id` | — | Deletes the document, all stored version files, bookmarks, collection items and views. Download logs and notifications are kept with the document link cleared. |
| POST | `/api/documents/:id/publish` | — | Sets status to `published`, publishes and notifies users. |
| POST | `/api/documents/:id/unpublish` | — | Sets status to `draft`. |
| POST | `/api/documents/:id/approve` | — | Approves a pending document (same effect as publish). |
| POST | `/api/documents/:id/reject` | `{ reason? }` (max 300 chars) | Moves a pending document back to `draft` and records the reason in the activity log. |
| POST | `/api/documents/:id/feature` | `{ featured? }` | Sets the featured flag. With an empty body the flag toggles. |
| GET | `/api/documents/:id/versions` | — | `{ versions, current_version }`. |
| POST | `/api/documents/:id/versions` | `multipart/form-data`: `file`, `changelog?` (max 500 chars) | Adds a new version, increments the version number and makes the new file current. `422 duplicate_version` when the file equals the current version. |

### Upload validation rules

- Allowed extensions: `pdf`, `doc`, `docx`.
- Content checks: PDF files must start with `%PDF-`; DOCX files must be a ZIP archive containing `word/document.xml` and `[Content_Types].xml`; DOC files must be an OLE compound file or RTF.
- Empty files are rejected. Per-file limit: `MAX_FILE_SIZE_MB` (default 25 MB). Request cap: 60 MB or `MAX_FILE_SIZE × 3`.
- Stored file names are random UUIDs with the original extension. The original name is kept only as a display name.
- Duplicate detection uses the SHA-256 checksum of the file content.

### Quality warnings

Upload responses include a `warnings` array. Warnings are produced when the title is shorter than 10 characters, the description is shorter than 40 characters, or no category is set. Warnings do not block the upload.

---

## Categories

| Method | Path | Auth | Body | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/categories` | Public | — | `{ categories: [tree], total }`. Each item: `{ id, name, slug, description, parent_id, created_at, document_count, total_count, children: [] }`. `document_count` counts published documents; `total_count` counts all statuses. |
| POST | `/api/categories` | Admin | `{ name, description?, parent_id? }` | One level of nesting only. `409 category_exists` for a duplicate name at the same level. |
| PUT | `/api/categories/:id` | Admin | `{ name?, description?, parent_id? }` | `409 category_has_children` if a category with subcategories is moved under another category. A category cannot be its own parent. |
| DELETE | `/api/categories/:id` | Admin | — | `409 category_has_children` or `409 category_in_use` when subcategories or documents still point to it. |

---

## Bookmarks

| Method | Path | Auth | Body | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/bookmarks` | Signed in | — | Paginated published documents bookmarked by the user (each item also has `bookmarked_at`). `per_page` max 48. |
| POST | `/api/bookmarks` | Signed in | `{ document_id }` | Idempotent. `{ bookmarked: true, document_id, message }`. |
| DELETE | `/api/bookmarks/:document_id` | Signed in | — | Idempotent. `{ bookmarked: false, document_id, message }`. |

---

## Collections

Maximum 50 collections per user.

| Method | Path | Auth | Body | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/collections` | Signed in | — | `{ collections: [{ id, name, description, document_count, created_at }] }` |
| POST | `/api/collections` | Signed in | `{ name, description? }` | `name` 2–120 chars. `409 collection_exists` for a duplicate name. |
| GET | `/api/collections/:id` | Owner | — | `{ collection, items }` (published documents only). Other users receive `404`. |
| PUT | `/api/collections/:id` | Owner | `{ name?, description? }` | Update name or description. |
| DELETE | `/api/collections/:id` | Owner | — | Deletes the collection and its item links. Documents stay in the library. |
| POST | `/api/collections/:id/documents` | Owner | `{ document_id }` | Idempotent add. |
| DELETE | `/api/collections/:id/documents/:document_id` | Owner | — | Removes the document from the collection. |

---

## History

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/history/downloads?page=1&per_page=12` | Signed in | Paginated download history for the user. Items: `{ id, document_id, document, downloaded_at }`. `per_page` max 50. |
| GET | `/api/history/recent?limit=12` | Signed in | Most recently viewed published documents, newest first. Each item is a document object with `viewed_at`. `limit` 1–48. |

---

## Notifications

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/notifications?limit=20` | Signed in | `{ items: [{ id, title, message, link, document_id, is_read, created_at }], unread }`. |
| GET | `/api/notifications/unread-count` | Signed in | `{ unread }`. |
| POST | `/api/notifications/:id/read` | Signed in (owner) | Marks one notification as read. `404` for other users' notifications. |
| POST | `/api/notifications/read-all` | Signed in | Marks all notifications of the user as read. Returns `{ message, updated }`. |

A notification is created for each active user when a document is published (via upload, publish, approve, or a status change to `published`).

---

## Administrator endpoints

All routes below require an administrator session.

### Dashboard statistics

`GET /api/admin/stats`

```json
{
  "totals": {
    "documents": 12, "published": 12, "pending": 0, "draft": 0,
    "downloads": 397, "views": 1234,
    "users": 2, "students": 1, "admins": 1, "active_users": 2,
    "categories": 18, "bookmarks": 3, "collections": 2, "storage_bytes": 23456
  },
  "downloads_by_day": [{ "date": "2026-12-15", "count": 12 }],
  "uploads_by_day": [{ "date": "2026-12-15", "count": 1 }],
  "documents_by_category": [{ "name": "Mathematics", "count": 4 }],
  "documents_by_format": [{ "format": "pdf", "count": 8 }],
  "top_documents": [{ "id": 2, "title": "...", "category": "Calculus", "file_type": "pdf", "download_count": 64, "view_count": 110 }],
  "recent_activity": [{ "id": 1, "action": "document.upload", "entity_type": "document", "entity_id": 12, "details": "...", "created_at": "...", "user": { "id": 1, "name": "...", "email": "..." } }]
}
```

`downloads_by_day` and `uploads_by_day` always contain the last 14 days, including days with zero counts. `top_documents` is limited to 5 published documents; `documents_by_category` to the 10 largest categories.

### Document management

| Method | Path | Query / Effect |
| --- | --- | --- |
| GET | `/api/admin/documents` | Accepts `q`, `category`, `format`, `date_from`, `date_to`, `featured`, `sort`, `status` (`all` default, `published`, `pending`, `draft`), `page`, `per_page` (default 10, max 100). Returns all statuses with admin fields. |
| GET | `/api/admin/documents/:id` | Returns `{ document, versions }` without increasing the view count. |

### User management

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| GET | `/api/admin/users` | — | Query: `q` (name or email), `role` (`student` or `admin`), `page`, `per_page` (default 15, max 100). |
| PATCH | `/api/admin/users/:id` | `{ role?, is_active? }` | Guards: `400 self_change` when an admin edits their own role or disables themselves; `400 last_admin` when the change would leave no active administrator. Actions are written to the activity log. |

### Activity log

`GET /api/admin/activity?action=&page=1&per_page=20` — newest first. `action` is a case-insensitive substring filter. `per_page` max 100. Items have the shape shown under `recent_activity` above.

Recorded actions: `document.upload`, `document.bulk_upload`, `document.update`, `document.delete`, `document.publish`, `document.unpublish`, `document.approve`, `document.reject`, `document.feature`, `document.unfeature`, `document.version`, `category.create`, `category.update`, `category.delete`, `user.role_update`, `user.activate`, `user.deactivate`.

### CSV reports

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/admin/reports/documents.csv` | All documents. Columns: `id,title,category,format,size_bytes,version,status,featured,downloads,views,uploaded_by,created_at,updated_at,published_at`. |
| GET | `/api/admin/reports/downloads.csv?date_from=&date_to=` | One row per download. Columns: `id,document_id,document_title,user_email,downloaded_at,ip_address`. Optional `YYYY-MM-DD` date range (inclusive). |

Responses are UTF-8 CSV with a BOM and `Content-Disposition: attachment`. Cells that begin with `=`, `+`, `-` or `@` are prefixed with `'` to prevent spreadsheet formula injection.

---

## Notes for API clients

- With cookies: send `credentials: "include"` (browser `fetch`) or `curl -c/-b cookies.txt`.
- With headers: read the `access_token_cookie` value after login or use the same token as `Authorization: Bearer <token>`.
- Multipart requests must not set a manual `Content-Type` header; let the client set the boundary.
- The development server accepts `GET /api/health` as a readiness check.
