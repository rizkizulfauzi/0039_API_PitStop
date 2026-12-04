import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { query } from '../../config/database.js';
import { ApiError, asyncHandler } from '../../utils/http.js';
import { isEmail, text } from '../../utils/validate.js';
import { signAccessToken, signRefreshToken } from '../../middleware/auth.js';

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  is_active: Boolean(user.is_active),
  created_at: user.created_at,
  updated_at: user.updated_at
});

async function issueSession(user) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  await query(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, revoked, created_at)
     VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY), FALSE, NOW())`,
    [crypto.randomUUID(), user.id, sha256(refreshToken), env.jwt.refreshDays]
  );
  return { accessToken, refreshToken, user: publicUser(user) };
}

/** REQ-AUTH-01: registrasi mandiri, akun nonaktif sampai diaktifkan Admin. */
export const register = asyncHandler(async (req, res) => {
  const name = text(req.body.name, 100);
  const email = text(req.body.email, 150).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  if (!name) throw new ApiError(400, 'Nama wajib diisi');
  if (!isEmail(email)) throw new ApiError(400, 'Format email tidak valid');
  if (password.length < 8) throw new ApiError(400, 'Kata sandi minimal 8 karakter');

  const existing = await query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
  if (existing.length) throw new ApiError(409, 'Email sudah terdaftar');

  const id = crypto.randomUUID();
  await query(
    `INSERT INTO users (id, name, email, password_hash, role, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'Mekanik', FALSE, NOW(), NOW())`,
    [id, name, email, await bcrypt.hash(password, 12)]
  );

  const rows = await query('SELECT * FROM users WHERE id = ?', [id]);
  res.status(201).json({
    message: 'Registrasi berhasil. Akun menunggu aktivasi Admin.',
    user: publicUser(rows[0])
  });
});

/** REQ-AUTH-02: verifikasi kredensial dan status aktif akun. */
export const login = asyncHandler(async (req, res) => {
  const email = text(req.body.email, 150).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!email || !password) throw new ApiError(400, 'Email dan kata sandi wajib diisi');

  const rows = await query('SELECT * FROM users WHERE email = ? LIMIT 1', [email]);
  const user = rows[0];
  if (!user) throw new ApiError(401, 'Email belum terdaftar. Periksa kembali atau daftar akun baru.', 'USER_NOT_FOUND');

  // Dukungan hash lama hasil insert manual / backend versi sebelumnya.
  const stored = user.password_hash || '';
  const isBcrypt = /^\$2[aby]\$/.test(stored);
  const isSha256 = /^[a-f0-9]{64}$/i.test(stored);
  let valid = false;

  if (isBcrypt) {
    valid = await bcrypt.compare(password, stored);
  } else if (isSha256) {
    valid = crypto.createHash('sha256').update(password).digest('hex') === stored.toLowerCase();
  } else {
    valid = stored === password;
  }

  // Setelah cocok, simpan ulang memakai bcrypt.
  if (valid && !isBcrypt) {
    await query('UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?', [
      await bcrypt.hash(password, 12),
      user.id
    ]);
  }

  if (!valid) throw new ApiError(401, 'Kata sandi salah.', 'WRONG_PASSWORD');
  if (!user.is_active) {
    throw new ApiError(403, 'Akun belum diaktifkan oleh Admin.', 'INACTIVE');
  }

  res.json(await issueSession(user));
});

/** REQ-AUTH-03: refresh + rotasi token. */
export const refresh = asyncHandler(async (req, res) => {
  const token = req.body.refreshToken;
  if (!token) throw new ApiError(400, 'refreshToken wajib dikirim');

  let payload;
  try {
    payload = jwt.verify(token, env.jwt.secret);
  } catch {
    throw new ApiError(401, 'Refresh token tidak valid atau kedaluwarsa');
  }
  if (payload.type !== 'refresh') throw new ApiError(401, 'Refresh token tidak valid');

  const rows = await query(
    `SELECT id, user_id FROM refresh_tokens
     WHERE token_hash = ? AND revoked = FALSE AND expires_at > NOW() LIMIT 1`,
    [sha256(token)]
  );
  const stored = rows[0];
  if (!stored || stored.user_id !== payload.sub) {
    throw new ApiError(401, 'Sesi telah berakhir. Silakan login kembali.');
  }

  await query('UPDATE refresh_tokens SET revoked = TRUE WHERE id = ?', [stored.id]);

  const users = await query('SELECT * FROM users WHERE id = ? LIMIT 1', [payload.sub]);
  const user = users[0];
  if (!user) throw new ApiError(401, 'Akun tidak ditemukan');
  if (!user.is_active) throw new ApiError(403, 'Akun tidak aktif. Hubungi Admin.');

  res.json(await issueSession(user));
});

/** REQ-AUTH-04: pencabutan refresh token saat logout. */
export const logout = asyncHandler(async (req, res) => {
  const token = req.body?.refreshToken;
  if (token) {
    await query('UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash = ?', [sha256(token)]);
  } else {
    await query('UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = ? AND revoked = FALSE', [
      req.user.id
    ]);
  }
  res.json({ message: 'Logout berhasil' });
});

export const me = asyncHandler(async (req, res) => {
  const rows = await query('SELECT * FROM users WHERE id = ? LIMIT 1', [req.user.id]);
  if (!rows[0]) throw new ApiError(404, 'Akun tidak ditemukan');
  res.json(publicUser(rows[0]));
});
