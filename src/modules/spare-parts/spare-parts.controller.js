import crypto from 'node:crypto';
import { query } from '../../config/database.js';
import { ApiError, asyncHandler } from '../../utils/http.js';
import { pageParams, text, toInt, toMoney } from '../../utils/validate.js';

const stockStatus = (stock, minStock) => {
  if (stock <= 0) return 'Habis';
  if (stock <= minStock) return 'Menipis';
  return 'Aman';
};

const mapPart = (p) => ({
  id: p.id,
  category_id: p.category_id,
  category_name: p.category_name ?? null,
  sku: p.sku,
  name: p.name,
  brand: p.brand,
  price: Number(p.price),
  stock: Number(p.stock),
  min_stock: Number(p.min_stock),
  stock_status: stockStatus(Number(p.stock), Number(p.min_stock)),
  created_at: p.created_at,
  updated_at: p.updated_at
});

const SELECT_PART = `SELECT p.*, c.name AS category_name
  FROM spare_parts p JOIN categories c ON c.id = p.category_id`;

/** REQ-SPR-01: daftar, pencarian nama/SKU/merek, filter stok menipis. */
export const list = asyncHandler(async (req, res) => {
  const { page, limit, offset } = pageParams(req.query, 20, 200);
  const q = `%${text(req.query.q, 100)}%`;
  const where = ['(p.name LIKE ? OR p.sku LIKE ? OR p.brand LIKE ?)'];
  const params = [q, q, q];

  if (String(req.query.low_stock || '') === 'true' || req.query.low_stock === '1') {
    where.push('p.stock <= p.min_stock');
  }
  if (req.query.category_id) {
    where.push('p.category_id = ?');
    params.push(req.query.category_id);
  }

  const clause = `WHERE ${where.join(' AND ')}`;
  const totalRows = await query(`SELECT COUNT(*) AS total FROM spare_parts p ${clause}`, params);
  const rows = await query(
    `${SELECT_PART} ${clause} ORDER BY p.name LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({
    items: rows.map(mapPart),
    total: Number(totalRows[0].total),
    page,
    limit
  });
});

export const detail = asyncHandler(async (req, res) => {
  const rows = await query(`${SELECT_PART} WHERE p.id = ? LIMIT 1`, [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Sparepart tidak ditemukan');
  res.json(mapPart(rows[0]));
});

function readPayload(body, fallback = {}) {
  const sku = body.sku === undefined ? fallback.sku : text(body.sku, 50);
  const name = body.name === undefined ? fallback.name : text(body.name, 150);
  const brand = body.brand === undefined ? fallback.brand : text(body.brand, 100);
  const categoryId = body.category_id === undefined ? fallback.category_id : body.category_id;
  const price = body.price === undefined ? fallback.price : toMoney(body.price);
  const stock = body.stock === undefined ? fallback.stock : toInt(body.stock);
  const minStock = body.min_stock === undefined ? fallback.min_stock : toInt(body.min_stock);

  if (!sku) throw new ApiError(400, 'SKU wajib diisi');
  if (!name) throw new ApiError(400, 'Nama sparepart wajib diisi');
  if (!brand) throw new ApiError(400, 'Merek sparepart wajib diisi');
  if (!categoryId) throw new ApiError(400, 'Kategori wajib dipilih');
  if (price === null) throw new ApiError(400, 'Harga harus berupa angka >= 0');
  if (stock === null || stock < 0) throw new ApiError(400, 'Stok harus berupa angka >= 0');
  if (minStock === null || minStock < 0) throw new ApiError(400, 'Stok minimum harus angka >= 0');

  return { sku, name, brand, categoryId, price, stock, minStock };
}

/** REQ-SPR-02: validasi harga/stok/minimum >= 0 dan SKU unik. */
export const create = asyncHandler(async (req, res) => {
  const payload = readPayload(req.body);

  const category = await query('SELECT id FROM categories WHERE id = ? LIMIT 1', [payload.categoryId]);
  if (!category.length) throw new ApiError(404, 'Kategori tidak ditemukan');

  const duplicate = await query('SELECT id FROM spare_parts WHERE sku = ? LIMIT 1', [payload.sku]);
  if (duplicate.length) throw new ApiError(409, 'SKU sudah digunakan');

  const id = crypto.randomUUID();
  await query(
    `INSERT INTO spare_parts (id, category_id, sku, name, brand, price, stock, min_stock, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
    [id, payload.categoryId, payload.sku, payload.name, payload.brand, payload.price, payload.stock, payload.minStock]
  );
  const rows = await query(`${SELECT_PART} WHERE p.id = ?`, [id]);
  res.status(201).json(mapPart(rows[0]));
});

export const update = asyncHandler(async (req, res) => {
  const rows = await query('SELECT * FROM spare_parts WHERE id = ? LIMIT 1', [req.params.id]);
  const current = rows[0];
  if (!current) throw new ApiError(404, 'Sparepart tidak ditemukan');

  const payload = readPayload(req.body, current);

  if (payload.categoryId !== current.category_id) {
    const category = await query('SELECT id FROM categories WHERE id = ? LIMIT 1', [payload.categoryId]);
    if (!category.length) throw new ApiError(404, 'Kategori tidak ditemukan');
  }
  if (payload.sku !== current.sku) {
    const duplicate = await query('SELECT id FROM spare_parts WHERE sku = ? AND id <> ? LIMIT 1', [
      payload.sku,
      req.params.id
    ]);
    if (duplicate.length) throw new ApiError(409, 'SKU sudah digunakan');
  }

  await query(
    `UPDATE spare_parts SET category_id = ?, sku = ?, name = ?, brand = ?, price = ?, stock = ?,
     min_stock = ?, updated_at = NOW() WHERE id = ?`,
    [
      payload.categoryId,
      payload.sku,
      payload.name,
      payload.brand,
      payload.price,
      payload.stock,
      payload.minStock,
      req.params.id
    ]
  );
  const updated = await query(`${SELECT_PART} WHERE p.id = ?`, [req.params.id]);
  res.json(mapPart(updated[0]));
});

/** REQ-SPR-03: tolak hapus sparepart yang sudah tercatat di service_parts. */
export const remove = asyncHandler(async (req, res) => {
  const used = await query('SELECT id FROM service_parts WHERE part_id = ? LIMIT 1', [req.params.id]);
  if (used.length) throw new ApiError(409, 'Sparepart sudah tercatat pada riwayat servis');

  const result = await query('DELETE FROM spare_parts WHERE id = ?', [req.params.id]);
  if (!result.affectedRows) throw new ApiError(404, 'Sparepart tidak ditemukan');
  res.json({ message: 'Sparepart dihapus' });
});
