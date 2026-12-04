import { query } from '../../config/database.js';
import { asyncHandler } from '../../utils/http.js';

/** REQ-DSH-01: ringkasan operasional bengkel untuk Beranda Admin. */
export const summary = asyncHandler(async (req, res) => {
  const counts = await query(
    `SELECT
       (SELECT COUNT(*) FROM customers) AS customers,
       (SELECT COUNT(*) FROM vehicles) AS vehicles,
       (SELECT COUNT(*) FROM spare_parts) AS spare_parts,
       (SELECT COUNT(*) FROM users WHERE role = 'Mekanik') AS mechanics`
  );
  const monthly = await query(
    `SELECT COUNT(*) AS services_this_month, COALESCE(SUM(total_cost), 0) AS revenue_this_month
     FROM service_records
     WHERE service_date >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
       AND service_date < DATE_ADD(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 1 MONTH)`
  );
  const lowStock = await query(
    `SELECT p.id, p.sku, p.name, p.brand, p.stock, p.min_stock, c.name AS category_name
     FROM spare_parts p JOIN categories c ON c.id = p.category_id
     WHERE p.stock <= p.min_stock
     ORDER BY p.stock ASC, p.name ASC
     LIMIT 10`
  );
  const lowStockCount = await query(
    'SELECT COUNT(*) AS total FROM spare_parts WHERE stock <= min_stock'
  );
  const recent = await query(
    `SELECT s.id, s.service_date, s.service_type, s.total_cost, v.plate_number,
            CONCAT(v.brand, ' ', v.model) AS vehicle_label, c.name AS customer_name
     FROM service_records s
     JOIN vehicles v ON v.id = s.vehicle_id
     JOIN customers c ON c.id = v.customer_id
     ORDER BY s.service_date DESC, s.created_at DESC
     LIMIT 5`
  );

  res.json({
    customers: Number(counts[0].customers),
    vehicles: Number(counts[0].vehicles),
    spare_parts: Number(counts[0].spare_parts),
    mechanics: Number(counts[0].mechanics),
    services_this_month: Number(monthly[0].services_this_month),
    revenue_this_month: Number(monthly[0].revenue_this_month),
    low_stock_count: Number(lowStockCount[0].total),
    low_stock_parts: lowStock.map((p) => ({
      ...p,
      stock: Number(p.stock),
      min_stock: Number(p.min_stock)
    })),
    recent_services: recent.map((s) => ({ ...s, total_cost: Number(s.total_cost) }))
  });
});
