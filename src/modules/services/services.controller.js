import crypto from 'node:crypto';
import { query, withTransaction } from '../../config/database.js';
import { ApiError, asyncHandler } from '../../utils/http.js';
import {
  isIsoDate,
  jsonOrNull,
  pageParams,
  parseJson,
  text,
  toInt,
  toMoney
} from '../../utils/validate.js';

const mapService = (s) => ({
  id: s.id,
  vehicle_id: s.vehicle_id,
  user_id: s.user_id,
  service_date: s.service_date,
  service_type: s.service_type,
  description: s.description,
  odometer: Number(s.odometer),
  labor_cost: Number(s.labor_cost),
  total_cost: Number(s.total_cost),
  photo_path: s.photo_path,
  extra_details: parseJson(s.extra_details),
  plate_number: s.plate_number ?? null,
  vehicle_label: s.vehicle_label ?? null,
  customer_name: s.customer_name ?? null,
  customer_phone: s.customer_phone ?? null,
  recorded_by: s.recorded_by ?? null,
  part_count: s.part_count === undefined ? undefined : Number(s.part_count),
  created_at: s.created_at,
  updated_at: s.updated_at
});

const mapLine = (p) => ({
  id: p.id,
  part_id: p.part_id,
  sku: p.sku,
  name: p.name,
  qty: Number(p.qty),
  unit_price: Number(p.unit_price),
  subtotal: Number((Number(p.qty) * Number(p.unit_price)).toFixed(2))
});

const SELECT_SERVICE = `SELECT s.*, v.plate_number,
    CONCAT(v.brand, ' ', v.model) AS vehicle_label,
    c.name AS customer_name, c.phone AS customer_phone, u.name AS recorded_by,
    (SELECT COUNT(*) FROM service_parts sp WHERE sp.service_id = s.id) AS part_count
  FROM service_records s
  JOIN vehicles v ON v.id = s.vehicle_id
  JOIN customers c ON c.id = v.customer_id
  JOIN users u ON u.id = s.user_id`;

/** REQ-SRV-01: riwayat servis dengan paginasi (SRS 5.1). */
export const list = asyncHandler(async (req, res) => {
  const { page, limit, offset } = pageParams(req.query, 20, 100);
  const q = `%${text(req.query.q, 100)}%`;
  const where = ['(v.plate_number LIKE ? OR c.name LIKE ? OR s.service_type LIKE ?)'];
  const params = [q, q, q];

  if (req.query.vehicle_id) {
    where.push('s.vehicle_id = ?');
    params.push(req.query.vehicle_id);
  }
  if (isIsoDate(req.query.from)) {
    where.push('s.service_date >= ?');
    params.push(req.query.from);
  }
  if (isIsoDate(req.query.to)) {
    where.push('s.service_date <= ?');
    params.push(req.query.to);
  }

  const clause = `WHERE ${where.join(' AND ')}`;
  const totalRows = await query(
    `SELECT COUNT(*) AS total FROM service_records s
     JOIN vehicles v ON v.id = s.vehicle_id
     JOIN customers c ON c.id = v.customer_id ${clause}`,
    params
  );
  const rows = await query(
    `${SELECT_SERVICE} ${clause} ORDER BY s.service_date DESC, s.created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({ items: rows.map(mapService), total: Number(totalRows[0].total), page, limit });
});

async function loadService(id) {
  const rows = await query(`${SELECT_SERVICE} WHERE s.id = ? LIMIT 1`, [id]);
  if (!rows[0]) throw new ApiError(404, 'Riwayat servis tidak ditemukan');
  const parts = await query(
    `SELECT sp.*, p.sku, p.name FROM service_parts sp
     JOIN spare_parts p ON p.id = sp.part_id WHERE sp.service_id = ? ORDER BY p.name`,
    [id]
  );
  return { ...mapService(rows[0]), parts: parts.map(mapLine) };
}

export const detail = asyncHandler(async (req, res) => {
  res.json(await loadService(req.params.id));
});

function readPayload(body) {
  const vehicleId = text(body.vehicle_id, 36);
  const serviceDate = body.service_date;
  const serviceType = text(body.service_type, 120);
  const description = body.description === undefined ? null : text(body.description, 2000) || null;
  const odometer = toInt(body.odometer);
  const laborCost = toMoney(body.labor_cost ?? 0);
  const photoPath = body.photo_path ? text(body.photo_path, 255) : null;
  const extraDetails = jsonOrNull(body.extra_details);
  const rawParts = body.parts === undefined ? [] : body.parts;

  if (!vehicleId) throw new ApiError(400, 'Kendaraan wajib dipilih');
  if (!isIsoDate(serviceDate)) {
    throw new ApiError(400, 'Tanggal servis tidak valid. Gunakan format YYYY-MM-DD dan tanggal yang ada.');
  }
  if (!serviceType) throw new ApiError(400, 'Jenis layanan wajib diisi');
  if (odometer === null || odometer < 0) throw new ApiError(400, 'Odometer harus angka >= 0');
  if (laborCost === null) throw new ApiError(400, 'Biaya jasa harus angka >= 0');
  if (!Array.isArray(rawParts)) throw new ApiError(400, 'parts harus berupa array');
  if (body.extra_details !== undefined && body.extra_details !== null && extraDetails === null) {
    throw new ApiError(400, 'extra_details harus berupa objek JSON');
  }

  const seen = new Set();
  const parts = rawParts.map((raw) => {
    const partId = text(raw?.part_id, 36);
    const qty = toInt(raw?.qty);
    if (!partId) throw new ApiError(400, 'part_id sparepart wajib diisi');
    if (qty === null || qty < 1) throw new ApiError(400, 'Kuantitas sparepart minimal 1');
    if (seen.has(partId)) throw new ApiError(400, 'Sparepart yang sama tidak boleh dikirim dua kali');
    seen.add(partId);
    return { partId, qty };
  });

  return { vehicleId, serviceDate, serviceType, description, odometer, laborCost, photoPath, extraDetails, parts };
}

/**
 * REQ-SRV-02/03: total dihitung server, stok dikunci FOR UPDATE dan dipotong
 * dalam satu transaksi ACID. Stok kurang => ROLLBACK penuh + HTTP 409.
 */
export const create = asyncHandler(async (req, res) => {
  const payload = readPayload(req.body);

  const id = await withTransaction(async (conn) => {
    const [vehicles] = await conn.query('SELECT id FROM vehicles WHERE id = ? LIMIT 1', [
      payload.vehicleId
    ]);
    if (!vehicles.length) throw new ApiError(404, 'Kendaraan tidak ditemukan');

    const lines = [];
    if (payload.parts.length) {
      const ids = payload.parts.map((p) => p.partId);
      const [rows] = await conn.query(
        `SELECT id, sku, name, price, stock FROM spare_parts
         WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY id FOR UPDATE`,
        ids
      );
      if (rows.length !== ids.length) throw new ApiError(404, 'Sebagian sparepart tidak ditemukan');

      const byId = new Map(rows.map((row) => [row.id, row]));
      const shortages = [];
      for (const line of payload.parts) {
        const part = byId.get(line.partId);
        if (part.stock < line.qty) {
          shortages.push({
            part_id: part.id,
            sku: part.sku,
            name: part.name,
            requested: line.qty,
            available: Number(part.stock)
          });
        }
        lines.push({ part, qty: line.qty });
      }
      if (shortages.length) {
        throw new ApiError(409, 'Stok sparepart tidak mencukupi', { shortages });
      }
    }

    const partsTotal = lines.reduce(
      (sum, line) => sum + Number(line.part.price) * line.qty,
      0
    );
    const totalCost = Math.round((payload.laborCost + partsTotal) * 100) / 100;
    const serviceId = crypto.randomUUID();

    await conn.query(
      `INSERT INTO service_records
       (id, vehicle_id, user_id, service_date, service_type, description, odometer, labor_cost,
        total_cost, photo_path, extra_details, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [
        serviceId,
        payload.vehicleId,
        req.user.id,
        payload.serviceDate,
        payload.serviceType,
        payload.description,
        payload.odometer,
        payload.laborCost,
        totalCost,
        payload.photoPath,
        payload.extraDetails
      ]
    );

    for (const line of lines) {
      await conn.query(
        'INSERT INTO service_parts (id, service_id, part_id, qty, unit_price) VALUES (?, ?, ?, ?, ?)',
        [crypto.randomUUID(), serviceId, line.part.id, line.qty, line.part.price]
      );
      await conn.query('UPDATE spare_parts SET stock = stock - ?, updated_at = NOW() WHERE id = ?', [
        line.qty,
        line.part.id
      ]);
    }

    return serviceId;
  });

  res.status(201).json(await loadService(id));
});

/** Hapus riwayat servis + kembalikan stok secara atomik. */
export const remove = asyncHandler(async (req, res) => {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT id FROM service_records WHERE id = ? FOR UPDATE', [
      req.params.id
    ]);
    if (!rows.length) throw new ApiError(404, 'Riwayat servis tidak ditemukan');

    const [parts] = await conn.query(
      'SELECT part_id, qty FROM service_parts WHERE service_id = ?',
      [req.params.id]
    );
    for (const part of parts) {
      await conn.query('UPDATE spare_parts SET stock = stock + ?, updated_at = NOW() WHERE id = ?', [
        part.qty,
        part.part_id
      ]);
    }
    await conn.query('DELETE FROM service_records WHERE id = ?', [req.params.id]);
  });

  res.json({ message: 'Riwayat servis dihapus dan stok dikembalikan' });
});

/** Lampirkan atau ganti nama foto bukti tanpa mengubah data servis lain (REQ-SRV-01/04). */
export const updatePhoto = asyncHandler(async (req, res) => {
  const rows = await query('SELECT id FROM service_records WHERE id = ? LIMIT 1', [req.params.id]);
  if (!rows.length) throw new ApiError(404, 'Riwayat servis tidak ditemukan');

  const raw = req.body.photo_path;
  const photoPath = raw === undefined || raw === null || raw === '' ? null : text(raw, 255);
  if (raw !== undefined && raw !== null && raw !== '' && !photoPath) {
    throw new ApiError(400, 'photo_path tidak valid');
  }

  await query('UPDATE service_records SET photo_path = ?, updated_at = NOW() WHERE id = ?', [
    photoPath,
    req.params.id
  ]);
  res.json(await loadService(req.params.id));
});
