import fs from 'node:fs';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';
import { env } from '../src/config/env.js';

/**
 * Migrasi database PitStop lama (12 tabel, id BIGINT) ke skema SRS v1.0 (8 tabel, UUID).
 *
 *   npm run db:migrate-legacy
 *
 * Prinsip:
 *  - Tidak ada DROP. Tabel lama di-rename menjadi legacy_<nama> sebagai cadangan.
 *  - Data users, customers, vehicles, categories, spareparts, service_jobs, service_parts disalin.
 *  - Hash password lama (SHA-256) tetap dipertahankan dan tetap bisa login.
 */
const conn = await mysql.createConnection({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  multipleStatements: true,
  dateStrings: true
});

const q = async (sql, params = []) => (await conn.query(sql, params))[0];
const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

async function tableExists(name) {
  const rows = await q(
    'SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ? AND table_name = ?',
    [env.db.database, name]
  );
  return Number(rows[0].n) > 0;
}

async function columnExists(table, column) {
  const rows = await q(
    'SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = ? AND table_name = ? AND column_name = ?',
    [env.db.database, table, column]
  );
  return Number(rows[0].n) > 0;
}

async function renameLegacy() {
  const legacyTables = [
    'users',
    'refresh_tokens',
    'customers',
    'vehicles',
    'categories',
    'spareparts',
    'service_parts',
    'services',
    'service_jobs',
    'job_attributes',
    'stock_movements',
    'suppliers'
  ];
  for (const table of legacyTables) {
    if (!(await tableExists(table))) continue;
    const backup = `legacy_${table}`;
    if (await tableExists(backup)) {
      console.log(`- ${table}: sudah ada ${backup}, dilewati`);
      continue;
    }
    await q(`RENAME TABLE \`${table}\` TO \`${backup}\``);
    console.log(`- ${table} -> ${backup}`);
  }
}

async function applySchema() {
  const sql = fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8');
  // Buang CREATE DATABASE/USE agar tetap di database yang sedang dipakai.
  const cleaned = sql
    .split('\n')
    .filter((line) => !/^CREATE DATABASE/i.test(line) && !/^USE /i.test(line))
    .join('\n');
  await conn.query(cleaned);
}

const mapUser = (u) => ({
  id: crypto.randomUUID(),
  name: u.name,
  email: u.email,
  hash: u.password_hash,
  role: String(u.role).toLowerCase() === 'admin' ? 'Admin' : 'Mekanik',
  active: u.is_active === undefined ? true : Boolean(Number(u.is_active)),
  createdAt: u.created_at || now,
  updatedAt: u.updated_at || now
});

async function migrate() {
  const hasLegacy = (await tableExists('legacy_users')) || (await tableExists('service_jobs'));
  if (!hasLegacy) {
    console.log('Tidak ada tabel lama. Database sudah memakai skema SRS.');
    return;
  }

  console.log('1) Rename tabel lama -> legacy_*');
  await renameLegacy();

  console.log('2) Buat tabel skema SRS');
  await applySchema();

  const userIds = new Map();
  const customerIds = new Map();
  const categoryIds = new Map();
  const partIds = new Map();
  const vehicleIds = new Map();
  const serviceIds = new Map();

  console.log('3) Salin users');
  const legacyUsers = await q('SELECT * FROM legacy_users');
  for (const row of legacyUsers.map(mapUser)) {
    const exists = await q('SELECT id FROM users WHERE email = ? LIMIT 1', [row.email]);
    if (exists.length) {
      userIds.set(row.name + row.email, exists[0].id);
      continue;
    }
    await q(
      `INSERT INTO users (id, name, email, password_hash, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.name, row.email, row.hash, row.role, row.active, row.createdAt, row.updatedAt]
    );
    userIds.set(row.name + row.email, row.id);
    console.log(`   ${row.email} (${row.role})`);
  }

  console.log('4) Salin customers');
  for (const c of await q('SELECT * FROM legacy_customers')) {
    const id = crypto.randomUUID();
    const notes = [c.notes, c.email ? `Email: ${c.email}` : null].filter(Boolean).join(' | ') || null;
    await q(
      `INSERT INTO customers (id, name, phone, address, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, c.name, c.phone || '-', c.address || null, notes, c.created_at || now, c.updated_at || now]
    );
    customerIds.set(String(c.id), id);
  }

  console.log('5) Salin categories');
  for (const c of await q('SELECT * FROM legacy_categories')) {
    const id = crypto.randomUUID();
    const exists = await q('SELECT id FROM categories WHERE name = ? LIMIT 1', [c.name]);
    if (exists.length) {
      categoryIds.set(String(c.id), exists[0].id);
      continue;
    }
    await q(
      'INSERT INTO categories (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      [id, c.name, c.description || null, c.created_at || now, c.updated_at || now]
    );
    categoryIds.set(String(c.id), id);
  }

  console.log('6) Salin spareparts -> spare_parts');
  const hasBrand = await columnExists('legacy_spareparts', 'brand');
  for (const p of await q('SELECT * FROM legacy_spareparts')) {
    const id = crypto.randomUUID();
    const categoryId = categoryIds.get(String(p.category_id));
    if (!categoryId) {
      console.log(`   ${p.name}: kategori tidak ada, dilewati`);
      continue;
    }
    const price = p.price ?? p.selling_price ?? 0;
    await q(
      `INSERT INTO spare_parts (id, category_id, sku, name, brand, price, stock, min_stock, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        categoryId,
        p.sku || `SKU-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        p.name,
        hasBrand ? p.brand || 'Umum' : 'Umum',
        price,
        p.stock ?? 0,
        p.minimum_stock ?? p.min_stock ?? 0,
        p.created_at || now,
        p.updated_at || now
      ]
    );
    partIds.set(String(p.id), id);
  }

  console.log('7) Salin vehicles');
  for (const v of await q('SELECT * FROM legacy_vehicles')) {
    const id = crypto.randomUUID();
    const customerId = customerIds.get(String(v.customer_id));
    if (!customerId) {
      console.log(`   ${v.plate_number}: pelanggan tidak ada, dilewati`);
      continue;
    }
    const engine = v.engine_type || v.engine_number || v.color || '-';
    const specs = {};
    if (v.color) specs.color = v.color;
    if (v.chassis_number) specs.chassis_number = v.chassis_number;
    if (v.engine_number) specs.engine_number = v.engine_number;
    await q(
      `INSERT INTO vehicles (id, customer_id, plate_number, brand, model, year, engine_type, custom_specs, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        customerId,
        String(v.plate_number).toUpperCase(),
        v.brand || '-',
        v.model || '-',
        Number(v.year) >= 1980 ? Number(v.year) : 2000,
        engine,
        Object.keys(specs).length ? JSON.stringify(specs) : null,
        v.created_at || now,
        v.updated_at || now
      ]
    );
    vehicleIds.set(String(v.id), id);
  }

  console.log('8) Salin service_jobs -> service_records');
  const catalog = new Map();
  for (const s of await q('SELECT * FROM legacy_services')) catalog.set(String(s.id), s.name);
  const firstAdmin = (await q("SELECT id FROM users WHERE role = 'Admin' LIMIT 1"))[0]?.id;
  const byId = new Map(legacyUsers.map((u) => [String(u.id), u]));

  for (const j of await q('SELECT * FROM legacy_service_jobs')) {
    const vehicleId = vehicleIds.get(String(j.vehicle_id));
    if (!vehicleId) {
      console.log(`   job ${j.id}: kendaraan tidak ada, dilewati`);
      continue;
    }
    const mechanic = byId.get(String(j.mechanic_id));
    const userId = mechanic ? userIds.get(mechanic.name + mechanic.email) : firstAdmin;
    if (!userId) continue;

    const id = crypto.randomUUID();
    const date = String(j.started_at || j.created_at || now).slice(0, 10);
    const extra = {};
    if (j.diagnosis) extra.diagnosis = j.diagnosis;
    if (j.action_taken) extra.action_taken = j.action_taken;
    if (j.notes) extra.notes = j.notes;
    if (j.status) extra.status = j.status;

    await q(
      `INSERT INTO service_records
       (id, vehicle_id, user_id, service_date, service_type, description, odometer, labor_cost,
        total_cost, photo_path, extra_details, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      [
        id,
        vehicleId,
        userId,
        date,
        catalog.get(String(j.service_id)) || j.complaint?.slice(0, 100) || 'Servis',
        j.complaint || null,
        0,
        Number(j.labor_cost || 0),
        Number(j.total_cost || j.labor_cost || 0),
        Object.keys(extra).length ? JSON.stringify(extra) : null,
        j.created_at || now,
        j.updated_at || now
      ]
    );
    serviceIds.set(String(j.id), id);
  }

  console.log('9) Salin service_parts');
  for (const sp of await q('SELECT * FROM legacy_service_parts')) {
    const serviceId = serviceIds.get(String(sp.service_job_id));
    const partId = partIds.get(String(sp.sparepart_id));
    if (!serviceId || !partId) continue;
    await q(
      'INSERT INTO service_parts (id, service_id, part_id, qty, unit_price) VALUES (?, ?, ?, ?, ?)',
      [crypto.randomUUID(), serviceId, partId, Number(sp.quantity || 1), Number(sp.unit_price || 0)]
    );
  }

  console.log('\nRingkasan hasil migrasi:');
  for (const table of ['users', 'customers', 'vehicles', 'categories', 'spare_parts', 'service_records', 'service_parts']) {
    const [row] = await q(`SELECT COUNT(*) AS n FROM ${table}`);
    console.log(`  ${table}: ${row.n}`);
  }
  console.log('\nTabel lama tetap tersimpan sebagai legacy_*.');
}

try {
  await migrate();
} catch (error) {
  console.error('Migrasi gagal:', error.message);
  process.exitCode = 1;
} finally {
  await conn.end();
}
