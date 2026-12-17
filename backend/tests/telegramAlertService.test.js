const test = require('node:test');
const assert = require('node:assert/strict');
const {
  formatCleanNumber,
  formatAlertNumber,
  isAlertableCategory,
  evaluateStockStatus,
  evaluateEffectiveStatus,
  shouldNotifyTransition,
  resolveRecipients,
  formatAlertMessage,
  buildCriticalStockSummaryMessage,
  sendCriticalStockSummary,
  notifyStockTransition,
} = require('../src/services/telegramAlertService');

test('evaluateStockStatus mengikuti aturan HABIS, MENIPIS, AMAN', () => {
  assert.equal(evaluateStockStatus(0, 5), 'HABIS');
  assert.equal(evaluateStockStatus(5, 5), 'MENIPIS');
  assert.equal(evaluateStockStatus(6, 5), 'AMAN');
});

test('shouldNotifyTransition mencegah duplikasi pada kondisi sama', () => {
  assert.equal(shouldNotifyTransition('AMAN', 'MENIPIS'), true);
  assert.equal(shouldNotifyTransition('AMAN', 'HABIS'), true);
  assert.equal(shouldNotifyTransition('MENIPIS', 'HABIS'), true);
  assert.equal(shouldNotifyTransition('MENIPIS', 'MENIPIS'), false);
  assert.equal(shouldNotifyTransition('HABIS', 'HABIS'), false);
});

test('resolveRecipients menggunakan satu TELEGRAM_CHAT_ID untuk MENIPIS dan HABIS', () => {
  assert.deepEqual(resolveRecipients('MENIPIS', { TELEGRAM_CHAT_ID: '12345' }), ['12345']);
  assert.deepEqual(resolveRecipients('HABIS', { TELEGRAM_CHAT_ID: '12345' }), ['12345']);
  assert.deepEqual(resolveRecipients('AMAN', { TELEGRAM_CHAT_ID: '12345' }), []);
});

test('notifyStockTransition mode dry-run tidak mengirim HTTP nyata', async () => {
  let called = 0;
  const mockHttp = { post: async () => { called += 1; return { status: 200, data: {} }; } };
  const res = await notifyStockTransition(
    { itemId: 1, namaBarang: 'Roti Coklat', satuan: 'pcs', prevStok: 10, newStok: 4, batasMinimum: 5 },
    {
      env: { TELEGRAM_ENABLED: 'true', TELEGRAM_DRY_RUN: 'true', TELEGRAM_CHAT_ID: '12345' },
      httpClient: mockHttp,
    }
  );
  assert.equal(called, 0);
  assert.equal(res.sent, true);
  assert.equal(res.dryRun, true);
});

test('notifyStockTransition menyensor token saat Telegram API gagal', async () => {
  const secretToken = '999999:SECRET_BOT_TOKEN';
  const failingHttp = {
    post: async () => {
      throw new Error(`Request failed: https://api.telegram.org/bot${secretToken}/sendMessage`);
    },
  };
  const res = await notifyStockTransition(
    { itemId: 1, namaBarang: 'Roti Coklat', satuan: 'pcs', prevStok: 4, newStok: 0, batasMinimum: 5 },
    {
      env: {
        TELEGRAM_ENABLED: 'true',
        TELEGRAM_DRY_RUN: 'false',
        TELEGRAM_BOT_TOKEN: secretToken,
        TELEGRAM_CHAT_ID: '12345',
      },
      httpClient: failingHttp,
    }
  );
  assert.equal(res.sent, false);
  assert.equal(res.results[0].ok, false);
  assert.equal(res.results[0].error.includes(secretToken), false);
});

test('stockController CRUD (getStockById, createStock, deleteStock) tidak error akibat prevRow/id', async () => {
  const dbPath = require.resolve('../src/config/db');
  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
      query: async (sql) => {
        if (sql.includes('LOWER(TRIM(nama_barang))')) {
          return { rowCount: 0, rows: [] };
        }
        if (sql.includes('DELETE')) {
          return { rowCount: 1, rows: [{ id: 1, nama_barang: 'Roti Coklat' }] };
        }
        return { rowCount: 1, rows: [{ id: 1, nama_barang: 'Roti Coklat', stok_terkini: 10, batas_minimum: 5 }] };
      },
    },
  };
  const { getStockById, createStock, deleteStock } = require('../src/controllers/stockController');
  const makeRes = () => ({
    code: 0,
    body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
  });

  const r1 = makeRes();
  await getStockById({ params: { id: 1 } }, r1);
  assert.equal(r1.code, 200);

  const r2 = makeRes();
  await createStock({ body: { nama_barang: 'Roti Coklat', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 10, stok_terkini: 10, batas_minimum: 5 } }, r2);
  assert.equal(r2.code, 201);

  const r3 = makeRes();
  await deleteStock({ params: { id: 1 } }, r3);
  assert.equal(r3.code, 200);
});

test('formatAlertNumber dan formatAlertMessage menghilangkan .00 pada bilangan bulat serta mempertahankan pecahan', () => {
  assert.equal(formatAlertNumber('0.00'), '0');
  assert.equal(formatAlertNumber('76.00'), '76');
  assert.equal(formatAlertNumber('9.00'), '9');
  assert.equal(formatAlertNumber('0.50'), '0.5');
  assert.equal(formatAlertNumber('9.50'), '9.5');

  const msgInt = formatAlertMessage({
    namaBarang: 'Stok Roti Hijau Pandan',
    stokTerkini: '0.00',
    batasMinimum: '76.00',
    satuan: 'pcs',
    statusBaru: 'HABIS',
  });
  assert.equal(msgInt.includes('0 pcs'), true);
  assert.equal(msgInt.includes('76 pcs'), true);
  assert.equal(msgInt.includes('.00'), false);

  const msgDecimal = formatAlertMessage({
    namaBarang: 'Telur Ayam',
    stokTerkini: '0.50',
    batasMinimum: '2.00',
    satuan: 'kg',
    statusBaru: 'MENIPIS',
  });
  assert.equal(msgDecimal.includes('0.5 kg'), true);
  assert.equal(msgDecimal.includes('2 kg'), true);
  assert.equal(msgDecimal.includes('.00'), false);
});

test('notifyStockTransition mengirim alert untuk topping saat stok turun melewati batas minimum dan mengecualikan menu', async () => {
  assert.equal(isAlertableCategory('bahan_utama'), true);
  assert.equal(isAlertableCategory('topping'), true);
  assert.equal(isAlertableCategory('Roti Manis'), false);
  assert.equal(isAlertableCategory('Roti Asin'), false);
  assert.equal(isAlertableCategory('Tambahan'), false);

  const resTopping = await notifyStockTransition(
    {
      itemId: 14,
      namaBarang: 'Sosis',
      kategori: 'topping',
      satuan: 'pack',
      prevStok: '12.00',
      newStok: '9.00',
      batasMinimum: '10.00',
      prevStatusManual: 'Aman',
      newStatusManual: 'Aman',
    },
    { env: { TELEGRAM_ENABLED: 'true', TELEGRAM_DRY_RUN: 'true', TELEGRAM_CHAT_ID: '12345' } }
  );
  assert.equal(resTopping.sent, true);
  assert.equal(resTopping.nextStatus, 'MENIPIS');
  const sentText = resTopping.results[0].payload.text;
  assert.equal(sentText.includes('9 pack'), true);
  assert.equal(sentText.includes('10 pack'), true);
  assert.equal(sentText.includes('.00'), false);

  const resMenu = await notifyStockTransition(
    {
      itemId: 20,
      namaBarang: 'Pistachio Kunafa',
      kategori: 'Roti Manis',
      satuan: 'pcs',
      prevStok: 5,
      newStok: 0,
      batasMinimum: 5,
    },
    { env: { TELEGRAM_ENABLED: 'true', TELEGRAM_DRY_RUN: 'true', TELEGRAM_CHAT_ID: '12345' } }
  );
  assert.equal(resMenu.sent, false);
  assert.equal(resMenu.reason, 'non_physical_category');
});

test('notifyStockTransition mengirim alert untuk topping saat status_manual diubah ke Hampir Habis atau Habis', async () => {
  assert.equal(evaluateEffectiveStatus(92, 46, 'Hampir Habis'), 'MENIPIS');
  assert.equal(evaluateEffectiveStatus(92, 46, 'Habis'), 'HABIS');
  assert.equal(evaluateEffectiveStatus(92, 46, 'Aman'), 'AMAN');

  const resHampirHabis = await notifyStockTransition(
    {
      itemId: 8,
      namaBarang: 'Selai Strawberry',
      kategori: 'topping',
      satuan: 'gram',
      prevStok: '92.00',
      newStok: '92.00',
      batasMinimum: '46.00',
      prevStatusManual: 'Aman',
      newStatusManual: 'Hampir Habis',
    },
    { env: { TELEGRAM_ENABLED: 'true', TELEGRAM_DRY_RUN: 'true', TELEGRAM_CHAT_ID: '12345' } }
  );
  assert.equal(resHampirHabis.sent, true);
  assert.equal(resHampirHabis.prevStatus, 'AMAN');
  assert.equal(resHampirHabis.nextStatus, 'MENIPIS');
  assert.equal(resHampirHabis.triggeredByManual, true);
  assert.equal(resHampirHabis.results[0].payload.text.includes('92 gram'), true);
  assert.equal(resHampirHabis.results[0].payload.text.includes('Perubahan status manual (Hampir Habis)'), true);

  const resHabis = await notifyStockTransition(
    {
      itemId: 44,
      namaBarang: 'Selai (Master UMKM)',
      kategori: 'topping',
      satuan: 'toples',
      prevStok: '18.00',
      newStok: '18.00',
      batasMinimum: '15.00',
      prevStatusManual: 'Hampir Habis',
      newStatusManual: 'Habis',
    },
    { env: { TELEGRAM_ENABLED: 'true', TELEGRAM_DRY_RUN: 'true', TELEGRAM_CHAT_ID: '12345' } }
  );
  assert.equal(resHabis.sent, true);
  assert.equal(resHabis.prevStatus, 'MENIPIS');
  assert.equal(resHabis.nextStatus, 'HABIS');
  assert.equal(resHabis.triggeredByManual, true);
  assert.equal(resHabis.results[0].payload.text.includes('18 toples'), true);
  assert.equal(resHabis.results[0].payload.text.includes('Perubahan status manual (Habis)'), true);
});

test('formatCleanNumber dan buildCriticalStockSummaryMessage mengelompokkan STOK HABIS & STOK MENIPIS khusus fisik tanpa .00', () => {
  assert.equal(formatCleanNumber('4.00'), '4');
  assert.equal(formatCleanNumber('10.00'), '10');
  assert.equal(formatCleanNumber('76.00'), '76');
  assert.equal(formatCleanNumber('0.50'), '0.5');

  const summaryMsg = buildCriticalStockSummaryMessage({
    habisItems: [
      {
        nama_barang: 'Coklat Silverqueen',
        kategori: 'topping',
        satuan: 'gram',
        stok_terkini: '148.00',
        batas_minimum: '74.00',
        status_manual: 'Habis',
      },
      {
        nama_barang: 'Pistachio Kunafa',
        kategori: 'Roti Manis',
        satuan: 'pcs',
        stok_terkini: 0,
        batas_minimum: 5,
        status_manual: 'Habis',
      },
    ],
    menipisItems: [
      {
        nama_barang: 'Stok Roti Hijau Pandan',
        kategori: 'bahan_utama',
        satuan: 'pcs',
        stok_terkini: '49.00',
        batas_minimum: '76.00',
        status_manual: 'Aman',
      },
      {
        nama_barang: 'Selai Lotus Biscoff',
        kategori: 'topping',
        satuan: 'gram',
        stok_terkini: '156.00',
        batas_minimum: '157.00',
        status_manual: 'Hampir Habis',
      },
    ],
  });

  assert.equal(summaryMsg.includes('📦 Peringatan Stok — ROKKUS'), true);
  assert.equal(summaryMsg.includes('🚨 STOK HABIS (1 barang)'), true);
  assert.equal(summaryMsg.includes('1. Coklat Silverqueen'), true);
  assert.equal(summaryMsg.includes('• Status: Habis'), true);
  assert.equal(summaryMsg.includes('Pistachio Kunafa'), false);
  assert.equal(summaryMsg.includes('⚠️ STOK MENIPIS (2 barang)'), true);
  assert.equal(summaryMsg.includes('1. Stok Roti Hijau Pandan'), true);
  assert.equal(summaryMsg.includes('49 pcs'), true);
  assert.equal(summaryMsg.includes('76 pcs'), true);
  assert.equal(summaryMsg.includes('2. Selai Lotus Biscoff'), true);
  assert.equal(summaryMsg.includes('• Status: Hampir Habis'), true);
  assert.equal(summaryMsg.includes('.00'), false);

  const safeMsg = buildCriticalStockSummaryMessage({ habisItems: [], menipisItems: [] });
  assert.equal(
    safeMsg,
    '✅ Seluruh stok roti utama dan topping ROKKUS dalam kondisi AMAN.'
  );

  const onlyMenipisMsg = buildCriticalStockSummaryMessage({
    habisItems: [],
    menipisItems: [
      {
        nama_barang: 'Telur Ayam',
        kategori: 'topping',
        satuan: 'kg',
        stok_terkini: '0.50',
        batas_minimum: '2.00',
        status_manual: 'Hampir Habis',
      },
    ],
  });
  assert.equal(onlyMenipisMsg.includes('STOK HABIS'), false);
  assert.equal(onlyMenipisMsg.includes('⚠️ STOK MENIPIS (1 barang)'), true);
  assert.equal(onlyMenipisMsg.includes('0.5 kg'), true);
  assert.equal(onlyMenipisMsg.includes('2 kg'), true);
});

test('sendCriticalStockSummary dan endpoint POST /api/v1/stocks/notify-telegram mengirim rekap stok kritis dengan benar', async () => {
  const safePool = {
    query: async () => ({
      rows: [
        {
          id: 1,
          nama_barang: 'Stok Roti Hijau Pandan',
          kategori: 'bahan_utama',
          satuan: 'pcs',
          stok_terkini: '120.00',
          batas_minimum: '76.00',
          status_manual: 'Aman',
        },
      ],
    }),
  };

  const skippedAuto = await sendCriticalStockSummary(safePool, {
    onlyIfCritical: true,
    env: { TELEGRAM_ENABLED: 'true', TELEGRAM_DRY_RUN: 'true', TELEGRAM_CHAT_ID: '12345' },
  });
  assert.equal(skippedAuto.sent, false);
  assert.equal(skippedAuto.reason, 'no_critical_items');

  const manualSafe = await sendCriticalStockSummary(safePool, {
    onlyIfCritical: false,
    env: { TELEGRAM_ENABLED: 'true', TELEGRAM_DRY_RUN: 'true', TELEGRAM_CHAT_ID: '12345' },
  });
  assert.equal(manualSafe.sent, true);
  assert.equal(manualSafe.habisCount, 0);
  assert.equal(manualSafe.menipisCount, 0);

  // Uji handler endpoint POST /api/v1/stocks/notify-telegram
  const prevChatId = process.env.TELEGRAM_CHAT_ID;
  const prevDryRun = process.env.TELEGRAM_DRY_RUN;
  const prevEnabled = process.env.TELEGRAM_ENABLED;
  process.env.TELEGRAM_CHAT_ID = '12345';
  process.env.TELEGRAM_DRY_RUN = 'true';
  process.env.TELEGRAM_ENABLED = 'true';

  const dbPath = require.resolve('../src/config/db');
  const stockCtrlPath = require.resolve('../src/controllers/stockController');
  delete require.cache[stockCtrlPath];
  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
      query: async () => ({
        rows: [
          {
            id: 1,
            nama_barang: 'Stok Roti Hijau Pandan',
            kategori: 'bahan_utama',
            satuan: 'pcs',
            stok_terkini: '49.00',
            batas_minimum: '76.00',
            status_manual: 'Aman',
          },
          {
            id: 5,
            nama_barang: 'Coklat Silverqueen',
            kategori: 'topping',
            satuan: 'gram',
            stok_terkini: '148.00',
            batas_minimum: '74.00',
            status_manual: 'Habis',
          },
        ],
      }),
    },
  };

  try {
    const { notifyTelegramStockSummary } = require('../src/controllers/stockController');
    const res = {
      code: 0,
      body: null,
      status(c) { this.code = c; return this; },
      json(b) { this.body = b; return this; },
    };
    await notifyTelegramStockSummary({}, res);
    assert.equal(res.code, 200);
    assert.equal(res.body.status, 'success');
    assert.equal(res.body.data.sent, true);
    assert.equal(res.body.data.habis_count, 1);
    assert.equal(res.body.data.menipis_count, 1);
  } finally {
    if (prevChatId === undefined) delete process.env.TELEGRAM_CHAT_ID;
    else process.env.TELEGRAM_CHAT_ID = prevChatId;
    if (prevDryRun === undefined) delete process.env.TELEGRAM_DRY_RUN;
    else process.env.TELEGRAM_DRY_RUN = prevDryRun;
    if (prevEnabled === undefined) delete process.env.TELEGRAM_ENABLED;
    else process.env.TELEGRAM_ENABLED = prevEnabled;
  }
});
