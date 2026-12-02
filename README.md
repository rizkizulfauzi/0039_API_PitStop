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


## Progress 3 Desember 2026

Customer CRUD dan Vehicle CRUD API tersedia untuk integrasi Android. Android Customer memakai list, create, update, delete. Vehicle list Android sudah memakai endpoint API; form kendaraan masih tahap berikutnya.
