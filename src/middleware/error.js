import { ApiError } from '../utils/http.js';

export const notFound = (req, res) => res.status(404).json({ message: 'Endpoint tidak ditemukan' });

export function errorHandler(error, req, res, _next) {
  if (error instanceof ApiError) {
    return res.status(error.status).json({ message: error.message, details: error.details });
  }
  if (error?.code === 'ER_ROW_IS_REFERENCED_2') {
    return res.status(409).json({ message: 'Data masih direferensikan oleh data lain' });
  }
  if (error?.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ message: 'Data duplikat: gunakan nilai unik lain' });
  }
  if (error?.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(404).json({ message: 'Data induk tidak ditemukan' });
  }
  if (
    error?.code === 'ECONNREFUSED' ||
    error?.code === 'PROTOCOL_CONNECTION_LOST' ||
    error?.code === 'ER_ACCESS_DENIED_ERROR' ||
    error?.code === 'ER_BAD_DB_ERROR' ||
    error?.code === 'ECONNRESET' ||
    error?.code === 'ETIMEDOUT' ||
    error?.code === 'ER_SERVER_SHUTDOWN' ||
    error?.code === 'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR'
  ) {
    console.error('[db]', error.code, error.message);
    return res.status(503).json({
      message: 'Database tidak dapat diakses. Pastikan MySQL berjalan dan database pitstop ada.'
    });
  }
  console.error('[api]', error);
  return res.status(500).json({ message: 'Terjadi kesalahan pada server' });
}
