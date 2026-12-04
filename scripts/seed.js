import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query, pool } from '../src/config/database.js';

/**
 * Seed data demo PitStop. Jalankan setelah `mysql < database/schema.sql`:
 *   npm run seed
 * Akun default: admin@pitstop.local / Admin12345 dan mekanik@pitstop.local / Mekanik12345
 */
async function main() {
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

  const users = [
    ['Admin PitStop', 'admin@pitstop.local', 'Admin12345', 'Admin', true],
    ['Mekanik PitStop', 'mekanik@pitstop.local', 'Mekanik12345', 'Mekanik', true]
  ];

  const userIds = {};
  for (const [name, email, password, role, active] of users) {
    const id = crypto.randomUUID();
    await query(
      `INSERT INTO users (id, name, email, password_hash, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), role = VALUES(role),
         password_hash = VALUES(password_hash), is_active = TRUE, updated_at = VALUES(updated_at)`,
      [id, name, email, await bcrypt.hash(password, 12), role, active, now, now]
    );
    const rows = await query('SELECT id, role FROM users WHERE email = ?', [email]);
    userIds[role] = rows[0].id;
  }

  const categories = [
    ['Oli & Pelumas', 'Oli mesin, gardan, dan pelumas kendaraan'],
    ['Suspensi', 'Shockbreaker, per, dan komponen suspensi'],
    ['Kelistrikan', 'Aki, busi, lampu, dan komponen kelistrikan'],
    ['Rem', 'Kampas rem, cakram, dan minyak rem']
  ];
  const categoryIds = {};
  for (const [name, description] of categories) {
    const id = crypto.randomUUID();
    await query(
      `INSERT INTO categories (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE description = VALUES(description)`,
      [id, name, description, now, now]
    );
    const rows = await query('SELECT id FROM categories WHERE name = ?', [name]);
    categoryIds[name] = rows[0].id;
  }

  const parts = [
    ['OLI-10W40', 'Oli Mesin 10W-40', 'Yamalube', 'Oli & Pelumas', 65000, 24, 6],
    ['KMP-REM', 'Kampas Rem Depan', 'Honda Genuine', 'Rem', 45000, 3, 5],
    ['BSI-NGK', 'Busi NGK Iridium', 'NGK', 'Kelistrikan', 38000, 12, 4],
    ['SHK-YSS', 'Shockbreaker Belakang', 'YSS', 'Suspensi', 320000, 2, 3]
  ];
  for (const [sku, name, brand, category, price, stock, minStock] of parts) {
    await query(
      `INSERT INTO spare_parts (id, category_id, sku, name, brand, price, stock, min_stock, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE price = VALUES(price), stock = VALUES(stock), min_stock = VALUES(min_stock)`,
      [crypto.randomUUID(), categoryIds[category], sku, name, brand, price, stock, minStock, now, now]
    );
  }

  const customers = [
    ['Budi Santoso', '081234567890', 'Jl. Kaliurang No. 12, Sleman', 'Pelanggan langganan'],
    ['Siti Aminah', '081298765432', 'Jl. Bantul No. 45, Yogyakarta', null]
  ];
  const customerIds = [];
  for (const [name, phone, address, notes] of customers) {
    const existing = await query('SELECT id FROM customers WHERE phone = ? LIMIT 1', [phone]);
    if (existing.length) {
      customerIds.push(existing[0].id);
      continue;
    }
    const id = crypto.randomUUID();
    await query(
      `INSERT INTO customers (id, name, phone, address, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, name, phone, address, notes, now, now]
    );
    customerIds.push(id);
  }

  const vehicles = [
    [customerIds[0], 'AB 1234 CD', 'Honda', 'Beat', 2021, '150cc Matic'],
    [customerIds[0], 'AB 5678 EF', 'Yamaha', 'NMAX', 2022, '155cc VVA'],
    [customerIds[1], 'AB 9012 GH', 'Suzuki', 'Satria F150', 2020, '150cc DOHC']
  ];
  const vehicleIds = [];
  for (const [customerId, plate, brand, model, year, engine] of vehicles) {
    const existing = await query('SELECT id FROM vehicles WHERE plate_number = ? LIMIT 1', [plate]);
    if (existing.length) {
      vehicleIds.push(existing[0].id);
      continue;
    }
    const id = crypto.randomUUID();
    await query(
      `INSERT INTO vehicles (id, customer_id, plate_number, brand, model, year, engine_type, custom_specs, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, customerId, plate, brand, model, year, engine, JSON.stringify({ modifikasi: 'Standar pabrik' }), now, now]
    );
    vehicleIds.push(id);
  }

  const existingService = await query('SELECT id FROM service_records LIMIT 1');
  if (!existingService.length) {
    const serviceId = crypto.randomUUID();
    const today = new Date().toISOString().slice(0, 10);
    await query(
      `INSERT INTO service_records
       (id, vehicle_id, user_id, service_date, service_type, description, odometer, labor_cost,
        total_cost, photo_path, extra_details, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      [
        serviceId,
        vehicleIds[0],
        userIds.Admin,
        today,
        'Ganti Oli Berkala',
        'Servis rutin 4000 km',
        12450,
        25000,
        90000,
        JSON.stringify({ kondisi: 'Normal' }),
        now,
        now
      ]
    );
    const oil = await query('SELECT id, price FROM spare_parts WHERE sku = ?', ['OLI-10W40']);
    await query(
      'INSERT INTO service_parts (id, service_id, part_id, qty, unit_price) VALUES (?, ?, ?, ?, ?)',
      [crypto.randomUUID(), serviceId, oil[0].id, 1, oil[0].price]
    );
    await query('UPDATE spare_parts SET stock = stock - 1 WHERE id = ?', [oil[0].id]);
  }

  console.log('Seed selesai. Login admin: admin@pitstop.local / Admin12345');
  await pool.end();
}

main().catch(async (error) => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
