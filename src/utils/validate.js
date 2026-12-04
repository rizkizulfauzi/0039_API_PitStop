export const isEmail = (value) =>
  typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export const text = (value, max = 255) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export const optionalText = (value, max = 4000) => {
  const out = text(value, max);
  return out === '' ? null : out;
};

export const toInt = (value) => {
  const n = Number(value);
  return Number.isInteger(n) ? n : null;
};

export const toMoney = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
};

export const isIsoDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export const jsonOrNull = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'object') return JSON.stringify(value);
  if (typeof value === 'string') {
    try {
      JSON.parse(value);
      return value;
    } catch {
      return null;
    }
  }
  return null;
};

export const parseJson = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

export const pageParams = (query, defaultLimit = 20, maxLimit = 100) => {
  const page = Math.max(1, toInt(query.page) ?? 1);
  const limit = Math.min(maxLimit, Math.max(1, toInt(query.limit) ?? defaultLimit));
  return { page, limit, offset: (page - 1) * limit };
};
