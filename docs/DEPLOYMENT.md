# Deployment Guide — YoursMedia.cloud

This guide covers running the project in production. The development setup is in the main [README](../README.md).

## 1. Overview

Production runs two processes behind one HTTPS origin:

1. **Static frontend** — the files in `frontend/dist` (built with `npm run build`), served by Nginx, Caddy, a static host, or any static file server. Alternatively let Flask serve them: set `FRONTEND_DIST` to the build folder (this is what the Docker image does, see section 7).
2. **Flask API** — served by a production WSGI server such as Gunicorn, reachable at `/api` on the same origin.

Serving both under one origin keeps the httpOnly auth cookie simple: no cross-site cookie rules and no CORS configuration are needed.

```
Browser ──HTTPS──> https://yoursmedia.example.com
                     ├── /            static files from frontend/dist (SPA fallback to index.html)
                     └── /api/*       reverse proxy to 127.0.0.1:5000 (Gunicorn → Flask)
```

## 2. Build the frontend

```bash
cd frontend
npm ci
npm run build          # output: frontend/dist
```

If the API is on a different origin, set `VITE_API_BASE=https://api.example.com` before building.

## 3. Prepare the backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pip install gunicorn          # production WSGI server (not in requirements.txt)
```

Create `backend/.env` with production values:

```dotenv
SECRET_KEY=<long random value, 32+ characters>
JWT_SECRET_KEY=<different long random value, 32+ characters>
FLASK_DEBUG=false
DATABASE_URL=sqlite:////var/lib/yoursmedia/yoursmedia.db
UPLOAD_FOLDER=/var/lib/yoursmedia/uploads
MAX_FILE_SIZE_MB=25
JWT_EXPIRES_HOURS=12
JWT_COOKIE_SECURE=true
CORS_ORIGINS=https://yoursmedia.example.com
SEED_ADMIN_NAME=Your Name
SEED_ADMIN_EMAIL=admin@your-domain.example
SEED_ADMIN_PASSWORD=<strong password>
SEED_STUDENT_EMAIL=student@your-domain.example
SEED_STUDENT_PASSWORD=<strong password>
```

Notes:

- Generate secrets with `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
- `DATABASE_URL` with an absolute SQLite path uses four slashes: `sqlite:////var/lib/yoursmedia/yoursmedia.db`. Relative paths resolve against the backend folder.
- Make sure the service user can write to the database file's folder and to `UPLOAD_FOLDER`.
- `JWT_COOKIE_SECURE=true` requires HTTPS. Do not enable it for plain HTTP development.

Create the first admin account (creates tables too):

```bash
python seed.py
```

`seed.py` also inserts demo documents. To start with an empty library, either delete those documents from the admin panel afterwards or create the admin account yourself:

```bash
python - <<'PY'
from app import create_app
from app.extensions import db
from app.models import User
import os
app = create_app()
with app.app_context():
    db.create_all()
    user = User(name=os.environ["SEED_ADMIN_NAME"], email=os.environ["SEED_ADMIN_EMAIL"].lower(), role="admin")
    user.set_password(os.environ["SEED_ADMIN_PASSWORD"])
    db.session.add(user); db.session.commit()
    print("Admin created:", user.email)
PY
```

## 4. Run Gunicorn

```bash
cd backend
gunicorn --workers 2 --bind 127.0.0.1:5000 "app:create_app()"
```

- Use a process manager (systemd, Supervisor, or a container orchestrator) so the API restarts on failure and after reboot.
- Example systemd unit (`/etc/systemd/system/yoursmedia-api.service`):

```ini
[Unit]
Description=YoursMedia.cloud API
After=network.target

[Service]
User=yoursmedia
WorkingDirectory=/srv/yoursmedia/backend
EnvironmentFile=/srv/yoursmedia/backend/.env
ExecStart=/srv/yoursmedia/backend/.venv/bin/gunicorn --workers 2 --bind 127.0.0.1:5000 "app:create_app()"
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

- Keep the worker count modest with SQLite (2–4 workers). For heavier write traffic, move to PostgreSQL first.

## 5. Reverse proxy example (Nginx)

```nginx
server {
    listen 443 ssl;
    server_name yoursmedia.example.com;

    ssl_certificate     /etc/letsencrypt/live/yoursmedia.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/yoursmedia.example.com/privkey.pem;

    # Allow bulk uploads (multiple files up to 25 MB each; API cap is 60 MB per request).
    client_max_body_size 64m;

    root /srv/yoursmedia/frontend/dist;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

The Flask app uses `ProxyFix` for `X-Forwarded-For` / `X-Forwarded-Proto`, so download logs record the real client IP when these headers are set.

Never serve `backend/uploads/` directly from the web server. Files must go through `/api/documents/:id/preview` or `/api/documents/:id/download`, where the status and login checks apply.

## 6. Data, backups and updates

- Back up both the database file (`backend/instance/yoursmedia.db` or your `DATABASE_URL` target) and `UPLOAD_FOLDER` together, so documents and analytics stay in sync.
- `db.create_all()` creates missing tables on start but does not alter existing ones. Before changing models on a live database, add a migration tool (Flask-Migrate / Alembic) or write a manual migration.
- To update the app: pull the new code, rebuild the frontend, reinstall backend requirements if they changed, restart Gunicorn, and reload the web server.

## 7. One-service deployment with Docker (Render free plan)

The repository contains a `Dockerfile` and a Render Blueprint (`render.yaml`). One container serves both parts:

- Stage 1 (`node:20-alpine`) runs `npm ci` and `npm run build` in `frontend/`.
- Stage 2 (`python:3.12-slim`) installs `backend/requirements.txt` (includes Gunicorn). The built files go to `/app/frontend/dist`, and Flask serves them at `/` because `FRONTEND_DIST` points there. Unknown non-API paths return `index.html`; unknown `/api/*` paths still return JSON 404.
- The start command runs `python seed.py` (safe on every start: existing records are kept) and then Gunicorn (`PORT` defaults to 8000 in the image).

Render steps: **New** → **Blueprint** → select the GitHub repository → **Apply**. The blueprint creates one free web service and generates `SECRET_KEY`, `JWT_SECRET_KEY` and `SEED_ADMIN_PASSWORD`. Read the admin password in **Dashboard → Environment** (email `admin@yoursmedia.cloud`). `JWT_COOKIE_SECURE=true` is set because Render serves HTTPS.

Limits of the free plan: the service sleeps after 15 idle minutes (first request wakes it in about one minute), and the filesystem is ephemeral. The database and uploaded files are rebuilt from the seed on each restart. For permanent data use a paid instance with a persistent disk, or set `DATABASE_URL` to a managed database.

Test the image locally (Docker required):

```bash
docker build -t yoursmedia .
docker run --rm -p 8000:8000 -e SECRET_KEY=dev -e JWT_SECRET_KEY=dev -e JWT_COOKIE_SECURE=false yoursmedia
# open http://localhost:8000
```

## 8. Production checklist

- [ ] Strong, unique `SECRET_KEY` and `JWT_SECRET_KEY`
- [ ] `FLASK_DEBUG=false`
- [ ] `JWT_COOKIE_SECURE=true` and HTTPS with a valid certificate
- [ ] `CORS_ORIGINS` limited to the real site origin
- [ ] Seeded demo passwords replaced (change the admin password in the profile page or reseed with your own `SEED_*` values before first start)
- [ ] Database and uploads on persistent storage with backups
- [ ] Upload folder not reachable from the web server
- [ ] Request body limit set on the proxy (64 MB or more for bulk upload)
- [ ] `/api/health` monitored for uptime
- [ ] Optional: rate limiting at the proxy or with Flask-Limiter
- [ ] Optional: antivirus scanning of uploaded files before they are published
