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
  console.error('[api]', error);
  return res.status(500).json({ message: 'Terjadi kesalahan pada server' });
}
