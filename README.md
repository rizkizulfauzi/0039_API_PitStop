# PitStop API

Backend REST API Node.js/Express untuk MySQL pitstop.

## Endpoint

Auth, customers, vehicles, categories, suppliers, services, spareparts, service-jobs, job-attributes, service-parts, stock-movements, reports.

## Auth

JWT access token, rotating refresh token, bcrypt password hashing, role admin/mekanik.

## Run

```bash
npm install
npm test
npm start
```

Android memakai API backend. Customer CRUD dan Vehicle CRUD API tersedia. `.env` dan node_modules di-ignore Git.


## Progress Awal Backend

Backend Express/MySQL dibangun bertahap setelah fondasi UI:

- Auth JWT, refresh token, bcrypt, dan role admin/mekanik.
- Customer dan vehicle CRUD API.
- Supplier, category, service, sparepart, service-job, stock movement, job attributes, service-parts, dan reports.
- Database MySQL `pitstop` dan route API `/api/v1`.

Commit backend penting:

```text
8d9f06a feat: bootstrap PitStop API auth foundation
97f3d9a feat: add customer and supplier CRUD API
99e3e98 feat: add vehicle and category CRUD API
54b22b4 feat: add category and service API foundations
e79ddcd feat: complete service job CRUD and status API
854932e feat: add admin reports API
52645e3 fix: harden authentication and refresh token rotation
eea6fd5 fix: support bcrypt authentication for Android login
```

## Progress 3 Desember 2026

Customer CRUD dan Vehicle CRUD API tersedia untuk integrasi Android. Android Customer memakai list, create, update, delete. Vehicle list Android sudah memakai endpoint API; form kendaraan masih tahap berikutnya.
