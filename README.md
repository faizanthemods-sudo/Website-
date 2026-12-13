# Malika Project — Hostinger MySQL + Express + React Edition

A full-stack Node.js, Express, MySQL (`mysql2`), JWT, and React (Vite + Tailwind CSS) application built for **Hostinger Node.js Web App Hosting** with server-side **ImgBB** media uploads.

---

## Architecture Overview

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS (`src/`)
- **Backend**: Node.js + Express (`server.ts`, `server/routes/`, `server/controllers/`, `server/models/`, `server/middleware/`, `server/config/`)
- **Database**: MySQL / MariaDB via `mysql2/promise` connection pool (`database/schema.sql`, `database/seed.sql`)
- **Authentication**: `bcryptjs` password hashing (10 salt rounds) + signed JWT (`HttpOnly` cookie for reload persistence + in-memory `Authorization: Bearer` header)
- **Image Uploads**: Multer memory upload → Express `POST /api/upload` → ImgBB REST API (keeping `IMGBB_API_KEY` strictly on the server) → metadata saved in MySQL `uploaded_images`

---

## MySQL Database Setup

1. Create a MySQL database and user in Hostinger **hPanel → Databases → Management**.
2. Import the schema and starter data (via phpMyAdmin or SSH CLI):
   ```bash
   mysql -u your_mysql_user -p your_mysql_database < database/schema.sql
   mysql -u your_mysql_user -p your_mysql_database < database/seed.sql
   ```
   > **Auto-Schema Bootstrap**: On startup, `server/config/db.ts` also runs `CREATE TABLE IF NOT EXISTS` automatically so missing tables are created safely if the database is empty.
3. **First Admin Account**: No default passwords are stored in code or SQL. After starting the server, open the site and use **"Claim Admin"** on the login card (available only when zero admin accounts exist) to register the first administrator account securely.

---

## Environment Variables (`.env`)

Copy `.env.example` to `.env` and fill in your credentials:

```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=your_mysql_user
DB_PASSWORD=your_mysql_password
DB_NAME=your_mysql_database

JWT_SECRET=your_secure_jwt_secret
IMGBB_API_KEY=your_imgbb_api_key

PORT=3000
CLIENT_URL=https://yourdomain.com
VITE_API_URL=/api
```

> When frontend and backend run from the same Hostinger Node.js server (`npm start`), set `VITE_API_URL=/api` (or omit it). Set `VITE_API_URL=https://api.yourdomain.com/api` only if hosting frontend and backend on separate domains.

---

## Local Development

```bash
npm install
npm run dev
```

- Express + Vite dev server listens on `http://localhost:3000`.

---

## Hostinger Node.js Deployment Steps

1. Upload the repository or connect your GitHub repository in Hostinger **Websites → Node.js**.
2. Configure environment variables (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`, `IMGBB_API_KEY`, `NODE_ENV=production`, `CLIENT_URL`).
3. Set Hostinger build and start commands:
   - **Build command**: `npm install && npm run build`
   - **Start command**: `npm start` (runs `tsx server.ts`)
4. Import `database/schema.sql` and `database/seed.sql` into your Hostinger MySQL database.
5. Open your domain and claim the initial Admin account from the Login screen.

---

## ImgBB Server-Side Upload Flow

1. Frontend components send `multipart/form-data` (`image` file + `category`) to `POST /api/upload` using `uploadImageToImgBB(file, category)`.
2. Express `requireAuth` validates the JWT session, and `multer` enforces a **5 MB limit** and allowed MIME types (`image/jpeg`, `image/png`, `image/webp`, `image/gif`).
3. `server/controllers/uploadController.ts` uploads the buffer to `https://api.imgbb.com/1/upload` using `process.env.IMGBB_API_KEY`.
4. The returned ImgBB URL (`https://...`) and delete metadata are saved in the `uploaded_images` MySQL table, and `{ ok: true, id, url, viaImgBB: true }` is returned to the client.

---

## API Route Reference

### Health & Public Bootstrap
- `GET /api/health` — Checks MySQL connection and `IMGBB_API_KEY` status
- `GET /api/public/bootstrap` — Returns active plans, public payment method names/logos, safe platform settings, and `hasAdmin` flag

### Authentication (`/api/auth`)
- `GET /api/auth/admin-bootstrap-status` — Checks whether an admin account already exists
- `POST /api/auth/bootstrap-admin` — Creates the initial admin account (409 if an admin already exists)
- `POST /api/auth/resolve-referral` — Validates an invite/referral code
- `POST /api/auth/register` — Registers a user (`bcryptjs` hash + optional signup bonus + JWT cookie/token)
- `POST /api/auth/login` — Authenticates with phone + password (upgrades legacy hashes automatically to `bcryptjs`)
- `GET /api/auth/me` — Validates active JWT session and returns the current user
- `POST /api/auth/logout` — Clears the `HttpOnly` auth cookie

### State Sync & Media
- `GET /api/state` — Authenticated scoped MySQL state (admins receive full data; normal users receive only their own records, approved proofs, and privacy-masked 3-level downline details)
- `POST /api/state` — Transactional MySQL persistence enforcing server-side role and balance rules
- `POST /api/upload` — Authenticated server-side ImgBB image upload (`multipart/form-data`)

### Support Live Chat
- `GET /api/chat/messages?threadUserId=...` — Fetch messages for own thread (or any thread for admin)
- `POST /api/chat/send` — Send text or image chat message with thread ownership checks

### Resource Endpoints (Authenticated / Admin-Guarded)
- `GET /api/plans`, `POST /api/plans`, `PUT /api/plans/:id`, `DELETE /api/plans/:id`
- `GET /api/payment-methods`, `POST /api/payment-methods`, `PUT /api/payment-methods/:id`, `DELETE /api/payment-methods/:id`
- `GET /api/deposits`, `POST /api/deposits`, `PATCH /api/deposits/:id/review`
- `GET /api/withdrawals`, `PATCH /api/withdrawals/:id/review`
- `GET /api/proofs`, `DELETE /api/proofs/:id`
- `POST /api/promos/redeem`, `GET /api/promos`, `POST /api/promos`, `DELETE /api/promos/:id`
- `GET /api/admin/users`, `PATCH /api/admin/users/:id`, `GET /api/admin/settings`, `PUT /api/admin/settings`

---

## Supabase → MySQL Migration Notes

- Replaced `@supabase/supabase-js` and `supabase_schema.sql` with `mysql2/promise` connection pooling and 14 relational InnoDB tables (`database/schema.sql`).
- Promoted fields previously stored inside the `malika_app_state` JSON blob (`promo_codes`, `platform_settings` tax/discount/poster columns, `user_plans` leader targets, `withdrawals` advance-tax proof fields) into typed MySQL columns and tables.
- Added `profiles` (1:1 user payout bindings & WhatsApp reward verification) and `uploaded_images` (ImgBB upload tracking).
- Replaced client-side SHA-256 auth and browser-held ImgBB keys with Express `bcryptjs` + JWT auth and server-side `/api/upload`.
