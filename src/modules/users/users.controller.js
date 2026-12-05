import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query } from '../../config/database.js';
import { ApiError, asyncHandler } from '../../utils/http.js';
import { isEmail, pageParams, text } from '../../utils/validate.js';

const ROLES = ['Admin', 'Mekanik'];

const mapUser = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  is_active: Boolean(u.is_active),
  created_at: u.created_at,
  updated_at: u.updated_at
});

export const list = asyncHandler(async (req, res) => {
  const { page, limit, offset } = pageParams(req.query, 50, 200);
  const q = `%${text(req.query.q, 100)}%`;
  const params = [q, q];
  let filter = '';
  if (req.query.role && ROLES.includes(req.query.role)) {
    filter = ' AND role = ?';
    params.push(req.query.role);
  }

  const totalRows = await query(
    `SELECT COUNT(*) AS total FROM users WHERE (name LIKE ? OR email LIKE ?)${filter}`,
    params
  );
  const rows = await query(
    `SELECT * FROM users WHERE (name LIKE ? OR email LIKE ?)${filter} ORDER BY role, name LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({
    items: rows.map(mapUser),
    total: Number(totalRows[0].total),
    page,
    limit
  });
});

/** REQ-USR-02: Admin membuat akun yang langsung aktif. */
export const create = asyncHandler(async (req, res) => {
  const name = text(req.body.name, 100);
  const email = text(req.body.email, 150).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const role = req.body.role || 'Mekanik';

  if (!name) throw new ApiError(400, 'Nama wajib diisi');
  if (!isEmail(email)) throw new ApiError(400, 'Format email tidak valid');
  if (password.length < 8) throw new ApiError(400, 'Kata sandi minimal 8 karakter');
  if (!ROLES.includes(role)) throw new ApiError(400, 'Role harus Admin atau Mekanik');

  const duplicate = await query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
  if (duplicate.length) throw new ApiError(409, 'Email sudah terdaftar');

  const id = crypto.randomUUID();
  await query(
    `INSERT INTO users (id, name, email, password_hash, role, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, TRUE, NOW(), NOW())`,
    [id, name, email, await bcrypt.hash(password, 12), role]
  );
  const rows = await query('SELECT * FROM users WHERE id = ?', [id]);
  res.status(201).json(mapUser(rows[0]));
});

/** REQ-USR-03: aktivasi/nonaktivasi, tanpa menonaktifkan akun sendiri. */
export const update = asyncHandler(async (req, res) => {
  const rows = await query('SELECT * FROM users WHERE id = ? LIMIT 1', [req.params.id]);
  const current = rows[0];
  if (!current) throw new ApiError(404, 'Pengguna tidak ditemukan');

  const name = req.body.name === undefined ? current.name : text(req.body.name, 100);
  const email = req.body.email === undefined ? current.email : text(req.body.email, 150).toLowerCase();
  const role = req.body.role === undefined ? current.role : req.body.role;
  const isActive =
    req.body.is_active === undefined ? Boolean(current.is_active) : Boolean(req.body.is_active);

  if (!name) throw new ApiError(400, 'Nama wajib diisi');
  if (!isEmail(email)) throw new ApiError(400, 'Format email tidak valid');
  if (!ROLES.includes(role)) throw new ApiError(400, 'Role harus Admin atau Mekanik');
  if (req.params.id === req.user.id && !isActive) {
    throw new ApiError(409, 'Tidak dapat menonaktifkan akun Anda sendiri');
  }

  if (email !== current.email) {
    const duplicate = await query('SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1', [
      email,
      req.params.id
    ]);
    if (duplicate.length) throw new ApiError(409, 'Email sudah terdaftar');
  }

  await query(
    `UPDATE users SET name = ?, email = ?, role = ?, is_active = ?, updated_at = NOW() WHERE id = ?`,
    [name, email, role, isActive, req.params.id]
  );

  const updated = await query('SELECT * FROM users WHERE id = ?', [req.params.id]);
  res.json(mapUser(updated[0]));
});

export const remove = asyncHandler(async (req, res) => {
  if (req.params.id === req.user.id) {
    throw new ApiError(409, 'Tidak dapat menghapus akun Anda sendiri');
  }
  const result = await query('DELETE FROM users WHERE id = ?', [req.params.id]);
  if (!result.affectedRows) throw new ApiError(404, 'Pengguna tidak ditemukan');
  res.json({ message: 'Pengguna dihapus' });
});
