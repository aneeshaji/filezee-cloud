# Filezee Laravel API (Auth + Share Permissions)

This folder contains a Laravel backend for the requested features:
- user signup/login/logout (API token auth via Sanctum)
- admin account (seeded)
- share links with friend permissions: `view`, `edit`, `owner`

It is separate from the existing Node/Filezee app in the repo root.

## Requirements

- PHP 8.2+ (tested with PHP 8.3)
- Composer
- MySQL/MariaDB (recommended for cPanel) or SQLite

## Setup

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
```

Configure `.env`:

```env
APP_NAME=Filezee
APP_URL=https://your-domain.com

# MySQL example (cPanel)
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=your_db
DB_USERNAME=your_user
DB_PASSWORD=your_password

# Default admin account (created/updated by seeder)
ADMIN_NAME=Administrator
ADMIN_EMAIL=admin@filezee.local
ADMIN_PASSWORD=ChangeMe123!
```

Then run migrations and seed:

```bash
php artisan migrate
php artisan db:seed
```

This creates/updates the admin account.

## API endpoints

All protected endpoints require:

```http
Authorization: Bearer <token>
Accept: application/json
```

### Auth

- `POST /api/auth/register` — body: `name`, `email`, `password`, `password_confirmation`
- `POST /api/auth/login` — body: `email`, `password`
- `POST /api/auth/logout` — auth required
- `GET /api/auth/me` — auth required

Register/login response:

```json
{
  "user": { "id": 1, "name": "...", "email": "...", "role": "admin|user", "is_admin": true },
  "token": "..."
}
```

### Share links

- `GET /api/share-links` — auth required; lists owned links and links shared with you
- `POST /api/share-links` — auth required; create link
  - body: `title?`, `target_url?`, `default_permission?` (`view|edit|owner`), `expires_at?`
- `GET /api/shares/{token}` — public token lookup; returns target/permission for the current user (if authenticated)
- `DELETE /api/share-links/{id}` — auth required; owner/admin/owner-permission only (revokes link)

### Friend permissions

- `POST /api/share-links/{id}/permissions` — auth required; owner/admin/owner-permission
  - body: `email` or `user_id`, `permission` (`view|edit|owner`)
- `PATCH /api/share-links/{id}/permissions/{permissionId}` — update permission
- `DELETE /api/share-links/{id}/permissions/{permissionId}` — remove permission

Permission meanings:
- `view` — can view the shared link/resource
- `edit` — can edit (app/resource-level behavior can use this)
- `owner` — can manage share permissions and revoke the link

## cPanel notes

- Use a PHP version compatible with Laravel (8.2+).
- Point the domain/subdomain document root to `backend/public`.
- Set `.env` DB credentials to the cPanel MySQL database/user.
- The CI deploy does not upload `vendor/` or run migrations; after the deploy, run the following on the server (SSH/Terminal), from the `backend` directory:
  1. `composer install --no-dev` (creates `vendor/`)
  2. `php artisan migrate --force`
  3. `php artisan db:seed --force`
- Set `APP_URL` to your real HTTPS URL so generated share URLs are correct.
- For production: `APP_ENV=production`, `APP_DEBUG=false`.

## Quick local test

```bash
php artisan serve --host=127.0.0.1 --port=8010
```
