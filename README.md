# YoursMedia.cloud — Student Document & Resource Portal

[![Live Demo](https://img.shields.io/badge/Live_Demo-Open_site-16a34a?style=for-the-badge&logo=googlechrome&logoColor=white)](https://YOUR-DEPLOYED-SITE-URL)

<!-- Replace YOUR-DEPLOYED-SITE-URL above with your deployed site link, for example https://yoursmedia.onrender.com -->

A full-stack platform for students to discover, preview, download, bookmark and manage educational documents, with a secure administrator dashboard for document, category, user and analytics management.

The project was built from an empty workspace (no earlier code existed to audit), following the internship brief. It has three parts:

- **Student portal** — React single-page app
- **Administrator dashboard** — inside the same React app under `/admin`
- **Backend API and database** — Python Flask REST API with SQLAlchemy and SQLite

---

## 1. Features

### Student portal
- Modern homepage with search, statistics, subject cards, featured resources and recent uploads
- Search by title, keyword, description, file name or category name
- Filters: category (parents include their subcategories), file format (PDF / DOC / DOCX), upload date range, featured only
- Sorting: latest, oldest, most downloaded, trending (downloads in the last 30 days), title A–Z
- Document cards with title, description, category, file type, file size, date, download and view counts
- Document detail page with inline PDF preview (`<iframe>`), metadata and download counter
- Secure downloads (signed-in users only, stored file names are random and never come from user input)
- Student registration, login, logout and session check (JWT in an httpOnly cookie)
- Profile management (name, email, institution) and password change
- Bookmarks and collections (create, rename, delete collections; add and remove documents)
- Download history and recently viewed documents
- Related resource recommendations (same subject group first, then popular resources)
- In-app notifications for newly published resources (bell with unread badge)
- Responsive mobile navigation, dark mode, empty states, loading skeletons and error messages
- Toast notifications and confirmation dialogs

### Administrator dashboard
- Admin-only login and role-protected routes (`/admin/*`)
- Dashboard statistics: total documents (by status), downloads, views, users (students / admins), categories, bookmarks, collections, storage used
- Charts: downloads per day (14 days), uploads per day, documents by category, documents by format (Recharts)
- Upload PDF, DOC and DOCX files with drag and drop, metadata form and a live quality checklist
- Edit document title, description, category, status and featured flag
- Delete documents with a confirmation dialog (removes stored files, versions, bookmarks, collection items and views)
- Publish, unpublish, approve and reject actions
- Featured toggle
- Approval queue for documents with status `pending`
- Bulk upload (up to 25 files per batch) with per-file results (uploaded, duplicate skipped, failed)
- Document version management: upload a new version with a changelog; version number increases; old files are kept for history
- Duplicate detection by SHA-256 checksum (single upload, bulk upload and new versions), with an explicit "Upload anyway" option for single uploads
- Quality and metadata checks: warning list on upload, live checklist in the form, similar-title hints
- Category and subcategory management (one level of nesting) with guards against deleting categories that are in use
- Search and filter for uploaded documents (status, category, format, sort) with pagination
- User management: search, filter by role, change role, disable / re-enable accounts
- Admin activity log (uploads, edits, deletions, publishing, approvals, category changes, user changes)
- Exportable CSV reports: document library and download analytics with an optional date range
- Most downloaded resources analytics

### Backend and security
- REST API with consistent JSON errors, pagination and sorting
- Passwords hashed with Werkzeug (scrypt); plain passwords are never stored or returned
- JWT access token in an httpOnly, SameSite=Lax cookie (or `Authorization: Bearer` header for API clients); 12-hour lifetime by default
- Role-based access control: `student` and `admin`; admin-only endpoints use `@admin_required`
- Disabled accounts lose access immediately, even with an existing token
- File validation: extension allowlist, file content (magic bytes / ZIP structure) checks, empty-file check, 25 MB per-file limit, 60 MB request cap
- Safe file naming: server-generated UUID names; only the stored name pattern is accepted when deleting files
- Input validation on all API inputs; length, type, email and password rules
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`)
- CORS allowlist with credentials support; CSV formula-injection protection in exports
- Secrets only from environment variables (`.env`, never committed); `.env.example` contains placeholders

---

## 2. Technology stack

| Part | Technology |
| --- | --- |
| Frontend | React 18, Vite 6, React Router 6, Tailwind CSS 3, lucide-react icons, Recharts |
| Backend | Python 3.12, Flask 3, Flask-SQLAlchemy 3, Flask-JWT-Extended 4, Flask-Cors |
| Database | SQLite (default, file `backend/instance/yoursmedia.db`) through SQLAlchemy |
| Tests | pytest (API tests), Vite production build |

---

## 3. Project structure

```
.
├── README.md
├── Dockerfile                  # Single service: React build + Flask API (used by render.yaml)
├── render.yaml                 # Render Blueprint (free web service)
├── .dockerignore
├── docs/
│   ├── API.md                  # Endpoint reference
│   └── DEPLOYMENT.md           # Production deployment guide
├── backend/
│   ├── app/
│   │   ├── __init__.py         # App factory, error handlers, JWT handlers, security headers
│   │   ├── config.py           # Environment-based configuration
│   │   ├── extensions.py       # db, jwt, cors
│   │   ├── models.py           # User, Category, Document, DocumentVersion, Bookmark, Collection, DownloadLog, ...
│   │   ├── utils.py            # Validation, pagination, ApiError, auth decorators
│   │   ├── services/storage.py # File validation and safe storage
│   │   └── routes/             # auth, documents, categories, bookmarks, history, notifications, admin, public
│   ├── tests/test_api.py       # 23 API tests
│   ├── seed.py                 # Default admin, student, categories and 12 sample documents
│   ├── run.py                  # Development entry point
│   ├── requirements.txt
│   ├── pytest.ini
│   └── .env.example
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js
    ├── tailwind.config.js
    ├── postcss.config.js
    ├── .env.example
    └── src/
        ├── main.jsx, App.jsx, index.css
        ├── lib/                # api.js (fetch wrapper), format.js (formatters, hooks)
        ├── context/            # AuthContext, ThemeContext, ToastContext
        ├── components/         # Navbar, Footer, Layout, DocumentCard, RequireAuth, ui.jsx
        └── pages/              # Student pages + pages/admin/* (dashboard and management pages)
```

Downloads are stored in `backend/uploads/` by default. The database and uploads folder are git-ignored.

---

## 4. Setup

Requirements: Python 3.10+ and Node.js 20+ (tested with Python 3.12 and Node 24).

### 4.1 Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env               # then edit .env and set strong secret keys
python seed.py                     # creates the first admin, demo student, categories and sample resources
python run.py                      # API on http://localhost:5000 (all interfaces, port 5000)
```

`python seed.py` is safe to run again: existing records are kept. It prints the seeded account emails. Passwords come from the `SEED_*` variables in `backend/.env`.

> Change the seeded passwords and secret keys before any real use. The defaults in `.env.example` are for local development only.

### 4.2 Frontend

```bash
cd frontend
npm install
npm run dev                        # http://localhost:3001, /api is proxied to http://127.0.0.1:5000
```

Open `http://localhost:3001`. The Vite dev server proxies `/api/*` to the Flask backend, so the browser sees one origin and the auth cookie works without extra configuration.

When the frontend is opened through another hostname (for example a preview or tunnel URL), allow that hostname for the dev server:

```bash
ALLOWED_HOSTS=my-preview.example.com npm run dev
```

### 4.3 Seeded accounts (development only)

| Role | Email | Password (default) |
| --- | --- | --- |
| Administrator | `admin@yoursmedia.cloud` | `Admin@12345` |
| Student | `student@yoursmedia.cloud` | `Student@12345` |

These defaults are defined in `backend/.env.example`. Set your own values in `backend/.env` before seeding.

---

## 5. Environment variables

### Backend (`backend/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `SECRET_KEY` | `dev-secret-change-me` | Flask secret key. Set a long random value. |
| `JWT_SECRET_KEY` | same as `SECRET_KEY` | Key used to sign JWT tokens. Set a different long random value. |
| `FLASK_DEBUG` | `false` | Set `true` only for local debugging. Never in production. |
| `HOST` | `0.0.0.0` | Interface the dev server binds to. |
| `PORT` | `5000` | Backend port. |
| `DATABASE_URL` | SQLite file in `backend/instance/yoursmedia.db` | SQLAlchemy database URL. |
| `UPLOAD_FOLDER` | `backend/uploads` | Folder for stored document files. |
| `FRONTEND_DIST` | `frontend/dist` | Built React files served by Flask at `/` when the folder exists (set in the Docker image). |
| `MAX_FILE_SIZE_MB` | `25` | Per-file upload limit in megabytes. |
| `JWT_EXPIRES_HOURS` | `12` | Session lifetime in hours. |
| `JWT_COOKIE_SECURE` | `false` | Set `true` when the site runs over HTTPS. |
| `CORS_ORIGINS` | `http://localhost:3001,http://127.0.0.1:3001` | Comma-separated browser origins allowed to call the API with cookies. |
| `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | demo values | First administrator created by `seed.py`. |
| `SEED_STUDENT_NAME`, `SEED_STUDENT_EMAIL`, `SEED_STUDENT_PASSWORD` | demo values | Demo student created by `seed.py`. |

### Frontend (`frontend/.env`, optional)

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE` | empty (same origin) | Full API base URL when the API is on a different origin. |
| `VITE_API_PROXY` | `http://127.0.0.1:5000` | Dev-server proxy target for `/api`. |
| `ALLOWED_HOSTS` | empty | Comma-separated extra hostnames accepted by the Vite dev and preview server. |

---

## 6. Database

- Default: SQLite. The file is created automatically at `backend/instance/yoursmedia.db` on first start; tables are created with `db.create_all()` in the app factory.
- Tables: `users`, `categories`, `documents`, `document_versions`, `bookmarks`, `collections`, `collection_items`, `download_logs`, `document_views`, `activity_logs`, `notifications`.
- Document statuses: `published`, `pending` (approval queue), `draft` (hidden).
- To use another SQLAlchemy database, install its driver and set `DATABASE_URL` (for example `postgresql+psycopg://user:password@host/dbname`). Keep in mind there are no migration scripts yet: for a fresh database the tables are created automatically, but schema changes later need a migration tool (see Limitations).
- To reset development data: stop the backend, delete `backend/instance/yoursmedia.db` and the files in `backend/uploads/`, then run `python seed.py` again. **This deletes all data.**

---

## 7. Testing

### Automated API tests

```bash
cd backend
.venv/bin/python -m pytest            # 23 tests
```

The tests use a temporary SQLite database and a temporary upload folder, so they never touch development data. Covered areas:

- Registration, login, logout, session check, profile update, password change and validation errors
- Role protection: students and guests cannot upload, delete, or call admin endpoints; guests cannot download or bookmark
- Upload validation: allowed types, fake file content, empty files, oversized files, missing files, title rules, path traversal file names
- Duplicate detection by checksum and the `allow_duplicate` option
- Bulk upload result reporting (uploaded / duplicate / failed) and default status
- Search, filters (category with children, format, date, featured), sorting, pagination, and hiding drafts / pending documents from the public
- Document detail, related resources, view counting and the admin detail endpoint
- Preview (inline, PDF MIME type) and download (requires login, increments count, writes history)
- Bookmarks, collections and per-user collection ownership
- Admin lifecycle: update, publish, unpublish, feature, approve, reject, notifications, activity log
- Version management: same-file rejection, version increment, version list, current-file preview
- Delete cleanup: stored files removed, analytics rows kept without document link
- Category management and delete guards (children, documents, nesting depth, self-parent)
- User management guards: no self role change, no self deactivation, last active administrator protected, disabled accounts blocked
- Admin statistics, activity log, CSV reports (headers, date filter, formula-injection guard)
- Notifications: unread count, mark one, mark all, ownership check
- JSON 404 / 405 responses and security headers

### Frontend build

```bash
cd frontend
npm run build
```

### Manual checks that were performed against the running stack

- Home, browse with search, document detail with PDF preview, related resources
- Admin login, dashboard with charts, all admin pages
- Duplicate file upload warning and "Upload anyway" state
- Upload a new PDF, see it published, unpublish it (hidden from the public API), delete it with confirmation
- Bookmark toggle, create a collection and add a document to it, bookmarks and collections pages
- Notifications panel, dark mode toggle, mobile menu and mobile browse layout

### Manual test checklist you can repeat

1. Open `/documents`, search for `calculus`, and try every filter and sort option.
2. Open a PDF document and confirm the preview loads; sign in and download it; check `/history`.
3. Sign in as the admin, open `/admin`, and check the charts and stat cards.
4. Upload the same file twice and confirm the duplicate warning; upload a new file and confirm it appears.
5. Use "Bulk upload" with several files and review the per-file results.
6. Unpublish a document and confirm it disappears from `/documents`.
7. Disable a student account and confirm that the student cannot sign in.

---

## 8. API documentation

See [docs/API.md](docs/API.md) for every endpoint, query parameter, request body, response shape and error format.

Quick start:

```bash
# Sign in and store the auth cookie
curl -c cookies.txt -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"student@yoursmedia.cloud","password":"Student@12345"}'

# List published documents
curl "http://localhost:5000/api/documents?q=calculus&sort=popular&page=1&per_page=9"

# Download (with cookie)
curl -b cookies.txt -o notes.pdf http://localhost:5000/api/documents/2/download
```

API clients can also send `Authorization: Bearer <token>` instead of cookies.

---

## 9. Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). In short:

### One service with Docker (Render free plan)

The `Dockerfile` builds the React app and lets Flask serve it at `/` together with `/api`. The `render.yaml` blueprint sets up one free web service:

1. Push the repository to GitHub.
2. In the Render Dashboard click **New** → **Blueprint**, pick this repository and click **Apply**.
3. Render builds the Docker image, runs `seed.py`, and starts Gunicorn. Your site is at `https://<service-name>.onrender.com`.
4. The admin password is the generated `SEED_ADMIN_PASSWORD` value in **Dashboard → Environment**. The admin email is `admin@yoursmedia.cloud`. Change the demo student password after the first sign-in.
5. Put the site URL in the **Live Demo** button at the top of this README.

Free plan limits: the service sleeps after 15 idle minutes (first visit takes about a minute), and its local files (SQLite database and uploads) reset on every restart, so the site returns to the seed data. Use a paid plan with a disk or an external database for permanent data.

### Manual deployment on your own server

1. Build the frontend with `npm run build` and serve `frontend/dist` with a web server (Nginx, Caddy, a static host or a Node server) that proxies `/api` to the Flask backend on the same origin. Alternatively set `FRONTEND_DIST` so Flask serves the build itself.
2. Run the backend with a production WSGI server (for example Gunicorn) behind HTTPS.
3. Set strong `SECRET_KEY` and `JWT_SECRET_KEY`, `JWT_COOKIE_SECURE=true`, and `CORS_ORIGINS` to your real site origin.
4. Keep `backend/instance/` and `backend/uploads/` on persistent, backed-up storage.
5. Create the first admin with `python seed.py` using your own `SEED_*` values, or change the admin password after seeding.

---

## 10. Known limitations and next steps

- **No email verification or password reset.** Students register and sign in directly; there is no email service connected.
- **Sessions are 12-hour access tokens.** There are no refresh tokens; when a token expires the user signs in again.
- **No virus scanning.** File validation checks type, content signature and size, but uploaded files are not scanned by antivirus software. Add a scanner in production if untrusted users can upload.
- **SQLite is used by default.** It is fine for an internship demo and small traffic. For many concurrent writers, switch to PostgreSQL and add migrations (for example Flask-Migrate / Alembic), which are not included yet.
- **Schema creation uses `db.create_all()`.** Existing tables are not altered later; use a migration tool when the models change.
- **PDF preview only.** Word files (DOC / DOCX) show a download prompt instead of an inline preview, because browsers cannot render them natively.
- **Activity log records administrator actions.** Student activity is tracked through downloads, views, bookmarks and collections, not the admin activity log.
- **Notifications are created for every active user at publish time.** Large user lists would need a batched or broadcast approach.
- **No automated browser tests are included.** The API has automated tests; the UI was checked manually in a browser. Adding Playwright tests is a good next step.
- **Frontend bundle size.** The chart library is included in the main bundle (about 213 kB gzipped); route-level code splitting would reduce the first load.
- **Rate limiting and CAPTCHA are not implemented.** Add them at the reverse proxy or with an extension such as Flask-Limiter if the public deployment attracts abuse.
- **Deleting a document removes its stored files permanently.** Download analytics rows are kept with the document link removed, but the file itself cannot be recovered.
