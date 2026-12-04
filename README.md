# PitStop API

REST API Node.js/Express untuk aplikasi PitStop (SRS v1.0 — 20240140039).
Database MySQL 8.0 dengan 8 tabel sesuai Appendix D, seluruh primary key `CHAR(36)` UUID.

## Menjalankan

```bash
cp .env.example .env          # sesuaikan kredensial MySQL
mysql -u root -p < database/schema.sql
npm install
npm run seed                  # data demo + akun admin/mekanik
npm start                     # http://localhost:3000/api/v1
```

Akun demo hasil seed:

| Peran | Email | Kata sandi |
|---|---|---|
| Admin | admin@pitstop.local | Admin12345 |
| Mekanik | mekanik@pitstop.local | Mekanik12345 |

## Skema basis data (Appendix D)

`users`, `refresh_tokens`, `categories`, `spare_parts`, `customers`, `vehicles`,
`service_records`, `service_parts` — UUID `CHAR(36)`, `CHECK` constraint untuk
harga/stok/odometer/tahun, dan `ON DELETE RESTRICT` pada relasi induk.

## Endpoint

| Method | Endpoint | Akses |
|---|---|---|
| POST | `/auth/register` | publik (akun nonaktif) |
| POST | `/auth/login` | publik (403 bila nonaktif) |
| POST | `/auth/refresh` | publik (rotasi token) |
| POST | `/auth/logout` | terautentikasi |
| GET | `/auth/me` | terautentikasi |
| GET/POST/PUT/DELETE | `/users` | Admin |
| GET | `/categories` | Admin & Mekanik |
| POST/PUT/DELETE | `/categories` | Admin |
| GET | `/spare-parts` | Admin & Mekanik (search, `low_stock`, paginasi) |
| POST/PUT | `/spare-parts` | Admin & Mekanik |
| DELETE | `/spare-parts` | Admin |
| GET/POST/PUT/DELETE | `/customers` | Admin |
| GET/POST/PUT/DELETE | `/vehicles` | Admin |
| GET/POST/DELETE | `/services` | Admin |
| GET | `/dashboard/summary` | Admin |
| GET | `/exports/spare-parts.csv` | Admin |
| GET | `/exports/services.csv` | Admin |

Detail kontrak dan aturan bisnis ada pada komentar `REQ-*` di setiap controller.

## Aturan penting

- Access token 15 menit, refresh token 7 hari, refresh token dirotasi dan di-revoke saat logout.
- Registrasi mandiri selalu `Mekanik` + `is_active = false` sampai diaktifkan Admin.
- Admin tidak dapat menonaktifkan/menghapus akunnya sendiri.
- `POST /services` menghitung `total_cost` di server, mengunci baris stok dengan
  `SELECT ... FOR UPDATE`, dan melakukan `ROLLBACK` penuh + HTTP 409 bila stok kurang.
- Penghapusan servis mengembalikan stok sparepart dalam satu transaksi.

## Pengujian

```bash
npm test
```

25 pengujian integrasi (`node:test`) mencakup autentikasi, rotasi/revoke token,
aktivasi akun, RBAC, validasi, transaksi stok, paginasi, dashboard, ekspor CSV,
serta aturan `ON DELETE RESTRICT`. Pengujian memerlukan database `pitstop` yang aktif.

## Struktur

```text
src/
├── app.js, server.js
├── config/        env + connection pool + helper transaksi
├── middleware/    auth (JWT + RBAC), error handler
├── utils/         ApiError, validasi input, parsing JSON
└── modules/       auth, users, categories, spare-parts, customers, vehicles,
                   services, dashboard, exports
database/schema.sql, scripts/seed.js, test/api.test.js
```
