const test = require('node:test');
const assert = require('node:assert/strict');
const {
  evaluateStockStatus,
  shouldNotifyTransition,
  resolveRecipients,
  notifyStockTransition,
} = require('../src/services/whatsappAlertService');

test('evaluateStockStatus mengikuti aturan HABIS, MENIPIS, AMAN', () => {
  assert.equal(evaluateStockStatus(0, 5), 'HABIS');
  assert.equal(evaluateStockStatus(5, 5), 'MENIPIS');
  assert.equal(evaluateStockStatus(3, 5), 'MENIPIS');
  assert.equal(evaluateStockStatus(6, 5), 'AMAN');
});

test('shouldNotifyTransition hanya aktif pada transisi memburuk dan mencegah duplikasi', () => {
  assert.equal(shouldNotifyTransition('AMAN', 'MENIPIS'), true);
  assert.equal(shouldNotifyTransition('AMAN', 'HABIS'), true);
  assert.equal(shouldNotifyTransition('MENIPIS', 'HABIS'), true);
  // Kondisi sama / membaik tidak dikirim ulang
  assert.equal(shouldNotifyTransition('MENIPIS', 'MENIPIS'), false);
  assert.equal(shouldNotifyTransition('HABIS', 'HABIS'), false);
  assert.equal(shouldNotifyTransition('AMAN', 'AMAN'), false);
  assert.equal(shouldNotifyTransition('HABIS', 'AMAN'), false);
});

test('resolveRecipients membedakan Manajer (MENIPIS) dan Manajer+Pemilik (HABIS)', () => {
  const env = {
    WHATSAPP_MANAGER_PHONES: '628111111111, 628222222222',
    WHATSAPP_OWNER_PHONES: '628333333333, 628111111111',
  };
  assert.deepEqual(resolveRecipients('MENIPIS', env), ['628111111111', '628222222222']);
  assert.deepEqual(resolveRecipients('HABIS', env), ['628111111111', '628222222222', '628333333333']);
});

test('notifyStockTransition mode dry-run tidak mengirim HTTP nyata', async () => {
  let called = 0;
  const mockHttp = {
    post: async () => {
      called += 1;
      return { status: 200, data: {} };
    },
  };
  const res = await notifyStockTransition(
    { itemId: 1, namaBarang: 'Roti Coklat', satuan: 'pcs', prevStok: 10, newStok: 4, batasMinimum: 5 },
    {
      env: {
        WHATSAPP_ALERT_ENABLED: 'true',
        WHATSAPP_DRY_RUN: 'true',
        WHATSAPP_MANAGER_PHONES: '628111111111',
      },
      httpClient: mockHttp,
    }
  );
  assert.equal(called, 0);
  assert.equal(res.sent, true);
  assert.equal(res.dryRun, true);
  assert.equal(res.nextStatus, 'MENIPIS');
});

test('notifyStockTransition menangani kegagalan WhatsApp API tanpa throw', async () => {
  const failingHttp = {
    post: async () => {
      throw new Error('Network Error 503');
    },
  };
  const res = await notifyStockTransition(
    { itemId: 1, namaBarang: 'Roti Coklat', satuan: 'pcs', prevStok: 4, newStok: 0, batasMinimum: 5 },
    {
      env: {
        WHATSAPP_ALERT_ENABLED: 'true',
        WHATSAPP_DRY_RUN: 'false',
        WHATSAPP_ACCESS_TOKEN: 'dummy-token',
        WHATSAPP_PHONE_NUMBER_ID: '123456',
        WHATSAPP_MANAGER_PHONES: '628111111111',
        WHATSAPP_OWNER_PHONES: '628333333333',
      },
      httpClient: failingHttp,
    }
  );
  assert.equal(res.sent, false);
  assert.equal(res.results.length, 2);
  assert.equal(res.results[0].ok, false);
});
