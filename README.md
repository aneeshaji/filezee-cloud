# Filezee

A self-hosted, private photo, video and file library with sharing, albums, tags, people, a map, trash and original-quality downloads. Everything runs on your own server and stores data on local disk — no cloud services, no external database, no tracking.

- **Originals stay original.** Uploaded files are stored byte-for-byte (content-addressed by SHA-256) and downloads always serve the untouched original. Thumbnails and previews are small WebP derivatives.
- **Private by default.** Every account has its own library. Nothing is public unless you explicitly create a share link.
- **Flexible storage.** Store originals on local disk (default) or in Cloudflare R2 (S3-compatible). Thumbnails/previews/HLS and the SQLite DB stay on local disk for speed.
- **Single process, simple deployment.** Fastify server + SQLite (WAL) + optional in-process background worker; the built React app is served by the same server. `docker compose up -d --build` is all you need.

## Features

**Library**
- Drag-and-drop or picker uploads with per-file progress, parallel uploads and automatic duplicate detection (SHA-256).
- Gallery with thumbnails and previews, infinite scroll, full-text search (SQLite FTS5 over names, descriptions, tags, people, camera/place), filters by kind (photos / videos / audio / other files), favorites, album, tag, person and date range, plus sorting.
- Selection mode with bulk actions: favorite, add to album, tag, download as ZIP, move to trash and remove from an album.
- Full-screen lightbox with zoom & pan, keyboard navigation, favorite, share, download, move to trash and a details panel: EXIF camera/lens/exposure data, GPS coordinates with "Show on map", description, tags, people, rating and technical info (dimensions, MIME, SHA-256).

**Organize**
- **Albums** with cover thumbnails, inline rename, description, sharing and deletion.
- **Tags** and **People** with inline management; people get face-cover thumbnails from their files.
- **Map**: every photo/video with GPS EXIF is plotted on an OpenStreetMap/Leaflet map with thumbnail pins, popups, preview and download links.

**Share**
- Per-file and per-album share links with optional expiry date/time, maximum view count, password protection and a download toggle.
- Public gallery page (`/s/<token>`) with a clean brand-only viewer: single-file shares open straight in the viewer, album shares show the gallery plus "Download all (.zip)".
- Lock/unlock with password, view counting, revoke at any time, and a "Shared links" manager with Active / Inactive / All filters.
- Files in the trash and revoked links stop working; share tokens are random, unguessable and never sent in referrers.

**Manage**
- **Trash** with restore, delete forever and empty trash; removing the original from disk only happens on permanent delete.
- **Settings**: profile (name, email), password change (invalidates other sessions), active session list with "Sign out others", and an admin panel for app name and registration policy, plus server capabilities and storage/library statistics.

**Media handling**
- Images: `sharp` thumbnails (grid) and previews (lightbox), orientation-corrected.
- EXIF metadata via `exifr` (camera, lens, exposure, taken date, GPS, place).
- Videos: direct playback for browser-friendly formats; when a format is not natively playable and `ffmpeg`/`ffprobe` are available, Filezee generates a poster frame and produces an on-demand HLS stream (small derived copy). Originals are never re-encoded. Docker image ships with ffmpeg; without it, photos, files, downloads and sharing still work fully.

**Platform**
- Email + password accounts, first registered user becomes administrator. Rate-limited auth and unlock endpoints, origin checks on mutating requests, helmet security headers, strict share-link access checks.
- Installable PWA (manifest, icons, offline app-shell service worker) that never caches `/api/` responses or private media.
- Responsive dark UI usable on phones; works with React Router deep links because the server falls back to `index.html`.

## Quick start (Docker Compose)

Requirements: Docker Engine + Docker Compose v2.

```bash
cp .env.example .env      # optional: adjust port, PUBLIC_URL, limits...
docker compose up -d --build
```

Open `http://<server-ip>:3000`. On first launch the "Create an account" screen appears — the first account you create becomes the administrator. You can then disable further registrations in **Settings → Server administration** or with `ALLOW_REGISTRATION=false`.

All persistent data lives in the `filezee-data` named volume mounted at `/data`:

```
/data
├── filezee.db (+ -wal/-shm)   SQLite database
├── secret.key                 auto-generated secret (or set APP_SECRET)
├── uploads/                   originals (content-addressed, local driver)
├── cache/originals/           local cache of R2 originals (R2 driver, safe to delete)
├── derived/                   thumbnails, previews, posters, HLS segments
└── tmp/                       upload staging
```

When `STORAGE_DRIVER=r2`, original files are stored in your Cloudflare R2 bucket (key prefix `filezee/originals/...` by default). Derived media and the SQLite DB remain local under `/data`.

Run in the background, view logs, stop/remove:

```bash
docker compose logs -f filezee
docker compose restart filezee
docker compose down          # keeps the filezee-data volume
```

### Reverse proxy / HTTPS

Put Filezee behind Caddy, Nginx or Traefik for TLS and set:

- `PUBLIC_URL=https://photos.example.com` — used to build share links.
- `TRUST_PROXY=true` — trust `X-Forwarded-*` headers from your proxy so client IPs and rate limits are correct.
- Raise the proxy body limit (Nginx `client_max_body_size`, Caddy has none by default) to match `MAX_UPLOAD_MB` (default 4096 MB). Uploads are streamed to disk; the default server limit is intentionally generous for large videos.

Caddy example:

```
photos.example.com {
  reverse_proxy 127.0.0.1:3000
}
```

### Backup

Stop the app (or use SQLite's backup) and copy the whole volume:

```bash
docker compose stop
docker run --rm -v filezee-data:/data -v "$PWD:/backup" alpine \
  tar czf /backup/filezee-backup-$(date +%F).tar.gz -C /data .
docker compose start
```

## Local development

Requirements: Node.js 22+ (tested on Node 24), npm, and optionally `ffmpeg`/`ffprobe` on `PATH` for video features (not required).

```bash
npm install
npm run dev        # API on http://127.0.0.1:3000, web UI on http://localhost:5173 (proxies /api)
```

The dev server stores data in `./data` unless `DATA_DIR` is set. Other useful scripts:

```bash
npm run typecheck  # TypeScript checks for server and web
npm run build      # bundles server (esbuild) and web (Vite) into dist/
npm run start      # runs the production server from apps/server/dist (after build)
npm run worker     # runs the standalone background worker (for WORKER_INLINE=false)
npm run smoke -- http://127.0.0.1:3000   # end-to-end API smoke test (40 checks)
```

Without Docker, run a production build with:

```bash
npm run build
NODE_ENV=production PORT=3000 DATA_DIR=/var/lib/filezee npm start
```

On Windows PowerShell:

```powershell
$env:NODE_ENV='production'; $env:PORT='3000'; $env:DATA_DIR='C:\filezee-data'; npm start
```

## Configuration

All configuration is via environment variables. In Docker Compose, put the first group in `.env`; the rest can be added under `environment:` if needed.

| Variable | Default | Description |
| --- | --- | --- |
| `FILEZEE_PORT` | `3000` | Host port published by Docker Compose (maps to container port 3000). |
| `PUBLIC_URL` | *(empty)* | Public base URL for generated share links; if empty the request origin is used. |
| `ALLOW_REGISTRATION` | `true` | Initial value for whether new accounts may register (also editable in Settings). |
| `MAX_UPLOAD_MB` | `4096` | Maximum size of a single uploaded file in MB. |
| `SESSION_DAYS` | `30` | Browser sign-in lifetime in days. |
| `TRUST_PROXY` | `false` | Set `true` behind a trusted reverse proxy. |
| `WORKER_CONCURRENCY` | `2` | Parallel background media jobs. |
| `TRANSCODE_VIDEOS` | `true` | Allow on-demand HLS streaming copies for non-direct video formats. |
| `WORKER_INLINE` | `true` | Process media jobs inside the server process. Set `false` to run `npm run worker` / the `worker` compose profile instead. |
| `STORAGE_DRIVER` | `local` | Original-file storage: `local` (disk) or `r2` (Cloudflare R2 / S3-compatible). |
| `R2_ACCOUNT_ID` | *(empty)* | Cloudflare account ID (used to build the default R2 endpoint). |
| `R2_ACCESS_KEY_ID` | *(empty)* | R2 API token access key ID. |
| `R2_SECRET_ACCESS_KEY` | *(empty)* | R2 API token secret access key. |
| `R2_BUCKET` | *(empty)* | R2 bucket name for originals. |
| `R2_ENDPOINT` | `https://<account>.r2.cloudflarestorage.com` | Optional R2/S3 endpoint override. |
| `R2_PREFIX` | `filezee` | Key prefix inside the bucket. |
| `PORT` / `HOST` | `3000` / `0.0.0.0` | Server listen address. |
| `DATA_DIR` | `./data` (`/data` in Docker) | All persistent data (DB, derived media, temp, local originals/cache). |
| `APP_SECRET` | auto-generated | Override the secret stored in `DATA_DIR/secret.key` (min 16 chars). Setting it keeps sessions valid across instances. |
| `FFMPEG_PATH` / `FFPROBE_PATH` | `ffmpeg` / `ffprobe` | Custom binaries if not on `PATH`. |
| `WEB_DIST` | `apps/web/dist` | Location of the built web UI. |
| `LOG_LEVEL` | `info` | Pino log level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`). |
| `NODE_ENV` | `development` | Set `production` for the bundled build (Docker does this). |

### Optional separate worker (Docker Compose)

By default media jobs run inside the app container. To isolate them:

1. Set `WORKER_INLINE: "false"` on the `filezee` service.
2. Start with the worker profile: `docker compose --profile worker up -d --build`.

Both containers must share the same `/data` volume and `APP_SECRET` (or `secret.key` from the volume).

### Cloudflare R2 storage (optional)

By default originals are stored on local disk. To store originals in Cloudflare R2:

1. Create an R2 bucket and an API token with object read/write access to that bucket.
2. Set these environment variables (in `.env` for Docker Compose):

```bash
STORAGE_DRIVER=r2
R2_ACCOUNT_ID=<your-cloudflare-account-id>
R2_ACCESS_KEY_ID=<r2-access-key-id>
R2_SECRET_ACCESS_KEY=<r2-secret-access-key>
R2_BUCKET=<bucket-name>
# Optional:
# R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
# R2_PREFIX=filezee
```

Notes:
- Only **original files** go to R2. Thumbnails/previews/posters/HLS derivatives and the SQLite DB remain local under `DATA_DIR` (fast, and HLS/ffmpeg need local files).
- Filezee proxies downloads/range requests through the server so share-link permissions, passwords, expiry and download-disabled rules still apply.
- Keep `DATA_DIR` on a persistent local volume even when using R2.

## How it works

- **Server:** Fastify 5, TypeScript bundled with esbuild (`apps/server/src` → `apps/server/dist`). SQLite via `better-sqlite3` with WAL journaling and schema migrations. Uploads use `@fastify/multipart`, streamed to a temp file, hashed, then moved into content-addressed storage (`uploads/ab/cd/<sha256>`); a unique index on `(owner_id, hash)` reports duplicates instead of storing twice.
- **Background jobs:** a small SQLite-backed queue (`jobs` table) processed in-process (or by the standalone worker) for thumbnails, previews, EXIF extraction, video probing, posters and HLS packaging. Progress is visible on tiles ("Processing") and via `/api/health`.
- **Video streaming:** direct formats stream from `/api/files/:id/content` (with Range support) or the public equivalent. For others, the client asks the server to prepare HLS on demand (`POST .../hls`), polls until the playlist exists and plays it with hls.js. HLS data lives under `derived/hls/` and is an off-browser, lower-bitrate derivative — the original file is never modified or re-encoded.
- **Auth & security:** passwords hashed with scrypt; sessions are opaque random tokens stored hashed in SQLite and sent as an `HttpOnly`, `SameSite=Lax` cookie (`fz_session`, `Secure` when served over HTTPS via `PUBLIC_URL`/`TRUST_PROXY`). Mutating `/api/*` requests with an `Origin` header are rejected unless they are same-origin. Share links can be password-protected (unlock sets a per-share, per-browser grant cookie), expire, have view limits and an optional download flag enforced on every public endpoint (thumb, preview, content, download, zip, HLS).
- **Web:** React 19 + React Router 7 + TanStack Query + Tailwind CSS v4 + hls.js + Leaflet, built with Vite. Dark, responsive UI with keyboard shortcuts in the viewer.
- **Map tiles:** loaded directly from `tile.openstreetmap.org` (both light and dark UI use the standard tiles with a CSS dark filter). The server sets `Referrer-Policy: strict-origin-when-cross-origin` so the tile server receives only the site origin, never share-link paths. If you need different or self-hosted tiles, change the URL in `apps/web/src/pages/MapPage.tsx`.

## Project layout

```
apps/
  server/            Fastify API, SQLite schema + migrations, worker, smoke test
    src/routes/      auth, upload, files, albums, tags, persons, shares, public, misc
    src/lib/         storage, media, worker, queue, auth, zip, serving helpers
    scripts/         build.mjs (esbuild), smoke.mjs (E2E API checks)
  web/               React SPA
    src/pages/       Auth, Library, Albums, People, Map, Shares, Share, Trash, Settings, 404
    src/components/  AppShell, Uploader, PhotoGrid, Lightbox, ShareDialog, dialogs...
    src/lib/         api client, auth, media context, types, formatters
    public/          manifest.webmanifest, sw.js, icons
Dockerfile           multi-stage build; runtime includes ffmpeg + production deps
docker-compose.yml   app (+ optional worker profile) with persistent volume
```

## Notes and limitations

- Single-account libraries: each account has its own files, albums, tags, people and shares. The administrator can change app-level settings; there is no cross-user sharing inside one server (use share links).
- SQLite and the content-addressed store are designed for a single app instance. Do not run multiple replicas against the same data directory.
- The map uses the public OpenStreetMap tile service; heavy usage should switch to your own tile provider.
- HLS generation requires `ffmpeg` with libx264/AAC (present in the Docker image). Without ffmpeg, such videos still download as originals but may not play in browsers that lack codec support.
- There is no password-reset email flow (no mail server). If an account password is lost, use the admin account to manage the server or reset the database manually.
