import crypto from 'node:crypto';
import { query } from '../../config/database.js';
import { ApiError, asyncHandler } from '../../utils/http.js';
import { optionalText, text } from '../../utils/validate.js';

const mapCategory = (c) => ({
  id: c.id,
  name: c.name,
  description: c.description,
  part_count: c.part_count === undefined ? undefined : Number(c.part_count),
  created_at: c.created_at,
  updated_at: c.updated_at
});

/** REQ-CAT-01: baca untuk semua peran, tulis hanya Admin. */
export const list = asyncHandler(async (req, res) => {
  const q = `%${text(req.query.q, 100)}%`;
  const rows = await query(
    `SELECT c.*, COUNT(p.id) AS part_count
     FROM categories c
     LEFT JOIN spare_parts p ON p.category_id = c.id
     WHERE c.name LIKE ? OR COALESCE(c.description, '') LIKE ?
     GROUP BY c.id
     ORDER BY c.name`,
    [q, q]
  );
  res.json(rows.map(mapCategory));
});

export const create = asyncHandler(async (req, res) => {
  const name = text(req.body.name, 100);
  if (!name) throw new ApiError(400, 'Nama kategori wajib diisi');

  const duplicate = await query('SELECT id FROM categories WHERE LOWER(name) = LOWER(?) LIMIT 1', [name]);
  if (duplicate.length) throw new ApiError(409, 'Nama kategori sudah digunakan');

  const id = crypto.randomUUID();
  await query(
    'INSERT INTO categories (id, name, description, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
    [id, name, optionalText(req.body.description)]
  );
  const rows = await query('SELECT * FROM categories WHERE id = ?', [id]);
  res.status(201).json(mapCategory(rows[0]));
});

export const update = asyncHandler(async (req, res) => {
  const rows = await query('SELECT * FROM categories WHERE id = ? LIMIT 1', [req.params.id]);
  const current = rows[0];
  if (!current) throw new ApiError(404, 'Kategori tidak ditemukan');

  const name = req.body.name === undefined ? current.name : text(req.body.name, 100);
  const description =
    req.body.description === undefined ? current.description : optionalText(req.body.description);
  if (!name) throw new ApiError(400, 'Nama kategori wajib diisi');

  const duplicate = await query(
    'SELECT id FROM categories WHERE LOWER(name) = LOWER(?) AND id <> ? LIMIT 1',
    [name, req.params.id]
  );
  if (duplicate.length) throw new ApiError(409, 'Nama kategori sudah digunakan');

  await query('UPDATE categories SET name = ?, description = ?, updated_at = NOW() WHERE id = ?', [
    name,
    description,
    req.params.id
  ]);
  const updated = await query('SELECT * FROM categories WHERE id = ?', [req.params.id]);
  res.json(mapCategory(updated[0]));
});

/** REQ-CAT-02: tolak hapus kategori yang masih dipakai sparepart (ON DELETE RESTRICT). */
export const remove = asyncHandler(async (req, res) => {
  const used = await query('SELECT id FROM spare_parts WHERE category_id = ? LIMIT 1', [req.params.id]);
  if (used.length) throw new ApiError(409, 'Kategori masih digunakan oleh sparepart');

  const result = await query('DELETE FROM categories WHERE id = ?', [req.params.id]);
  if (!result.affectedRows) throw new ApiError(404, 'Kategori tidak ditemukan');
  res.json({ message: 'Kategori dihapus' });
});
