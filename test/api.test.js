import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { pool } from '../src/config/database.js';

const suffix = Date.now().toString().slice(-6);
let baseUrl;
let server;

const api = async (path, { method = 'GET', token, body, raw = false } = {}) => {
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (raw) return { status: response.status, text: await response.text(), headers: response.headers };
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
};

let adminToken;
let refreshToken;
let mekanikToken;
const state = {};

test.before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

test('health check tersedia', async () => {
  const res = await api('/health');
  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'ok');
});

test('login admin berhasil dan mengembalikan token', async () => {
  const res = await api('/auth/login', {
    method: 'POST',
    body: { email: 'admin@pitstop.local', password: 'Admin12345' }
  });
  assert.equal(res.status, 200);
  assert.ok(res.data.accessToken);
  assert.ok(res.data.refreshToken);
  assert.equal(res.data.user.role, 'Admin');
  adminToken = res.data.accessToken;
  refreshToken = res.data.refreshToken;
});

test('login menolak kata sandi salah', async () => {
  const res = await api('/auth/login', {
    method: 'POST',
    body: { email: 'admin@pitstop.local', password: 'salah-sekali' }
  });
  assert.equal(res.status, 401);
});

test('rotasi refresh token mencabut token lama', async () => {
  const first = await api('/auth/refresh', { method: 'POST', body: { refreshToken } });
  assert.equal(first.status, 200);
  assert.ok(first.data.refreshToken);
  assert.notEqual(first.data.refreshToken, refreshToken);

  const reuse = await api('/auth/refresh', { method: 'POST', body: { refreshToken } });
  assert.equal(reuse.status, 401);

  refreshToken = first.data.refreshToken;
  adminToken = first.data.accessToken;
});

test('profil /auth/me mengembalikan akun aktif', async () => {
  const res = await api('/auth/me', { token: adminToken });
  assert.equal(res.status, 200);
  assert.equal(res.data.email, 'admin@pitstop.local');
});

test('registrasi mandiri menghasilkan akun nonaktif', async () => {
  const email = `mekanik.${suffix}@pitstop.local`;
  const register = await api('/auth/register', {
    method: 'POST',
    body: { name: 'Mekanik Baru', email, password: 'Mekanik12345' }
  });
  assert.equal(register.status, 201);
  assert.equal(register.data.user.is_active, false);
  assert.equal(register.data.user.role, 'Mekanik');
  state.mekanikEmail = email;
  state.mekanikId = register.data.user.id;

  const blocked = await api('/auth/login', {
    method: 'POST',
    body: { email, password: 'Mekanik12345' }
  });
  assert.equal(blocked.status, 403);
});

test('admin mengaktifkan akun mekanik baru', async () => {
  const res = await api(`/users/${state.mekanikId}`, {
    method: 'PUT',
    token: adminToken,
    body: { is_active: true }
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.is_active, true);

  const login = await api('/auth/login', {
    method: 'POST',
    body: { email: state.mekanikEmail, password: 'Mekanik12345' }
  });
  assert.equal(login.status, 200);
  mekanikToken = login.data.accessToken;
});

test('admin tidak dapat menonaktifkan akunnya sendiri', async () => {
  const me = await api('/auth/me', { token: adminToken });
  const res = await api(`/users/${me.data.id}`, {
    method: 'PUT',
    token: adminToken,
    body: { is_active: false }
  });
  assert.equal(res.status, 409);
});

test('admin tidak dapat menghapus akunnya sendiri', async () => {
  const me = await api('/auth/me', { token: adminToken });
  const res = await api(`/users/${me.data.id}`, { method: 'DELETE', token: adminToken });
  assert.equal(res.status, 409);
});

test('mekanik tidak boleh mengelola pelanggan', async () => {
  const res = await api('/customers', {
    method: 'POST',
    token: mekanikToken,
    body: { name: 'Tidak Boleh', phone: '0800' }
  });
  assert.equal(res.status, 403);
});

test('kategori dapat dibuat dan nama duplikat ditolak', async () => {
  const created = await api('/categories', {
    method: 'POST',
    token: adminToken,
    body: { name: `Kategori ${suffix}`, description: 'Kategori uji' }
  });
  assert.equal(created.status, 201);
  state.categoryId = created.data.id;

  const duplicate = await api('/categories', {
    method: 'POST',
    token: adminToken,
    body: { name: `Kategori ${suffix}` }
  });
  assert.equal(duplicate.status, 409);
});

test('sparepart baru tersimpan dengan status stok', async () => {
  const res = await api('/spare-parts', {
    method: 'POST',
    token: adminToken,
    body: {
      category_id: state.categoryId,
      sku: `SKU-${suffix}`,
      name: 'Filter Udara Uji',
      brand: 'Sakura',
      price: 50000,
      stock: 10,
      min_stock: 4
    }
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.stock_status, 'Aman');
  state.partId = res.data.id;
});

test('validasi harga negatif ditolak', async () => {
  const res = await api('/spare-parts', {
    method: 'POST',
    token: adminToken,
    body: {
      category_id: state.categoryId,
      sku: `SKU-NEG-${suffix}`,
      name: 'Harga Negatif',
      brand: 'X',
      price: -1,
      stock: 1,
      min_stock: 1
    }
  });
  assert.equal(res.status, 400);
});

test('mekanik dapat memperbarui stok sparepart', async () => {
  const res = await api(`/spare-parts/${state.partId}`, {
    method: 'PUT',
    token: mekanikToken,
    body: { stock: 12 }
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.stock, 12);
});

test('pelanggan dan kendaraan tersimpan dengan custom specs', async () => {
  const customer = await api('/customers', {
    method: 'POST',
    token: adminToken,
    body: { name: `Pelanggan ${suffix}`, phone: `08${suffix}1234`, address: 'Yogyakarta' }
  });
  assert.equal(customer.status, 201);
  state.customerId = customer.data.id;

  const vehicle = await api('/vehicles', {
    method: 'POST',
    token: adminToken,
    body: {
      customer_id: state.customerId,
      plate_number: `AB ${suffix} XY`,
      brand: 'Honda',
      model: 'Vario',
      year: 2023,
      engine_type: '125cc',
      custom_specs: { knalpot: 'racing', velg: 'ring 17' }
    }
  });
  assert.equal(vehicle.status, 201);
  assert.equal(vehicle.data.custom_specs.knalpot, 'racing');
  state.vehicleId = vehicle.data.id;
});

test('nomor polisi duplikat ditolak case-insensitive', async () => {
  const res = await api('/vehicles', {
    method: 'POST',
    token: adminToken,
    body: {
      customer_id: state.customerId,
      plate_number: `ab ${suffix} xy`,
      brand: 'Yamaha',
      model: 'Aerox',
      year: 2022,
      engine_type: '155cc'
    }
  });
  assert.equal(res.status, 409);
});

test('tahun kendaraan di bawah 1980 ditolak', async () => {
  const res = await api('/vehicles', {
    method: 'POST',
    token: adminToken,
    body: {
      customer_id: state.customerId,
      plate_number: `ZZ ${suffix}`,
      brand: 'Old',
      model: 'Timer',
      year: 1970,
      engine_type: '100cc'
    }
  });
  assert.equal(res.status, 400);
});

test('servis dihitung server, stok dipotong atomik', async () => {
  const before = await api(`/spare-parts/${state.partId}`, { token: adminToken });
  const res = await api('/services', {
    method: 'POST',
    token: adminToken,
    body: {
      vehicle_id: state.vehicleId,
      service_date: new Date().toISOString().slice(0, 10),
      service_type: 'Servis Uji',
      description: 'Uji transaksi',
      odometer: 1000,
      labor_cost: 20000,
      parts: [{ part_id: state.partId, qty: 2 }],
      extra_details: { mekanik: 'uji' }
    }
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.total_cost, 20000 + 50000 * 2);
  assert.equal(res.data.parts.length, 1);
  state.serviceId = res.data.id;

  const after = await api(`/spare-parts/${state.partId}`, { token: adminToken });
  assert.equal(after.data.stock, before.data.stock - 2);
});

test('stok kurang menghasilkan 409 tanpa memotong stok', async () => {
  const before = await api(`/spare-parts/${state.partId}`, { token: adminToken });
  const res = await api('/services', {
    method: 'POST',
    token: adminToken,
    body: {
      vehicle_id: state.vehicleId,
      service_date: new Date().toISOString().slice(0, 10),
      service_type: 'Servis Gagal',
      odometer: 1100,
      labor_cost: 10000,
      parts: [{ part_id: state.partId, qty: 999 }]
    }
  });
  assert.equal(res.status, 409);
  assert.ok(res.data.details.shortages.length >= 1);

  const after = await api(`/spare-parts/${state.partId}`, { token: adminToken });
  assert.equal(after.data.stock, before.data.stock);
});

test('riwayat servis muncul pada daftar berpaginasi', async () => {
  const res = await api(`/services?q=${suffix}&page=1&limit=5`, { token: adminToken });
  assert.equal(res.status, 200);
  assert.ok(res.data.total >= 1);
  assert.ok(res.data.items.some((item) => item.id === state.serviceId));
});

test('dashboard menampilkan ringkasan dan stok menipis', async () => {
  const res = await api('/dashboard/summary', { token: adminToken });
  assert.equal(res.status, 200);
  assert.ok(res.data.customers >= 1);
  assert.ok(res.data.vehicles >= 1);
  assert.ok(Array.isArray(res.data.low_stock_parts));
});

test('ekspor CSV tersedia untuk sparepart dan servis', async () => {
  const parts = await api('/exports/spare-parts.csv', { token: adminToken, raw: true });
  assert.equal(parts.status, 200);
  assert.match(parts.headers.get('content-type'), /text\/csv/);
  assert.match(parts.text, /"SKU","Nama"/);

  const services = await api('/exports/services.csv', { token: adminToken, raw: true });
  assert.equal(services.status, 200);
  assert.match(services.text, /Nomor Polisi/);
});

test('kategori yang dipakai sparepart tidak dapat dihapus', async () => {
  const res = await api(`/categories/${state.categoryId}`, { method: 'DELETE', token: adminToken });
  assert.equal(res.status, 409);
});

test('pelanggan yang memiliki kendaraan tidak dapat dihapus', async () => {
  const res = await api(`/customers/${state.customerId}`, { method: 'DELETE', token: adminToken });
  assert.equal(res.status, 409);
});

test('foto bukti dapat dilampirkan dan diganti', async () => {
  const attach = await api(`/services/${state.serviceId}/photo`, {
    method: 'PUT',
    token: adminToken,
    body: { photo_path: 'service-uji.jpg' }
  });
  assert.equal(attach.status, 200);
  assert.equal(attach.data.photo_path, 'service-uji.jpg');

  const clear = await api(`/services/${state.serviceId}/photo`, {
    method: 'PUT',
    token: adminToken,
    body: { photo_path: null }
  });
  assert.equal(clear.status, 200);
  assert.equal(clear.data.photo_path, null);

  const missing = await api('/services/00000000-0000-0000-0000-000000000000/photo', {
    method: 'PUT',
    token: adminToken,
    body: { photo_path: 'x.jpg' }
  });
  assert.equal(missing.status, 404);
});

test('filter stok menipis hanya mengembalikan barang di bawah minimum', async () => {
  const created = await api('/spare-parts', {
    method: 'POST',
    token: adminToken,
    body: {
      name: `Filter Stok ${suffix}`,
      sku: `LOW-${suffix}`,
      brand: 'Uji',
      category_id: state.categoryId,
      price: 5000,
      stock: 1,
      min_stock: 5
    }
  });
  assert.equal(created.status, 201);

  const res = await api('/spare-parts?low_stock=true&limit=200', { token: adminToken });
  assert.equal(res.status, 200);
  assert.ok(res.data.items.every((p) => p.stock <= p.min_stock));
  assert.ok(res.data.items.some((p) => p.id === created.data.id));
});

test('kendaraan dengan riwayat servis tidak dapat dihapus', async () => {
  const res = await api(`/vehicles/${state.vehicleId}`, { method: 'DELETE', token: adminToken });
  assert.equal(res.status, 409);
});

test('sparepart yang sudah dipakai servis tidak dapat dihapus', async () => {
  const res = await api(`/spare-parts/${state.partId}`, { method: 'DELETE', token: adminToken });
  assert.equal(res.status, 409);
});

test('hapus servis mengembalikan stok sparepart', async () => {
  const before = await api(`/spare-parts/${state.partId}`, { token: adminToken });
  const res = await api(`/services/${state.serviceId}`, { method: 'DELETE', token: adminToken });
  assert.equal(res.status, 200);

  const after = await api(`/spare-parts/${state.partId}`, { token: adminToken });
  assert.equal(after.data.stock, before.data.stock + 2);
});

test('daftar pelanggan berpaginasi', async () => {
  const res = await api('/customers?page=1&limit=1', { token: adminToken });
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.data.items));
  assert.equal(res.data.page, 1);
  assert.equal(res.data.limit, 1);
  assert.ok(res.data.items.length <= 1);
  assert.ok(res.data.total >= res.data.items.length);

  const next = await api('/customers?page=2&limit=1', { token: adminToken });
  assert.equal(next.status, 200);
  assert.equal(next.data.total, res.data.total);
});

test('daftar kendaraan berpaginasi', async () => {
  const res = await api('/vehicles?page=1&limit=1', { token: adminToken });
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.data.items));
  assert.equal(res.data.page, 1);
  assert.equal(res.data.limit, 1);
  assert.ok(res.data.total >= 1);
});

test('daftar pengguna berpaginasi', async () => {
  const res = await api('/users?page=1&limit=1', { token: adminToken });
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.data.items));
  assert.equal(res.data.items.length, 1);
  assert.ok(res.data.total >= 2);

  const filtered = await api('/users?role=Mekanik&limit=50', { token: adminToken });
  assert.equal(filtered.status, 200);
  assert.ok(filtered.data.items.every((u) => u.role === 'Mekanik'));
});

test('limit paginasi dibatasi batas atas', async () => {
  const res = await api('/spare-parts?limit=100000', { token: adminToken });
  assert.equal(res.status, 200);
  assert.equal(res.data.limit, 200);
});

test('email pengguna unik tanpa peduli huruf besar/kecil', async () => {
  const create = await api('/auth/register', {
    method: 'POST',
    body: { name: 'Unik', email: `Unik.${suffix}@pitstop.local`, password: 'Rahasia123' }
  });
  assert.equal(create.status, 201);
  assert.equal(create.data.user.email, `unik.${suffix}@pitstop.local`);

  const upper = await api('/auth/register', {
    method: 'POST',
    body: { name: 'Unik 2', email: `UNIK.${suffix}@PITSTOP.LOCAL`, password: 'Rahasia123' }
  });
  assert.equal(upper.status, 409);
});

test('nomor polisi unik meski beda spasi dan huruf', async () => {
  const a = await api('/vehicles', {
    method: 'POST',
    token: adminToken,
    body: {
      customer_id: state.customerId,
      plate_number: `QA ${suffix}`,
      brand: 'Honda',
      model: 'Beat',
      year: 2021,
      engine_type: '110cc'
    }
  });
  assert.equal(a.status, 201);

  const b = await api('/vehicles', {
    method: 'POST',
    token: adminToken,
    body: {
      customer_id: state.customerId,
      plate_number: `qa${suffix}`,
      brand: 'Honda',
      model: 'Beat',
      year: 2021,
      engine_type: '110cc'
    }
  });
  assert.equal(b.status, 409);
});

test('tanggal servis yang tidak ada di kalender ditolak 400', async () => {
  const res = await api('/services', {
    method: 'POST',
    token: adminToken,
    body: {
      vehicle_id: state.vehicleId,
      service_date: '2026-13-40',
      service_type: 'Uji Tanggal',
      odometer: 0,
      labor_cost: 0,
      parts: []
    }
  });
  assert.equal(res.status, 400);
});

test('dashboard hanya menghitung servis bulan berjalan', async () => {
  const before = await api('/dashboard/summary', { token: adminToken });
  assert.equal(before.status, 200);

  const old = await api('/services', {
    method: 'POST',
    token: adminToken,
    body: {
      vehicle_id: state.vehicleId,
      service_date: '2020-01-15',
      service_type: 'Servis Bulan Lalu',
      odometer: 10,
      labor_cost: 50000,
      parts: []
    }
  });
  assert.equal(old.status, 201);

  const after = await api('/dashboard/summary', { token: adminToken });
  assert.equal(after.data.services_this_month, before.data.services_this_month);
  assert.equal(after.data.revenue_this_month, before.data.revenue_this_month);
});

test('logout mencabut refresh token', async () => {
  const res = await api('/auth/logout', {
    method: 'POST',
    token: adminToken,
    body: { refreshToken }
  });
  assert.equal(res.status, 200);

  const reuse = await api('/auth/refresh', { method: 'POST', body: { refreshToken } });
  assert.equal(reuse.status, 401);
});
