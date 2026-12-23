import crypto from 'node:crypto';
import { query } from '../../config/database.js';
import { ApiError, asyncHandler } from '../../utils/http.js';
import { jsonOrNull, pageParams, parseJson, text, toInt } from '../../utils/validate.js';

const mapVehicle = (v) => ({
  id: v.id,
  customer_id: v.customer_id,
  customer_name: v.customer_name ?? null,
  customer_phone: v.customer_phone ?? null,
  plate_number: v.plate_number,
  brand: v.brand,
  model: v.model,
  year: Number(v.year),
  engine_type: v.engine_type,
  custom_specs: parseJson(v.custom_specs),
  service_count: v.service_count === undefined ? undefined : Number(v.service_count),
  created_at: v.created_at,
  updated_at: v.updated_at
});

const SELECT_VEHICLE = `SELECT v.*, c.name AS customer_name, c.phone AS customer_phone
  FROM vehicles v JOIN customers c ON c.id = v.customer_id`;

/** REQ-VEH-01/02: daftar dan pencarian kendaraan Admin (berpaginasi, SRS 5.1). */
export const list = asyncHandler(async (req, res) => {
  const { page, limit, offset } = pageParams(req.query, 50, 200);
  const q = `%${text(req.query.q, 100)}%`;
  const where = ['(v.plate_number LIKE ? OR v.brand LIKE ? OR v.model LIKE ? OR c.name LIKE ?)'];
  const params = [q, q, q, q];
  if (req.query.customer_id) {
    where.push('v.customer_id = ?');
    params.push(req.query.customer_id);
  }
  const clause = `WHERE ${where.join(' AND ')}`;

  const totalRows = await query(
    `SELECT COUNT(*) AS total FROM vehicles v JOIN customers c ON c.id = v.customer_id ${clause}`,
    params
  );
  const rows = await query(
    `${SELECT_VEHICLE} ${clause} ORDER BY v.plate_number LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({
    items: rows.map(mapVehicle),
    total: Number(totalRows[0].total),
    page,
    limit
  });
});

export const detail = asyncHandler(async (req, res) => {
  const rows = await query(`${SELECT_VEHICLE} WHERE v.id = ? LIMIT 1`, [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Kendaraan tidak ditemukan');
  res.json(mapVehicle(rows[0]));
});

function readPayload(body, fallback = {}) {
  const customerId = body.customer_id === undefined ? fallback.customer_id : text(body.customer_id, 36);
  const plate = (body.plate_number === undefined ? fallback.plate_number : text(body.plate_number, 20))
    .toUpperCase()
    .replace(/\s+/g, ' ');
  const brand = body.brand === undefined ? fallback.brand : text(body.brand, 80);
  const model = body.model === undefined ? fallback.model : text(body.model, 100);
  const year = body.year === undefined ? fallback.year : toInt(body.year);
  const engineType = body.engine_type === undefined ? fallback.engine_type : text(body.engine_type, 80);
  const customSpecs =
    body.custom_specs === undefined ? fallback.custom_specs : jsonOrNull(body.custom_specs);

  const currentYear = new Date().getFullYear();
  if (!customerId) throw new ApiError(400, 'Pelanggan wajib dipilih');
  if (!plate) throw new ApiError(400, 'Nomor polisi wajib diisi');
  if (!brand) throw new ApiError(400, 'Merek kendaraan wajib diisi');
  if (!model) throw new ApiError(400, 'Model kendaraan wajib diisi');
  if (year === null || year < 1980 || year > currentYear + 1) {
    throw new ApiError(400, `Tahun kendaraan harus antara 1980 dan ${currentYear + 1}`);
  }
  if (!engineType) throw new ApiError(400, 'Tipe mesin wajib diisi');
  if (body.custom_specs !== undefined && body.custom_specs !== null && customSpecs === null) {
    throw new ApiError(400, 'custom_specs harus berupa objek JSON');
  }

  return { customerId, plate, brand, model, year, engineType, customSpecs };
}

async function assertCustomer(customerId) {
  const rows = await query('SELECT id FROM customers WHERE id = ? LIMIT 1', [customerId]);
  if (!rows.length) throw new ApiError(404, 'Pelanggan tidak ditemukan');
}

// REQ-VEH-02: unik case-insensitive; spasi diabaikan supaya "AB 1234 QA" = "AB1234QA".
const normalizePlate = (value) => (value || '').toUpperCase().replace(/\s+/g, '');

async function assertPlateUnique(plate, exceptId = null) {
  const rows = await query(
    `SELECT id FROM vehicles
      WHERE UPPER(REPLACE(plate_number, ' ', '')) = ?${exceptId ? ' AND id <> ?' : ''} LIMIT 1`,
    exceptId ? [normalizePlate(plate), exceptId] : [normalizePlate(plate)]
  );
  if (rows.length) throw new ApiError(409, 'Nomor polisi sudah terdaftar');
}

export const create = asyncHandler(async (req, res) => {
  const payload = readPayload(req.body);
  await assertCustomer(payload.customerId);
  await assertPlateUnique(payload.plate);

  const id = crypto.randomUUID();
  await query(
    `INSERT INTO vehicles (id, customer_id, plate_number, brand, model, year, engine_type, custom_specs, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
    [
      id,
      payload.customerId,
      payload.plate,
      payload.brand,
      payload.model,
      payload.year,
      payload.engineType,
      payload.customSpecs
    ]
  );
  const rows = await query(`${SELECT_VEHICLE} WHERE v.id = ?`, [id]);
  res.status(201).json(mapVehicle(rows[0]));
});

export const update = asyncHandler(async (req, res) => {
  const rows = await query('SELECT * FROM vehicles WHERE id = ? LIMIT 1', [req.params.id]);
  const current = rows[0];
  if (!current) throw new ApiError(404, 'Kendaraan tidak ditemukan');

  const payload = readPayload(req.body, current);
  if (payload.customerId !== current.customer_id) await assertCustomer(payload.customerId);
  if (normalizePlate(payload.plate) !== normalizePlate(current.plate_number)) {
    await assertPlateUnique(payload.plate, req.params.id);
  }

  await query(
    `UPDATE vehicles SET customer_id = ?, plate_number = ?, brand = ?, model = ?, year = ?,
     engine_type = ?, custom_specs = ?, updated_at = NOW() WHERE id = ?`,
    [
      payload.customerId,
      payload.plate,
      payload.brand,
      payload.model,
      payload.year,
      payload.engineType,
      payload.customSpecs,
      req.params.id
    ]
  );
  const updated = await query(`${SELECT_VEHICLE} WHERE v.id = ?`, [req.params.id]);
  res.json(mapVehicle(updated[0]));
});

/** REQ-VEH-03: tolak hapus kendaraan yang memiliki riwayat servis. */
export const remove = asyncHandler(async (req, res) => {
  const services = await query('SELECT id FROM service_records WHERE vehicle_id = ? LIMIT 1', [
    req.params.id
  ]);
  if (services.length) throw new ApiError(409, 'Kendaraan masih memiliki riwayat servis');

  const result = await query('DELETE FROM vehicles WHERE id = ?', [req.params.id]);
  if (!result.affectedRows) throw new ApiError(404, 'Kendaraan tidak ditemukan');
  res.json({ message: 'Kendaraan dihapus' });
});
