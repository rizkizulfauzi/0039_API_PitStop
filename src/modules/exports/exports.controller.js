import { query } from '../../config/database.js';
import { asyncHandler } from '../../utils/http.js';
import { isIsoDate } from '../../utils/validate.js';

const cell = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
const toCsv = (header, rows) =>
  ['\uFEFF' + header.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))].join('\r\n');

const sendCsv = (res, filename, content) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(content);
};

/** REQ-EXP-01: ekspor inventaris sparepart ke CSV UTF-8. */
export const sparePartsCsv = asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT p.sku, p.name, p.brand, c.name AS category_name, p.price, p.stock, p.min_stock,
            CASE WHEN p.stock <= 0 THEN 'Habis'
                 WHEN p.stock <= p.min_stock THEN 'Menipis'
                 ELSE 'Aman' END AS stock_status
     FROM spare_parts p JOIN categories c ON c.id = p.category_id
     ORDER BY p.name`
  );

  const csv = toCsv(
    ['SKU', 'Nama', 'Merek', 'Kategori', 'Harga', 'Stok', 'Stok Minimum', 'Status Stok'],
    rows.map((r) => [r.sku, r.name, r.brand, r.category_name, r.price, r.stock, r.min_stock, r.stock_status])
  );
  sendCsv(res, 'pitstop-sparepart.csv', csv);
});

/** REQ-EXP-01: ekspor riwayat servis ke CSV UTF-8. */
export const servicesCsv = asyncHandler(async (req, res) => {
  const where = [];
  const params = [];
  if (isIsoDate(req.query.from)) {
    where.push('s.service_date >= ?');
    params.push(req.query.from);
  }
  if (isIsoDate(req.query.to)) {
    where.push('s.service_date <= ?');
    params.push(req.query.to);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const rows = await query(
    `SELECT s.service_date, v.plate_number, CONCAT(v.brand, ' ', v.model) AS vehicle_label,
            c.name AS customer_name, s.service_type, s.odometer, s.labor_cost, s.total_cost,
            COALESCE(GROUP_CONCAT(CONCAT(p.name, ' x', sp.qty) ORDER BY p.name SEPARATOR '; '), '')
              AS parts,
            s.description, s.photo_path, u.name AS recorded_by
     FROM service_records s
     JOIN vehicles v ON v.id = s.vehicle_id
     JOIN customers c ON c.id = v.customer_id
     JOIN users u ON u.id = s.user_id
     LEFT JOIN service_parts sp ON sp.service_id = s.id
     LEFT JOIN spare_parts p ON p.id = sp.part_id
     ${clause}
     GROUP BY s.id
     ORDER BY s.service_date DESC, s.created_at DESC`,
    params
  );

  const csv = toCsv(
    [
      'Tanggal',
      'Nomor Polisi',
      'Kendaraan',
      'Pelanggan',
      'Jenis Servis',
      'Odometer',
      'Biaya Jasa',
      'Total Biaya',
      'Sparepart',
      'Keterangan',
      'Foto Bukti',
      'Dicatat Oleh'
    ],
    rows.map((r) => [
      r.service_date,
      r.plate_number,
      r.vehicle_label,
      r.customer_name,
      r.service_type,
      r.odometer,
      r.labor_cost,
      r.total_cost,
      r.parts,
      r.description,
      r.photo_path,
      r.recorded_by
    ])
  );
  sendCsv(res, 'pitstop-servis.csv', csv);
});
