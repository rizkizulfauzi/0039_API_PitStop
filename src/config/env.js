import 'dotenv/config';

const required = (key, fallback) => {
  const value = process.env[key] ?? fallback;
  if (value === undefined || value === '') throw new Error(`ENV ${key} wajib diisi`);
  return value;
};

export const env = {
  port: Number(process.env.PORT || 3000),
  db: {
    host: required('DB_HOST', '127.0.0.1'),
    port: Number(process.env.DB_PORT || 3306),
    user: required('DB_USER', 'root'),
    password: process.env.DB_PASSWORD || '',
    database: required('DB_NAME', 'pitstop')
  },
  jwt: {
    secret: required('JWT_SECRET', 'pitstop-development-secret'),
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshDays: Number(process.env.JWT_REFRESH_DAYS || 7)
  }
};
