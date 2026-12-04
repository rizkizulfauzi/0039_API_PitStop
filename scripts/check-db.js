import { query, pool } from '../src/config/database.js';

/**
 * Cek koneksi database sesuai Backend/.env
 *   npm run db:check
 */
try {
  const [info] = await query('SELECT VERSION() AS version, DATABASE() AS db, @@port AS port');
  console.log(`Terhubung ke : ${info.version} (port ${info.port}), database "${info.db}"`);

  const tables = await query('SHOW TABLES');
  const names = tables.map((row) => Object.values(row)[0]);
  console.log(`Tabel        : ${names.length ? names.join(', ') : '(kosong)'}`);

  if (names.includes('users')) {
    const [count] = await query('SELECT COUNT(*) AS total FROM users');
    const users = await query('SELECT email, role, is_active FROM users ORDER BY created_at');
    console.log(`Akun         : ${count.total}`);
    users.forEach((u) => console.log(`  - ${u.email} (${u.role}, ${u.is_active ? 'aktif' : 'nonaktif'})`));
  } else {
    console.log('Tabel users belum ada — jalankan: mysql -u root < database/schema.sql');
  }
} catch (error) {
  console.error(`Gagal terhubung: ${error.code || ''} ${error.message}`);
  console.error('Periksa DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME di Backend/.env');
  console.error('Pastikan service MySQL berjalan (services.msc -> MySQL80 -> Start).');
  process.exitCode = 1;
} finally {
  await pool.end();
}
