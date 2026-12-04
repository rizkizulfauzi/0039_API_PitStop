import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { query } from '../config/database.js';
import { ApiError, asyncHandler } from '../utils/http.js';

export function signAccessToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, name: user.name, type: 'access' }, env.jwt.secret, {
    expiresIn: env.jwt.accessTtl
  });
}

export function signRefreshToken(user) {
  // jti unik wajib: tanpa ini token hasil rotasi bisa identik bila dibuat pada detik yang sama.
  return jwt.sign(
    { sub: user.id, type: 'refresh', jti: crypto.randomUUID() },
    env.jwt.secret,
    { expiresIn: `${env.jwt.refreshDays}d` }
  );
}

/** Verifikasi access token + status aktif akun (REQ-AUTH-02/03). */
export const auth = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) throw new ApiError(401, 'Token akses tidak ditemukan');

  let payload;
  try {
    payload = jwt.verify(header.slice(7), env.jwt.secret);
  } catch {
    throw new ApiError(401, 'Token tidak valid atau kedaluwarsa');
  }
  if (payload.type !== 'access') throw new ApiError(401, 'Token akses tidak valid');

  const rows = await query('SELECT id, name, email, role, is_active FROM users WHERE id = ? LIMIT 1', [
    payload.sub
  ]);
  const user = rows[0];
  if (!user) throw new ApiError(401, 'Akun tidak ditemukan');
  if (!user.is_active) throw new ApiError(403, 'Akun tidak aktif. Hubungi Admin.');

  req.user = { ...user, is_active: Boolean(user.is_active) };
  next();
});

/** Otorisasi RBAC tingkat middleware (REQ-USR-01). */
export const allow =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Belum terautentikasi'));
    if (!roles.includes(req.user.role)) {
      return next(new ApiError(403, 'Anda tidak memiliki hak akses untuk aksi ini'));
    }
    next();
  };
