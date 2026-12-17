// Jalankan: node --test src/utils/analyticsEmbed.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ANALYTICS_TABS, DEFAULT_ANALYTICS_URL, analyticsHealthUrl, analyticsUrl, findTab, normalizeBaseUrl,
} from './analyticsEmbed.js';

test('lima analisis tersedia dengan key dan path unik', () => {
  assert.equal(ANALYTICS_TABS.length, 5);
  assert.equal(new Set(ANALYTICS_TABS.map((t) => t.path)).size, 5);
});

test('normalizeBaseUrl: kosong -> bawaan, hapus spasi dan garis miring akhir', () => {
  assert.equal(normalizeBaseUrl(undefined), DEFAULT_ANALYTICS_URL);
  assert.equal(normalizeBaseUrl('  '), DEFAULT_ANALYTICS_URL);
  assert.equal(normalizeBaseUrl(' https://a.test/analitik// '), 'https://a.test/analitik');
});

test('analyticsUrl dan health url', () => {
  assert.equal(analyticsUrl('http://x:8501/', 'produk-terlaris'), 'http://x:8501/produk-terlaris?embed=true');
  assert.equal(analyticsUrl('http://x:8501', '/produk-terlaris', { embed: false }), 'http://x:8501/produk-terlaris');
  assert.equal(analyticsUrl('http://x:8501', '', { embed: false }), 'http://x:8501');
  assert.equal(analyticsHealthUrl('http://x:8501/'), 'http://x:8501/_stcore/health');
});

test('findTab: key tidak dikenal -> tab pertama', () => {
  assert.equal(findTab('perputaran-stok').label, 'Perputaran Stok');
  assert.equal(findTab('???').key, ANALYTICS_TABS[0].key);
});

test('path tab sama dengan url_path halaman Streamlit di app.py', () => {
  const app = readFileSync(new URL('../../../data/data-science/rokkus-dashboard/app.py', import.meta.url), 'utf8');
  const paths = [...app.matchAll(/url_path="([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(paths, ANALYTICS_TABS.map((t) => t.path).sort());
});

test('rute /analitik hanya untuk Manajer dan menu hanya pada cabang Manajer', () => {
  const routes = readFileSync(new URL('../routes/AppRoutes.jsx', import.meta.url), 'utf8');
  assert.match(routes, /path="\/analitik"\s+element=\{\s*<ProtectedRoute allowedRoles=\{\[ROLES\.MANAJER\]\}>\s*<DashboardAnalitik \/>/);
  const layout = readFileSync(new URL('../layouts/DashboardLayout.jsx', import.meta.url), 'utf8');
  const [pemilikPart, manajerPart] = layout.split('    : [');
  assert.ok(!pemilikPart.includes('/analitik'));
  assert.ok(manajerPart.includes("to: '/analitik'"));
});
