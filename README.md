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

## Pembaruan 4 Desember 2026 — Implementasi SRS v1.0

Bagian ini ditambahkan; riwayat di bawah tidak diubah.

Backend sekarang mengikuti SRS v1.0 (Appendix D): **8 tabel** dengan primary key UUID `CHAR(36)`
(`users`, `refresh_tokens`, `categories`, `spare_parts`, `customers`, `vehicles`,
`service_records`, `service_parts`). Tabel `suppliers`, `services`, `service_jobs`,
`job_attributes`, dan `stock_movements` dari rancangan sebelumnya dihapus karena tidak ada di SRS.

### Setup

```bash
cp .env.example .env          # sesuaikan kredensial MySQL
mysql -u root -p < database/schema.sql
npm install
npm run seed                  # data demo + akun admin/mekanik
npm start                     # http://localhost:3000/api/v1
```

Akun demo: `admin@pitstop.local / Admin12345` dan `mekanik@pitstop.local / Mekanik12345`.

### Endpoint SRS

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

Aturan bisnis ditandai komentar `REQ-*` pada setiap controller.

### Aturan penting

- Access token 15 menit, refresh token 7 hari, rotasi + revoke saat logout.
- Registrasi mandiri selalu `Mekanik` + `is_active = false` sampai diaktifkan Admin.
- Admin tidak dapat menonaktifkan/menghapus akunnya sendiri.
- `POST /services` menghitung `total_cost` di server, mengunci stok `SELECT ... FOR UPDATE`,
  `ROLLBACK` penuh + HTTP 409 bila stok kurang.
- Hapus servis mengembalikan stok sparepart dalam satu transaksi.

### Pengujian

```bash
npm test
```

25 pengujian integrasi (`node:test`): autentikasi, rotasi/revoke token, aktivasi akun, RBAC,
validasi, transaksi stok, paginasi, dashboard, ekspor CSV, dan aturan `ON DELETE RESTRICT`.

### Struktur terbaru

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

### Membuat akun dari terminal (disarankan)

Akun harus punya `password_hash` bcrypt. Cara paling aman:

```bash
npm run user:create -- --email nama@pitstop.local --password Rahasia123 --role Admin --name "Nama Lengkap"
# opsi lain: --role Mekanik, --inactive (buat tanpa langsung aktif)
```

Perintah ini membuat akun baru atau memperbarui akun yang sudah ada (password, peran, status).

### Akun hasil insert manual di database

Kalau akun dimasukkan langsung lewat phpMyAdmin/SQL dengan **password biasa** (bukan hash bcrypt),
login tetap bisa: server mencocokkan password tersebut lalu otomatis meng-upgrade kolom
`password_hash` menjadi bcrypt. Setelah itu password tersimpan aman.

Pesan error login sekarang dibedakan supaya mudah didiagnosis:

| Kondisi | HTTP | Pesan |
|---|---|---|
| Email tidak ada di tabel users | 401 | `Email belum terdaftar...` |
| Password tidak cocok | 401 | `Kata sandi salah.` |
| Akun ada tapi `is_active = 0` | 403 | `Akun belum diaktifkan oleh Admin.` |

### Menjalankan pengujian tanpa mengganggu data demo

`schema.sql` memakai `USE pitstop`, jadi untuk database uji jalankan tanpa dua baris itu:

```bash
mysql -u root -e "CREATE DATABASE IF NOT EXISTS pitstop_test CHARACTER SET utf8mb4;"
sed '/^CREATE DATABASE/d;/^USE pitstop;/d' database/schema.sql | mysql -u root pitstop_test
DB_NAME=pitstop_test npm run seed
DB_NAME=pitstop_test npm test
```

Selalu jalankan `mysql -u root < database/schema.sql` (tanpa nama database) agar tidak salah sasaran.

### Backup & restore database

```bash
npm run db:backup
# -> backups/pitstop-YYYYMMDD-HHmmss.sql (maksimal 10 berkas terakhir disimpan)
```

Restore:

```bash
mysql -u root -e "CREATE DATABASE IF NOT EXISTS pitstop CHARACTER SET utf8mb4;"
mysql -u root pitstop < backups/pitstop-XXXXXXXXXXXXXX.sql
```

`database/schema.sql` sekarang **tidak menghapus data** (semua `CREATE TABLE IF NOT EXISTS`).
Untuk mengosongkan database secara sengaja:

```bash
mysql -u root < database/reset.sql   # DROP DATABASE pitstop
mysql -u root < database/schema.sql  # buat ulang tabel kosong
npm run seed
```

Jika MySQL (XAMPP) mati, backend membalas HTTP 503 dengan pesan
"Database tidak dapat diakses" — bukan error 500 yang membingungkan.

### Backend menunjuk ke MySQL atau MariaDB?

Backend mengikuti `Backend/.env`, jadi bisa dipakai untuk **MySQL 8.0 (service MySQL80)** maupun
MariaDB XAMPP — asalkan host/port/user/password benar.

```bash
npm run db:check
```

Perintah ini menampilkan versi server, port, daftar tabel, dan akun yang ada. Kalau gagal konek,
pesannya menunjukkan variabel mana yang harus diperbaiki.

Catatan: MySQL80 dan MariaDB XAMPP sama-sama memakai port 3306, jadi **hanya satu yang bisa jalan**.
Kalau memakai MySQL80: hentikan MySQL di XAMPP Control Panel, lalu `services.msc` → `MySQL80` → Start.

### Migrasi dari skema lama (12 tabel) ke skema SRS (8 tabel)

Kalau database `pitstop` sudah berisi data dari versi backend lama (id `BIGINT`, role `admin/mekanik`,
tabel `spareparts`/`service_jobs`), jalankan:

```bash
npm run db:backup          # selalu backup dulu
npm run db:migrate-legacy
```

Skrip migrasi:
- meng-rename tabel lama menjadi `legacy_*` (tidak ada DROP / tidak ada data hilang),
- membuat 8 tabel skema SRS,
- menyalin users, customers, vehicles, categories, spareparts, service_jobs, service_parts,
- memetakan peran `admin`→`Admin`, `mekanik`→`Mekanik` dan mempertahankan hash password lama
  (SHA-256 tetap bisa login, lalu otomatis di-upgrade ke bcrypt).

### Kesesuaian dengan SRS revisi terakhir (PitStop_SRS_0039-4)

Laporan lengkap ada di [`docs/srs-alignment.md`](docs/srs-alignment.md):

- 22/22 kebutuhan fungsional terpenuhi
- 8 tabel & 7 relasi sesuai **Appendix D.9 (RAT)**, termasuk `ON DELETE`
  (CASCADE hanya pada `users→refresh_tokens` dan `service_records→service_parts`)
- Revisi -4 tidak menambah kebutuhan fungsional; yang bertambah adalah dokumentasi RAT
  dan penegasan aturan hapus — keduanya sudah diterapkan di skema ini
- Sisa satu syarat: paginasi daftar pelanggan/kendaraan/pengguna (SRS 5.1)


---

### Pembaruan 5 Desember 2026 — paginasi penuh, kesesuaian 100%

- Seluruh endpoint daftar kini menerima `?page=&limit=` dan mengembalikan
  `{ items, total, page, limit }`: `/services`, `/spare-parts`, `/customers`,
  `/vehicles`, `/users`. `limit` dibatasi 1–200 lewat `pageParams`.
- `GET /vehicles/:id` dipakai layar detail kendaraan, jadi tidak lagi bergantung
  pada isi halaman pertama daftar.
- Tes integrasi **25 → 29**: paginasi pelanggan, kendaraan, pengguna (termasuk
  filter `role`), dan pembatasan `limit` di atas batas atas.
- `docs/srs-alignment.md` diperbarui: 22/22 REQ, 8/8 tabel, 7/7 relasi D.9,
  9/9 non-fungsional — **100%** sesuai SRS.
- Verifikasi: `npm test` 29/29 lulus; `GET /customers?limit=1` →
  `{"items":[…],"total":1,"page":1,"limit":1}`.


---

### Pembaruan 5 Desember 2026 (lanjutan) — audit SRS-0039-2 & pengujian tuntas

- SRS revisi `PitStop_SRS_0039-2.pdf` (26 halaman) dibandingkan otomatis dengan revisi -4:
  **18 kode REQ identik**, Appendix D sama, perbedaan hanya penomoran bagian — tidak ada
  kebutuhan baru yang perlu dikodekan.
- Tes integrasi **29 → 33**, menambah bukti untuk REQ yang sebelumnya hanya diuji manual:
  `DELETE /users` akun sendiri → 409 (REQ-USR-03), hapus kendaraan yang punya riwayat servis
  → 409 (REQ-VEH-03), hapus sparepart yang sudah dipakai → 409 (REQ-SPR-03), dan filter
  `?low_stock=true` hanya mengembalikan `stock <= min_stock` (REQ-SPR-01).
- `docs/srs-alignment.md` disesuaikan (33 tes, status butir 6).


---

### Pembaruan 6 Desember 2026 — lampirkan ulang foto bukti

- Endpoint baru `PUT /api/v1/services/:id/photo` (khusus Admin) untuk mengisi atau mengganti
  `photo_path` tanpa menyentuh data servis lain; `photo_path: null` melepas foto, id tidak ada → 404.
- Menjawab kasus nyata: foto bukti hanya disimpan di penyimpanan internal aplikasi
  (REQ-SRV-04), jadi ketika data aplikasi dibersihkan atau aplikasi dipasang ulang, berkasnya
  hilang sementara database masih menyimpan nama berkasnya.
- Tes integrasi **33 → 34**.


---

### Pembaruan 6 Desember 2026 (lanjutan) — skema bersih 8 tabel

- Skema `pitstop` sebelumnya menyimpan 12 tabel sisa skema lama ber-prefix `legacy_*`
  (`legacy_users`, `legacy_services`, `legacy_suppliers`, `legacy_stock_movements`, …).
  Aplikasi tidak pernah menyentuhnya, tetapi membuat jumlah tabel tidak lagi 8 sesuai Appendix D.
- Prosedur yang dijalankan (aman & reversibel):
  1. `npm run db:backup` → `backups/pitstop-<stamp>.sql` (semua 20 tabel).
  2. `mysqldump` 12 tabel `legacy_*` → `backups/legacy-arsip-<stamp>.sql`.
  3. `DROP TABLE legacy_*` hanya setelah arsip terverifikasi (12 `CREATE TABLE` + data).
- Hasil: **tepat 8 tabel** (users, refresh_tokens, categories, spare_parts, customers,
  vehicles, service_records, service_parts), 7 relasi Appendix D.9 tetap utuh, dan jumlah
  baris tidak berubah. Semua endpoint diuji ulang: 200.
- Pemulihan bila dibutuhkan: `mysql -u root pitstop < backups/legacy-arsip-<stamp>.sql`.


---

### Perbaikan 24 Desember 2026 — login gagal 500 setelah MySQL restart

- **Gejala:** aplikasi menampilkan "Terjadi kesalahan pada server" saat login, padahal email ada.
- **Penyebab:** proses `node src/server.js` sudah berjalan lama (sejak 6 Des) sementara MySQL
  di-restart di tengah jalan. Koneksi lama di pool sudah mati, sehingga query pertama
  (login) melempar `PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR` dan handler jatuh ke HTTP 500.
- **Perbaikan:**
  - `pool` memakai `enableKeepAlive` + `keepAliveInitialDelay: 0`.
  - `query()` mengulang sekali dengan koneksi baru bila error-nya koneksi mati
    (`PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR`, `PROTOCOL_CONNECTION_LOST`, `ECONNRESET`, `EPIPE`,
    `ER_SERVER_SHUTDOWN`).
  - `error.js` memetakan kode-kode itu ke **503** "Database tidak dapat diakses" dengan pesan
    yang tidak lagi menyebut XAMPP.
- **Catatan:** restart `node src/server.js` setelah `db:check` gagal atau MySQL di-restart.
- Tes integrasi tetap **34/34 lulus**.


### Akun yang aktif di database saat ini (24 Desember 2026)

| Peran | Email | Kata sandi |
|---|---|---|
| Admin | `admin@pitstop.test` | `Admin12345` |
| Mekanik | `mekanik@pitstop.com` | `Mekanik12345` |

> `admin@pitstop.local` / `mekanik@pitstop.local` hanya ada di database hasil `npm run seed`
> (database baru). Di database `pitstop` yang dipakai sehari-hari, dua akun di atas yang ada.


---

### Audit validasi 24 Desember 2026

**Backend — dua celah nyata ditemukan & diperbaiki:**
- `service_date` mustahil (mis. `2026-13-40`, `2026-02-30`) dulu lolos validasi regex dan
  berakhir HTTP 500 dari MySQL. `isIsoDate` sekarang memeriksa tanggal kalender sungguhan
  dan membalas 400 "Tanggal servis tidak valid".
- Nomor polisi `AB 1234 QA` dan `AB1234QA` dulu dianggap dua kendaraan berbeda.
  `assertPlateUnique` kini membandingkan `UPPER(REPLACE(plate_number,' ',''))`, jadi
  perbedaan spasi dan huruf besar/kecil dianggap duplikat (REQ-VEH-02).

**Yang sudah benar dan dibuktikan dengan probe 93 cek API (DB QA terpisah):**
- Email unik case-insensitive & di-trim (register, admin buat pengguna, update pengguna);
  email yang tidak valid → 400; password < 8 → 400; role selain Admin/Mekanik → 400.
- Nama kategori unik case-insensitive dan di-trim (buat & ubah) → 409.
- SKU sparepart unik case-insensitive dan di-trim (buat & ubah) → 409.
- Plat unik, tahun 1980–tahun depan, merek/model/tipe mesin wajib, pelanggan valid.
- Servis: tanggal, odometer ≥ 0 bulat, biaya ≥ 0, qty ≥ 1 bulat, sparepart ganda ditolak,
  stok kurang → 409, `extra_details` harus objek JSON.
- RBAC Mekanik: 403 pada /users, /customers, /vehicles, /services; boleh lihat & tambah sparepart.

**Tes integrasi: 34 → 38** (email unik, plat unik beda spasi, tanggal mustahil, dashboard
hanya menghitung bulan berjalan).


---

### Pemeriksaan akhir 24 Desember 2026 — semua fitur normal

Seluruh alur diuji ulang pada database `pitstop` yang sebenarnya (8 tabel, 2 akun):

| Modul | Hasil |
|---|---|
| Autentikasi (login, logout, rotasi refresh token) | normal |
| Beranda (4 KPI, pendapatan, servis terbaru, peringatan stok) | normal, angka dari server |
| Servis (daftar, detail, foto bukti, tambah, hapus + stok kembali) | normal |
| Sparepart (daftar, cari, filter stok menipis, tambah/ubah/hapus) | normal |
| Kategori (tambah/ubah/hapus, validasi nama unik) | normal |
| Pelanggan → Kendaraan → Detail (spesifikasi JSON) | normal |
| Pengguna (tambah, aktivasi, ubah peran, hapus) | normal, error tampil di dalam dialog |
| Ekspor CSV (sparepart & servis, UTF-8, Share Sheet) | normal, berkas terbentuk |
| RBAC Mekanik (2 tab: Sparepart + Kategori baca-saja) | normal, server menolak 403 di modul lain |

- `npm test` → **38/38 lulus**.
- Database bersih: tidak ada database QA tersisa (`SHOW DATABASES LIKE 'pitstop%'` → hanya `pitstop`),
  tidak ada akun uji tersisa, dan data asli tidak berubah (2 user, 2 servis, 2 sparepart,
  2 kategori, 2 pelanggan, 2 kendaraan).
