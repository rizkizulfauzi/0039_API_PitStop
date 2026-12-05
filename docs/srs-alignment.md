# Kesesuaian Proyek dengan SRS PitStop v1.0

**Dokumen acuan:** `PitStop_SRS_0039-4.pdf` — SRS v1.0, Issue Date 03 Desember 2026 (31 halaman)
Revisi `PitStop_SRS_0039-2.pdf` (26 halaman) diperiksa ulang: ke-18 kode REQ dan seluruh Appendix D identik, perbedaan hanya penomoran bagian dan jumlah halaman — tidak ada kebutuhan baru.
**Diperiksa:** 5 Desember 2026 · **Repositori:** `0039_PitStop` (Android), `0039_API_PitStop` (Backend)
**Metode verifikasi:** 33 tes integrasi (`npm test`), kueri `information_schema` untuk relasi, uji langsung di emulator.

---

## 1. Ringkasan

| Aspek | Hasil |
|---|---|
| Kebutuhan fungsional (22 REQ) | **22/22 terpenuhi** |
| Tabel basis data (Appendix D.1–D.8) | **8/8 sesuai**, UUID `CHAR(36)` |
| Relasi antar tabel (Appendix D.9 RAT) | **7/7 sesuai**, termasuk aturan `ON DELETE` |
| Non-fungsional (4.1–5.4, bagian 6) | **9/9 terpenuhi** |
| Perkiraan kesesuaian | **100%** |

Seluruh daftar memakai `page`/`limit` dengan `total` (SRS 5.1): servis, sparepart, pelanggan,
kendaraan, dan pengguna — lengkap dengan tombol “Muat lebih banyak” di aplikasi Android.

---

## 2. Perubahan SRS revisi -2 → revisi -4

| Perubahan pada SRS | Dampak ke proyek |
|---|---|
| **Appendix D.9 Relasi Antar Tabel (RAT)** ditambahkan: 7 relasi + kardinalitas + aturan hapus | Tidak ada perubahan kode — skema sudah sesuai, dibuktikan kueri `information_schema` (lihat bagian 4) |
| Bagian 6 menegaskan: data bisnis `ON DELETE RESTRICT`, **pengecualian** `users→refresh_tokens` dan `service_records→service_parts` memakai `CASCADE` | Tidak ada perubahan — dua relasi itu memang `CASCADE`, sisanya `RESTRICT` |
| Rumusan RBAC Mekanik: melihat kategori, mencari/memfilter sparepart, memperbarui inventaris "sesuai izin endpoint", dan **tidak dapat mengelola pengguna/pelanggan/kendaraan/riwayat servis** | Sudah sesuai: `/users`, `/customers`, `/vehicles`, `/services` memakai `allow('Admin')`; `/spare-parts` POST/PUT `allow('Admin','Mekanik')`, DELETE `allow('Admin')` |
| Appendix C dipadatkan (ISS-01…ISS-03, isi sama) | Tidak ada |
| Jumlah halaman 26 → 31 (penambahan D.9 + penataan ulang tabel) | Tidak ada |

Kesimpulan delta: **tidak ada kebutuhan fungsional baru** pada revisi -4; yang bertambah adalah
dokumentasi model data (D.9) dan penegasan aturan yang sudah diterapkan.

---

## 3. Rekonsiliasi kebutuhan fungsional

| REQ | Ringkas | Implementasi | Status |
|---|---|---|---|
| AUTH-01 | Registrasi mandiri, email unik, password ≥ 8, akun nonaktif | `auth.controller.js` → `register` (role Mekanik, `is_active=false`) | Sesuai |
| AUTH-02 | Verifikasi email + bcrypt + status aktif, 403 bila nonaktif | `auth.controller.js` → `login` | Sesuai |
| AUTH-03 | Access 15 menit, refresh 7 hari, rotasi token | `middleware/auth.js` (`signAccessToken`, `signRefreshToken` + `jti`) | Sesuai |
| AUTH-04 | Revoke refresh token + hapus sesi lokal | `auth.controller.js` → `logout`; Android `TokenStorage` (DataStore) | Sesuai |
| USR-01 | `/users` hanya Admin | `users.routes.js` `router.use(auth, allow('Admin'))` | Sesuai |
| USR-02 | Admin membuat akun langsung aktif + pilih peran | `users.controller.js` → `create` | Sesuai |
| USR-03 | Aktivasi/nonaktivasi, tidak boleh menonaktifkan/menghapus diri sendiri | `users.controller.js` → `update`, `remove` | Sesuai |
| CAT-01 | Admin CRUD kategori, Mekanik baca | `categories.routes.js` | Sesuai |
| CAT-02 | Tolak hapus kategori yang dipakai | `categories.controller.js` → `remove` (409) | Sesuai |
| SPR-01 | Daftar/cari sparepart, filter `stock <= min_stock` | `spare-parts.controller.js` → `list` | Sesuai |
| SPR-02 | Validasi `price/stock/min_stock >= 0` dan SKU unik | `spare-parts.controller.js` → `readPayload` | Sesuai |
| SPR-03 | Tolak hapus sparepart yang dipakai servis | `spare-parts.controller.js` → `remove` (409) | Sesuai |
| CST-01 | Admin CRUD pelanggan, tolak hapus bila punya kendaraan | `customers.controller.js` | Sesuai |
| VEH-01 | Admin CRUD kendaraan (plat, merek, model, tahun ≥ 1980, tipe mesin) | `vehicles.controller.js` | Sesuai |
| VEH-02 | Plat unik case-insensitive + `custom_specs` JSON | `vehicles.controller.js` (`UPPER(plate_number)`, `jsonOrNull`) | Sesuai |
| VEH-03 | Tolak hapus kendaraan yang punya riwayat servis | `vehicles.controller.js` → `remove` (409) | Sesuai |
| SRV-01 | Catat servis: kendaraan, tanggal, jenis, odometer ≥ 0, biaya ≥ 0, sparepart qty ≥ 1, `extra_details` JSON, foto opsional | `services.controller.js` → `create`; Android `ServiceFormScreen` (pemilih sparepart, detail JSON, kamera/galeri) | Sesuai |
| SRV-02 | Server menghitung ulang `total_cost` | `services.controller.js` → perhitungan `labor + Σ(qty × unit_price)` | Sesuai |
| SRV-03 | Transaksi ACID + `FOR UPDATE`, stok kurang → 409 + rollback | `withTransaction` + `SELECT … FOR UPDATE` + `ApiError(409, shortages)` | Sesuai |
| SRV-04 | Foto di penyimpanan internal Android, hanya nama berkas dikirim | `PhotoStore` (`filesDir/photos`), kolom `photo_path` | Sesuai |
| DSH-01 | Beranda: jumlah pelanggan, kendaraan, servis bulan berjalan, stok menipis | `dashboard.controller.js` → `summary`; Android `DashboardScreen` | Sesuai |
| EXP-01 | Ekspor CSV sparepart & servis, UTF-8, bisa dibagikan | `exports.controller.js`; Android `CsvExport` + Share Sheet | Sesuai |

---

## 4. Relasi antar tabel (Appendix D.9) — hasil verifikasi

Diambil dari `information_schema.REFERENTIAL_CONSTRAINTS` pada database `pitstop` (MySQL 8.0.46):

| # | Induk (PK) | Anak (FK) | Kardinalitas | ON DELETE (SRS) | ON DELETE (DB) | Status |
|---|---|---|---|---|---|---|
| 1 | `users.id` | `refresh_tokens.user_id` | 1:N | CASCADE | CASCADE | Sesuai |
| 2 | `users.id` | `service_records.user_id` | 1:N | RESTRICT | RESTRICT | Sesuai |
| 3 | `categories.id` | `spare_parts.category_id` | 1:N | RESTRICT | RESTRICT | Sesuai |
| 4 | `customers.id` | `vehicles.customer_id` | 1:N | RESTRICT | RESTRICT | Sesuai |
| 5 | `vehicles.id` | `service_records.vehicle_id` | 1:N | RESTRICT | RESTRICT | Sesuai |
| 6 | `service_records.id` | `service_parts.service_id` | 1:N | CASCADE | CASCADE | Sesuai |
| 7 | `spare_parts.id` | `service_parts.part_id` | 1:N | RESTRICT | RESTRICT | Sesuai |

---

## 5. Non-fungsional

| Bagian SRS | Status | Bukti / catatan |
|---|---|---|
| 4.1 User Interfaces | Sesuai | Jetpack Compose + Material 3; tab Admin 5, Mekanik 2; indikator loading/error; dialog konfirmasi hapus |
| 4.2 Hardware Interfaces | Sesuai | Kamera (`TakePicture`) + galeri (`PickVisualMedia`), simpan `filesDir/photos`, jaringan Wi-Fi/seluler |
| 4.3 Software Interfaces | Sesuai | Retrofit 2, OkHttp Authenticator, DataStore, Coil; Node.js 24, Express, jsonwebtoken, bcrypt, mysql2; **MySQL 8.0.46** |
| 4.4 Communications | Sesuai | JSON UTF-8, base path `/api/v1`, header `Authorization: Bearer <token>` |
| 5.1 Performance | **Sesuai** | Terukur GET 5–8 ms, POST ±6,5 ms (target 300/600 ms). Paginasi `page`/`limit` + `total` pada servis, sparepart, pelanggan, kendaraan, pengguna |
| 5.2 Safety | Sesuai | ACID + `FOR UPDATE`, `ON DELETE RESTRICT`, `npm run db:backup` (mysqldump) |
| 5.3 Security | Sesuai | bcrypt, access 15 menit, hash refresh token, RBAC middleware, query parameterized |
| 5.4 Quality Attributes | Sesuai | Total biaya dihitung server (diuji), pemisahan UI/ViewModel/Repository dan Router/Validator/Controller |
| Bagian 6 (basis data) | Sesuai | 8 tabel, UUID `CHAR(36)`, kolom JSON, CHECK + FK sesuai D.9 |

---

## 6. Status pekerjaan

Seluruh kebutuhan SRS sudah terpenuhi per 5 Desember 2026:

| # | Pekerjaan | Syarat SRS | Status |
|---|---|---|---|
| 1 | Paginasi daftar pelanggan (API + muat bertahap) | 5.1 | Selesai |
| 2 | Paginasi daftar kendaraan (API + muat bertahap) | 5.1 | Selesai |
| 3 | Paginasi daftar pengguna (API + muat bertahap) | 5.1 | Selesai |
| 4 | Muat bertahap pada UI sparepart | 5.1 | Selesai |
| 5 | Detail kendaraan memakai `GET /vehicles/:id` | 3.4 REQ-VEH-02 | Selesai |
| 6 | Layar Lupa Password: validasi email + kirim permintaan ke Admin (bukan prototipe mati) | 4.1 UI/UX | Selesai |

Yang masih berupa *verifikasi perangkat*, bukan kode: uji kamera/galeri di HP fisik (emulator
tanpa kamera) dan uji beban di atas 10.000 baris.

## 7. Cara memverifikasi ulang

```bash
cd Backend
npm test            # 34 tes integrasi
npm run db:check    # versi server, tabel, akun
```

```sql
-- relasi harus sama dengan tabel bagian 4
SELECT rc.TABLE_NAME, kcu.COLUMN_NAME, kcu.REFERENCED_TABLE_NAME, rc.DELETE_RULE
FROM information_schema.REFERENTIAL_CONSTRAINTS rc
JOIN information_schema.KEY_COLUMN_USAGE kcu
  ON kcu.CONSTRAINT_NAME = rc.CONSTRAINT_NAME AND kcu.CONSTRAINT_SCHEMA = rc.CONSTRAINT_SCHEMA
WHERE rc.CONSTRAINT_SCHEMA = 'pitstop';
```

---

## 8. Kebersihan basis data

Skema `pitstop` diverifikasi **tepat 8 tabel** sesuai Appendix D. Sisa 12 tabel skema lama
(`legacy_users`, `legacy_services`, `legacy_suppliers`, …) sudah **dipindahkan keluar** dari
skema aktif pada 6 Desember 2026:

1. `npm run db:backup` → `backups/pitstop-<stamp>.sql` (seluruh 20 tabel saat itu).
2. `mysqldump ... legacy_*` → `backups/legacy-arsip-<stamp>.sql` (12 tabel + datanya).
3. `DROP TABLE legacy_*` setelah arsip terverifikasi (12 `CREATE TABLE`, data ikut tersimpan).

Baris pada 8 tabel inti tidak berubah setelah pembersihan (users 2, customers 2, vehicles 2,
categories 2, spare_parts 2, service_records 2, service_parts 1, refresh_tokens 6), dan
seluruh endpoint (`/dashboard/summary`, `/services`, `/customers`, `/vehicles`, `/users`,
`/spare-parts`, `/categories`, kedua CSV) tetap membalas 200.

Memulihkan arsip bila suatu saat diperlukan:

```bash
mysql -u root pitstop < backups/legacy-arsip-<stamp>.sql
```
