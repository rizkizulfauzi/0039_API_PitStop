import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { env } from '../src/config/env.js';

/**
 * Backup database dengan mysqldump.
 *   npm run db:backup
 * Hasil: backups/pitstop-YYYYMMDD-HHmmss.sql (10 backup terbaru disimpan)
 */
const CANDIDATES = [
  'mysqldump',
  'C:/xampp/mysql/bin/mysqldump.exe',
  'C:/laragon/bin/mysql/mysql-8.4.3-winx64/bin/mysqldump.exe',
  'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysqldump.exe'
];

function findDump() {
  for (const bin of CANDIDATES) {
    const probe = spawnSync(bin, ['--version'], { encoding: 'utf8' });
    if (!probe.error && probe.status === 0) return bin;
  }
  throw new Error('mysqldump tidak ditemukan. Pasang MySQL client atau sesuaikan path di scripts/backup.js');
}

const bin = findDump();
const stamp = new Date()
  .toISOString()
  .replace(/[-:T]/g, '')
  .slice(0, 14);
const dir = path.resolve('backups');
fs.mkdirSync(dir, { recursive: true });
const target = path.join(dir, `pitstop-${stamp}.sql`);

// Kredensial lewat file sementara, bukan argumen CLI.
const optionFile = path.join(dir, `.my-backup-${stamp}.cnf`);
fs.writeFileSync(
  optionFile,
  `[client]\nhost=${env.db.host}\nport=${env.db.port}\nuser=${env.db.user}\npassword=${env.db.password}\n`,
  { mode: 0o600 }
);

const result = spawnSync(
  bin,
  [
    `--defaults-extra-file=${optionFile}`,
    '--single-transaction',
    '--routines',
    '--events',
    '--add-drop-table',
    env.db.database
  ],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
);

fs.rmSync(optionFile, { force: true });

if (result.status !== 0) {
  console.error('Backup gagal:', result.stderr || result.error?.message);
  process.exit(1);
}

fs.writeFileSync(target, result.stdout, 'utf8');
const sizeKb = (fs.statSync(target).size / 1024).toFixed(1);

// Simpan maksimal 10 backup terbaru.
const files = fs
  .readdirSync(dir)
  .filter((f) => /^pitstop-\d{14}\.sql$/.test(f))
  .sort()
  .reverse();
files.slice(10).forEach((old) => fs.rmSync(path.join(dir, old), { force: true }));

console.log(`Backup dibuat: ${target} (${sizeKb} KB)`);
