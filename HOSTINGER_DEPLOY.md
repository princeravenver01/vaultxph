# VaultX PH — Hostinger Beta Deployment Guide

## Domains
- **User Portal:** `https://vaultxph.vip`
- **Admin Console:** `https://admin.vaultxph.vip` (auto-routes `/` to `/admin` or `/admin/login`)

---

## 1. Hostinger MySQL Database Setup
1. Log in to **Hostinger hPanel** → **Databases** → **Management**.
2. Create a new MySQL database (e.g. `u123456789_vaultxph`), database user, and password.
3. Open **phpMyAdmin** for that database and import [`database/schema.sql`](./database/schema.sql) (or simply start the Node app — `server/index.js` auto-creates missing tables and seeds `superadmin`, `admin`, and `user` on first boot).

> **Default Seeded Accounts (change passwords after login):**
> - **Super Admin:** `superadmin` / `Password123!`
> - **Admin:** `admin` / `Password123!`
> - **Member:** `user` / `Password123!`

---

## 2. Hostinger Node.js Web App Deployment
1. In **Hostinger hPanel** → **Websites** → **Node.js** (or **Git / File Manager**):
   - Upload the project (or connect your Git repo).
   - **Node.js Version:** `18.x` or `20.x`
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start` (`node server/index.js`)
2. Set **Environment Variables** in Hostinger hPanel (see [`.env.production.example`](./.env.production.example)):
   - `NODE_ENV=production`
   - `PORT=5000` (or Hostinger's assigned `PORT`)
   - `DB_DRIVER=mysql`
   - `DB_HOST=localhost`
   - `DB_PORT=3306`
   - `DB_NAME=<your_hostinger_db_name>`
   - `DB_USER=<your_hostinger_db_user>`
   - `DB_PASSWORD=<your_hostinger_db_password>`
   - `SMTP_HOST=smtp.hostinger.com`
   - `SMTP_PORT=465`
   - `SMTP_SECURE=true`
   - `SMTP_USER=noreply@vaultxph.vip`
   - `SMTP_PASS=VUVUKa2026!`
   - `SMTP_FROM="VaultX PH <noreply@vaultxph.vip>"`

---

## 3. Domain & Subdomain Routing (`vaultxph.vip` & `admin.vaultxph.vip`)
1. Point **both** `vaultxph.vip` (and `www.vaultxph.vip`) **and** `admin.vaultxph.vip` to the same Hostinger Node.js application (via **Subdomains** / **DNS / Reverse Proxy**).
2. Enable **SSL (HTTPS)** for both `vaultxph.vip` and `admin.vaultxph.vip`.
3. `client/src/App.jsx` automatically detects `admin.*` hostnames and routes `https://admin.vaultxph.vip/` directly to the Admin Console (`/admin` / `/admin/login`), while `https://vaultxph.vip/` serves the User Registration, Login, and Member Dashboard.

---

## 4. Health Check
After starting the app, visit:
- `https://vaultxph.vip/api/health` → should return `{ "status": "ok", "service": "vaultxph-api", "db": { "driver": "mysql", "connected": true } }`

