-- PENTING: file ini berisi 'USE pitstop'. Jalankan dengan:
--   mysql -u root < database/schema.sql
-- Jangan arahkan ke database lain (mis. 'mysql pitstop_test < schema.sql'),
-- karena perintah USE akan tetap memakai database pitstop.
-- PitStop database schema (SRS v1.0 — Appendix D)
-- MySQL 8.0+ / MariaDB 10.4+ · utf8mb4 · UUID CHAR(36) primary keys
CREATE DATABASE IF NOT EXISTS pitstop CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE pitstop;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS service_parts;
DROP TABLE IF EXISTS service_records;
DROP TABLE IF EXISTS vehicles;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS spare_parts;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS refresh_tokens;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

-- D.1 users -------------------------------------------------------------
CREATE TABLE users (
  id            CHAR(36)     NOT NULL,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('Admin','Mekanik') NOT NULL,
  is_active     BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at    DATETIME     NOT NULL,
  updated_at    DATETIME     NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE = InnoDB;

-- D.2 refresh_tokens ----------------------------------------------------
CREATE TABLE refresh_tokens (
  id         CHAR(36)     NOT NULL,
  user_id    CHAR(36)     NOT NULL,
  token_hash VARCHAR(255) NOT NULL,
  expires_at DATETIME     NOT NULL,
  revoked    BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at DATETIME     NOT NULL,
  PRIMARY KEY (id),
  KEY idx_refresh_hash (token_hash),
  KEY idx_refresh_user (user_id),
  CONSTRAINT fk_refresh_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB;

-- D.3 categories --------------------------------------------------------
CREATE TABLE categories (
  id          CHAR(36)     NOT NULL,
  name        VARCHAR(100) NOT NULL,
  description TEXT         NULL,
  created_at  DATETIME     NOT NULL,
  updated_at  DATETIME     NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_name (name)
) ENGINE = InnoDB;

-- D.4 spare_parts -------------------------------------------------------
CREATE TABLE spare_parts (
  id          CHAR(36)      NOT NULL,
  category_id CHAR(36)      NOT NULL,
  sku         VARCHAR(50)   NOT NULL,
  name        VARCHAR(150)  NOT NULL,
  brand       VARCHAR(100)  NOT NULL,
  price       DECIMAL(12,2) NOT NULL,
  stock       INT           NOT NULL,
  min_stock   INT           NOT NULL,
  created_at  DATETIME      NOT NULL,
  updated_at  DATETIME      NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_spare_parts_sku (sku),
  KEY idx_spare_parts_category (category_id),
  CONSTRAINT chk_spare_parts_price CHECK (price >= 0),
  CONSTRAINT chk_spare_parts_stock CHECK (stock >= 0),
  CONSTRAINT chk_spare_parts_min_stock CHECK (min_stock >= 0),
  CONSTRAINT fk_spare_parts_category FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE RESTRICT
) ENGINE = InnoDB;

-- D.5 customers ---------------------------------------------------------
CREATE TABLE customers (
  id         CHAR(36)     NOT NULL,
  name       VARCHAR(150) NOT NULL,
  phone      VARCHAR(25)  NOT NULL,
  address    TEXT         NULL,
  notes      TEXT         NULL,
  created_at DATETIME     NOT NULL,
  updated_at DATETIME     NOT NULL,
  PRIMARY KEY (id)
) ENGINE = InnoDB;

-- D.6 vehicles ----------------------------------------------------------
CREATE TABLE vehicles (
  id           CHAR(36)     NOT NULL,
  customer_id  CHAR(36)     NOT NULL,
  plate_number VARCHAR(20)  NOT NULL,
  brand        VARCHAR(80)  NOT NULL,
  model        VARCHAR(100) NOT NULL,
  year         INT          NOT NULL,
  engine_type  VARCHAR(80)  NOT NULL,
  custom_specs JSON         NULL,
  created_at   DATETIME     NOT NULL,
  updated_at   DATETIME     NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_vehicles_plate (plate_number),
  KEY idx_vehicles_customer (customer_id),
  CONSTRAINT chk_vehicles_year CHECK (year >= 1980),
  CONSTRAINT fk_vehicles_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE RESTRICT
) ENGINE = InnoDB;

-- D.7 service_records ---------------------------------------------------
CREATE TABLE service_records (
  id            CHAR(36)      NOT NULL,
  vehicle_id    CHAR(36)      NOT NULL,
  user_id       CHAR(36)      NOT NULL,
  service_date  DATE          NOT NULL,
  service_type  VARCHAR(120)  NOT NULL,
  description   TEXT          NULL,
  odometer      INT           NOT NULL,
  labor_cost    DECIMAL(12,2) NOT NULL,
  total_cost    DECIMAL(12,2) NOT NULL,
  photo_path    VARCHAR(255)  NULL,
  extra_details JSON          NULL,
  created_at    DATETIME      NOT NULL,
  updated_at    DATETIME      NOT NULL,
  PRIMARY KEY (id),
  KEY idx_service_vehicle (vehicle_id),
  KEY idx_service_user (user_id),
  KEY idx_service_date (service_date),
  CONSTRAINT chk_service_odometer CHECK (odometer >= 0),
  CONSTRAINT chk_service_labor CHECK (labor_cost >= 0),
  CONSTRAINT chk_service_total CHECK (total_cost >= 0),
  CONSTRAINT fk_service_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles (id) ON DELETE RESTRICT,
  CONSTRAINT fk_service_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE = InnoDB;

-- D.8 service_parts -----------------------------------------------------
CREATE TABLE service_parts (
  id         CHAR(36)      NOT NULL,
  service_id CHAR(36)      NOT NULL,
  part_id    CHAR(36)      NOT NULL,
  qty        INT           NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_service_parts_service (service_id),
  KEY idx_service_parts_part (part_id),
  CONSTRAINT chk_service_parts_qty CHECK (qty >= 1),
  CONSTRAINT chk_service_parts_price CHECK (unit_price >= 0),
  CONSTRAINT fk_service_parts_service FOREIGN KEY (service_id) REFERENCES service_records (id) ON DELETE CASCADE,
  CONSTRAINT fk_service_parts_part FOREIGN KEY (part_id) REFERENCES spare_parts (id) ON DELETE RESTRICT
) ENGINE = InnoDB;
