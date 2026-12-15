const axios = require('axios');

function evaluateStockStatus(stok, batasMinimum) {
  const s = Number(stok);
  const b = Number(batasMinimum);
  if (s <= 0) return 'HABIS';
  if (s <= b) return 'MENIPIS';
  return 'AMAN';
}

function shouldNotifyTransition(prevStatus, nextStatus) {
  if (prevStatus === 'AMAN' && (nextStatus === 'MENIPIS' || nextStatus === 'HABIS')) {
    return true;
  }
  if (prevStatus === 'MENIPIS' && nextStatus === 'HABIS') {
    return true;
  }
  return false;
}

function parseChatIds(raw) {
  if (!raw || typeof raw !== 'string') return [];
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
    )
  );
}

function resolveRecipients(nextStatus, env = process.env) {
  if (nextStatus !== 'MENIPIS' && nextStatus !== 'HABIS') {
    return [];
  }
  return parseChatIds(env.TELEGRAM_CHAT_ID);
}

function formatAlertMessage({ namaBarang, stokTerkini, batasMinimum, satuan, statusBaru }) {
  const unit = satuan || 'pcs';
  const icon = statusBaru === 'HABIS' ? '🚨' : '⚠️';
  return (
    `${icon} *Peringatan Stok ${statusBaru} — ROKKUS*\n` +
    `• Barang: ${namaBarang}\n` +
    `• Stok Saat Ini: ${stokTerkini} ${unit}\n` +
    `• Batas Minimum: ${batasMinimum} ${unit}`
  );
}

function sanitizeError(err, token) {
  const msg = err && err.message ? String(err.message) : 'Telegram API error';
  return token ? msg.split(token).join('[REDACTED]') : msg;
}

async function notifyStockTransition(
  { itemId, namaBarang, satuan = 'pcs', prevStok, newStok, batasMinimum },
  { env = process.env, httpClient = axios } = {}
) {
  const enabled = String(env.TELEGRAM_ENABLED || 'false').toLowerCase() === 'true';
  const dryRun = String(env.TELEGRAM_DRY_RUN || 'true').toLowerCase() === 'true';

  const prevStatus = evaluateStockStatus(prevStok, batasMinimum);
  const nextStatus = evaluateStockStatus(newStok, batasMinimum);

  if (!shouldNotifyTransition(prevStatus, nextStatus)) {
    return { sent: false, reason: 'no_alert_transition', prevStatus, nextStatus, results: [] };
  }

  const recipients = resolveRecipients(nextStatus, env);
  if (recipients.length === 0) {
    return { sent: false, reason: 'no_recipients', prevStatus, nextStatus, results: [] };
  }

  const text = formatAlertMessage({
    namaBarang,
    stokTerkini: newStok,
    batasMinimum,
    satuan,
    statusBaru: nextStatus,
  });

  if (!enabled || dryRun) {
    const simulated = recipients.map((chatId) => ({
      chat_id: chatId,
      dryRun: true,
      payload: { chat_id: chatId, text, parse_mode: 'Markdown' },
    }));
    return { sent: true, dryRun: true, prevStatus, nextStatus, results: simulated };
  }

  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return { sent: false, reason: 'missing_telegram_token', prevStatus, nextStatus, results: [] };
  }

  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  const results = [];
  for (const chatId of recipients) {
    try {
      const res = await httpClient.post(
        url,
        { chat_id: chatId, text, parse_mode: 'Markdown' },
        { headers: { 'Content-Type': 'application/json' }, timeout: 15000 }
      );
      results.push({ chat_id: chatId, ok: true, status: res.status, data: res.data });
    } catch (err) {
      results.push({ chat_id: chatId, ok: false, error: sanitizeError(err, token) });
    }
  }

  return {
    sent: results.some((r) => r.ok),
    dryRun: false,
    itemId,
    prevStatus,
    nextStatus,
    results,
  };
}

module.exports = {
  evaluateStockStatus,
  shouldNotifyTransition,
  resolveRecipients,
  formatAlertMessage,
  notifyStockTransition,
};
