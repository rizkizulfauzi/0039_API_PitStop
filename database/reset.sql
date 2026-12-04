-- =====================================================================
-- DESTRUKTIF: menghapus SELURUH database pitstop beserta semua data.
-- Hanya jalankan kalau benar-benar ingin mulai dari nol.
--   mysql -u root < database/reset.sql
--   mysql -u root < database/schema.sql
--   npm run seed
-- =====================================================================
DROP DATABASE IF EXISTS pitstop;
CREATE DATABASE pitstop CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
