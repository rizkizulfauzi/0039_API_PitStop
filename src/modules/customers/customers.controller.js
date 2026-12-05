import crypto from 'node:crypto';
import { query } from '../../config/database.js';
import { ApiError, asyncHandler } from '../../utils/http.js';
import { optionalText, pageParams, text } from '../../utils/validate.js';

const mapCustomer = (c) => ({
  id: c.id,
  name: c.name,
  phone: c.phone,
  address: c.address,
  notes: c.notes,
  vehicle_count: c.vehicle_count === undefined ? undefined : Number(c.vehicle_count),
  created_at: c.created_at,
  updated_at: c.updated_at
});

/** REQ-CST-01: Admin mengelola profil pelanggan (berpaginasi, SRS 5.1). */
export const list = asyncHandler(async (req, res) => {
  const { page, limit, offset } = pageParams(req.query, 50, 200);
  const q = `%${text(req.query.q, 100)}%`;
  const where = 'WHERE c.name LIKE ? OR c.phone LIKE ? OR COALESCE(c.address, \'\') LIKE ?';

  const totalRows = await query(
    `SELECT COUNT(*) AS total FROM customers c ${where}`,
    [q, q, q]
  );
  const rows = await query(
    `SELECT c.*, COUNT(v.id) AS vehicle_count
     FROM customers c
     LEFT JOIN vehicles v ON v.customer_id = c.id
     ${where}
     GROUP BY c.id
     ORDER BY c.name
     LIMIT ? OFFSET ?`,
    [q, q, q, limit, offset]
  );

  res.json({
    items: rows.map(mapCustomer),
    total: Number(totalRows[0].total),
    page,
    limit
  });
});

export const detail = asyncHandler(async (req, res) => {
  const rows = await query('SELECT * FROM customers WHERE id = ? LIMIT 1', [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Pelanggan tidak ditemukan');
  res.json(mapCustomer(rows[0]));
});

function readPayload(body, fallback = {}) {
  const name = body.name === undefined ? fallback.name : text(body.name, 150);
  const phone = body.phone === undefined ? fallback.phone : text(body.phone, 25);
  const address = body.address === undefined ? fallback.address : optionalText(body.address);
  const notes = body.notes === undefined ? fallback.notes : optionalText(body.notes);
  if (!name) throw new ApiError(400, 'Nama pelanggan wajib diisi');
  if (!phone) throw new ApiError(400, 'Nomor telepon wajib diisi');
  return { name, phone, address, notes };
}

export const create = asyncHandler(async (req, res) => {
  const payload = readPayload(req.body);
  const id = crypto.randomUUID();
  await query(
    `INSERT INTO customers (id, name, phone, address, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
    [id, payload.name, payload.phone, payload.address, payload.notes]
  );
  const rows = await query('SELECT * FROM customers WHERE id = ?', [id]);
  res.status(201).json(mapCustomer(rows[0]));
});

export const update = asyncHandler(async (req, res) => {
  const rows = await query('SELECT * FROM customers WHERE id = ? LIMIT 1', [req.params.id]);
  const current = rows[0];
  if (!current) throw new ApiError(404, 'Pelanggan tidak ditemukan');

  const payload = readPayload(req.body, current);
  await query(
    'UPDATE customers SET name = ?, phone = ?, address = ?, notes = ?, updated_at = NOW() WHERE id = ?',
    [payload.name, payload.phone, payload.address, payload.notes, req.params.id]
  );
  const updated = await query('SELECT * FROM customers WHERE id = ?', [req.params.id]);
  res.json(mapCustomer(updated[0]));
});

export const remove = asyncHandler(async (req, res) => {
  const vehicles = await query('SELECT id FROM vehicles WHERE customer_id = ? LIMIT 1', [
    req.params.id
  ]);
  if (vehicles.length) throw new ApiError(409, 'Pelanggan masih memiliki data kendaraan');

  const result = await query('DELETE FROM customers WHERE id = ?', [req.params.id]);
  if (!result.affectedRows) throw new ApiError(404, 'Pelanggan tidak ditemukan');
  res.json({ message: 'Pelanggan dihapus' });
});
