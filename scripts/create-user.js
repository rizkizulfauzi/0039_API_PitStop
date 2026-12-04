import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query, pool } from '../src/config/database.js';

/**
 * Membuat atau memperbarui akun langsung dari terminal (password di-hash bcrypt).
 *
 *   npm run user:create -- --email dosen@pitstop.local --password Rahasia123 --role Admin --name "Dosen"
 *
 * Opsi: --role Admin|Mekanik (default Admin), --name, --inactive (buat tanpa aktivasi)
 */
function arg(flag, fallback = null) {
  const index = process.argv.indexOf(flag);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

async function main() {
  const email = (arg('--email') || '').trim().toLowerCase();
  const password = arg('--password') || '';
  const role = arg('--role', 'Admin');
  const name = arg('--name', email.split('@')[0] || 'Pengguna PitStop');
  const active = !process.argv.includes('--inactive');

  if (!/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error('--email wajib valid, contoh: --email admin@pitstop.local');
  }
  if (password.length < 8) {
    throw new Error('--password minimal 8 karakter');
  }
  if (!['Admin', 'Mekanik'].includes(role)) {
    throw new Error('--role harus Admin atau Mekanik');
  }

  const hash = await bcrypt.hash(password, 12);
  const existing = await query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

  if (existing.length) {
    await query(
      'UPDATE users SET name = ?, password_hash = ?, role = ?, is_active = ?, updated_at = ? WHERE id = ?',
      [name, hash, role, active, now, existing[0].id]
    );
    console.log(`Akun diperbarui: ${email} (${role}, ${active ? 'aktif' : 'nonaktif'})`);
  } else {
    await query(
      `INSERT INTO users (id, name, email, password_hash, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), name, email, hash, role, active, now, now]
    );
    console.log(`Akun dibuat: ${email} (${role}, ${active ? 'aktif' : 'nonaktif'})`);
  }

  await pool.end();
}

main().catch(async (error) => {
  console.error(`Gagal: ${error.message}`);
  await pool.end();
  process.exit(1);
});
