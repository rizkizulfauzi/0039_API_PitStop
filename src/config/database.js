import mysql from 'mysql2/promise';
import { env } from './env.js';

export const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  dateStrings: true,
  // Deteksi koneksi yang sudah diputus MySQL (misal setelah MySQL di-restart)
  enableKeepAlive: true,
  keepAliveInitialDelay: 0
});

export async function query(sql, params = []) {
  try {
    const [rows] = await pool.query(sql, params);
    return rows;
  } catch (error) {
    // Koneksi lama bisa terputus kalau MySQL di-restart; buka koneksi baru lalu ulangi sekali.
    if (STALE_CONNECTION.has(error?.code)) {
      const [rows] = await pool.query(sql, params);
      return rows;
    }
    throw error;
  }
}

const STALE_CONNECTION = new Set([
  'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR',
  'PROTOCOL_CONNECTION_LOST',
  'ECONNRESET',
  'EPIPE',
  'ER_SERVER_SHUTDOWN'
]);

/** Satu koneksi + transaksi ACID (COMMIT/ROLLBACK) untuk pencatatan servis. */
export async function withTransaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
