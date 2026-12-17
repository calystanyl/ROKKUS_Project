const axios = require('axios');

const PHYSICAL_ALERT_CATEGORIES = new Set(['bahan_utama', 'topping']);
const STATUS_SEVERITY = {
  AMAN: 0,
  MENIPIS: 1,
  HABIS: 2,
};

let activeCommandListener = null;

function formatCleanNumber(val) {
  const parsed = Number(val ?? 0);
  if (!Number.isFinite(parsed)) return '0';
  return String(Number(parsed.toFixed(2)));
}

// Alias backward-compatible
const formatAlertNumber = formatCleanNumber;

function isAlertableCategory(kategori) {
  if (kategori === undefined || kategori === null || String(kategori).trim() === '') {
    return true;
  }
  return PHYSICAL_ALERT_CATEGORIES.has(String(kategori).trim().toLowerCase());
}

function evaluateStockStatus(stok, batasMinimum) {
  const s = Number(stok);
  const b = Number(batasMinimum);
  if (s <= 0) return 'HABIS';
  if (s <= b) return 'MENIPIS';
  return 'AMAN';
}

function evaluateManualStatus(statusManual) {
  const normalized = String(statusManual || '').trim().toLowerCase();
  if (normalized === 'habis' || normalized === 'empty') return 'HABIS';
  if (
    normalized === 'hampir habis' ||
    normalized === 'menipis' ||
    normalized === 'low'
  ) {
    return 'MENIPIS';
  }
  return 'AMAN';
}

function evaluateEffectiveStatus(stokOrObj, batasMinimum, statusManual) {
  const stok =
    stokOrObj && typeof stokOrObj === 'object' ? stokOrObj.stok : stokOrObj;
  const bmin =
    stokOrObj && typeof stokOrObj === 'object'
      ? stokOrObj.batasMinimum
      : batasMinimum;
  const manual =
    stokOrObj && typeof stokOrObj === 'object'
      ? stokOrObj.statusManual
      : statusManual;

  const numericStatus = evaluateStockStatus(stok, bmin);
  const manualStatus = evaluateManualStatus(manual);

  return STATUS_SEVERITY[manualStatus] > STATUS_SEVERITY[numericStatus]
    ? manualStatus
    : numericStatus;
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

function formatAlertMessage({
  namaBarang,
  stokTerkini,
  batasMinimum,
  satuan,
  statusBaru,
  triggeredByManual = false,
  statusManual = null,
}) {
  const unit = satuan || 'pcs';
  const icon = statusBaru === 'HABIS' ? '🚨' : '⚠️';
  const stokFormatted = formatCleanNumber(stokTerkini);
  const minFormatted = formatCleanNumber(batasMinimum);

  const lines = [
    `${icon} *Peringatan Stok ${statusBaru} — ROKKUS*`,
    `• Barang: ${namaBarang}`,
    `• Stok Saat Ini: ${stokFormatted} ${unit}`,
    `• Batas Minimum: ${minFormatted} ${unit}`,
  ];

  if (triggeredByManual) {
    const label = statusManual || (statusBaru === 'HABIS' ? 'Habis' : 'Hampir Habis');
    lines.push(`• Keterangan: Perubahan status manual (${label})`);
  }

  return lines.join('\n');
}

function sanitizeError(err, token) {
  const msg = err && err.message ? String(err.message) : 'Telegram API error';
  return token ? msg.split(token).join('[REDACTED]') : msg;
}

async function getCriticalPhysicalItems(pool) {
  const result = await pool.query(
    `SELECT id, nama_barang, kategori, satuan, stok_terkini, batas_minimum,
            COALESCE(status_manual, 'Aman') AS status_manual
     FROM items
     WHERE LOWER(kategori) IN ('bahan_utama', 'topping')
     ORDER BY
       CASE WHEN LOWER(kategori) = 'bahan_utama' THEN 0 ELSE 1 END ASC,
       nama_barang ASC`
  );

  const habisItems = [];
  const menipisItems = [];
  const amanItems = [];

  for (const row of result.rows || []) {
    if (!isAlertableCategory(row.kategori)) continue;

    const effective = evaluateEffectiveStatus(
      row.stok_terkini,
      row.batas_minimum,
      row.status_manual
    );

    const normalizedRow = {
      id: row.id,
      nama_barang: row.nama_barang,
      kategori: row.kategori,
      satuan: row.satuan || 'pcs',
      stok_terkini: Number(row.stok_terkini ?? 0),
      batas_minimum: Number(row.batas_minimum ?? 0),
      status_manual: row.status_manual || 'Aman',
      effective_status: effective.toLowerCase(),
    };

    if (effective === 'HABIS') {
      habisItems.push(normalizedRow);
    } else if (effective === 'MENIPIS') {
      menipisItems.push(normalizedRow);
    } else {
      amanItems.push(normalizedRow);
    }
  }

  return {
    habisItems,
    menipisItems,
    amanItems,
    totalPhysical: habisItems.length + menipisItems.length + amanItems.length,
  };
}

function formatSummaryItemBlock(item, index, groupType) {
  const unit = item.satuan || 'pcs';
  const stokFormatted = formatCleanNumber(item.stok_terkini);
  const minFormatted = formatCleanNumber(item.batas_minimum);
  const manualLower = String(item.status_manual || '').trim().toLowerCase();

  const lines = [`${index + 1}. ${item.nama_barang}`];

  if (groupType === 'habis' && manualLower === 'habis') {
    lines.push('• Status: Habis');
  } else if (
    groupType === 'menipis' &&
    (manualLower === 'hampir habis' || manualLower === 'menipis')
  ) {
    lines.push('• Status: Hampir Habis');
  }

  lines.push(`• Stok saat ini: ${stokFormatted} ${unit}`);
  lines.push(`• Batas minimum: ${minFormatted} ${unit}`);

  return lines.join('\n');
}

function buildCriticalStockSummaryMessage({ habisItems = [], menipisItems = [] } = {}) {
  const validHabis = Array.isArray(habisItems)
    ? habisItems.filter((item) => isAlertableCategory(item?.kategori))
    : [];
  const validMenipis = Array.isArray(menipisItems)
    ? menipisItems.filter((item) => isAlertableCategory(item?.kategori))
    : [];

  if (validHabis.length === 0 && validMenipis.length === 0) {
    return '✅ Seluruh stok roti utama dan topping ROKKUS dalam kondisi AMAN.';
  }

  const sections = ['📦 Peringatan Stok — ROKKUS'];

  if (validHabis.length > 0) {
    const blocks = validHabis.map((item, idx) => formatSummaryItemBlock(item, idx, 'habis'));
    sections.push(`🚨 STOK HABIS (${validHabis.length} barang)\n\n${blocks.join('\n\n')}`);
  }

  if (validMenipis.length > 0) {
    const blocks = validMenipis.map((item, idx) => formatSummaryItemBlock(item, idx, 'menipis'));
    sections.push(`⚠️ STOK MENIPIS (${validMenipis.length} barang)\n\n${blocks.join('\n\n')}`);
  }

  return sections.join('\n\n');
}

async function sendTelegramText(
  text,
  { recipients, env = process.env, httpClient = axios, parseMode = null } = {}
) {
  const enabled = String(env.TELEGRAM_ENABLED || 'false').toLowerCase() === 'true';
  const dryRun = String(env.TELEGRAM_DRY_RUN || 'true').toLowerCase() === 'true';

  if (!Array.isArray(recipients) || recipients.length === 0) {
    return { sent: false, dryRun, reason: 'no_recipients', results: [] };
  }

  const buildPayload = (chatId) => {
    const payload = { chat_id: chatId, text };
    if (parseMode) payload.parse_mode = parseMode;
    return payload;
  };

  if (!enabled || dryRun) {
    const simulated = recipients.map((chatId) => ({
      chat_id: chatId,
      dryRun: true,
      payload: buildPayload(chatId),
    }));
    return { sent: true, dryRun: true, results: simulated };
  }

  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return { sent: false, dryRun: false, reason: 'missing_telegram_token', results: [] };
  }

  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  const results = [];
  for (const chatId of recipients) {
    try {
      const res = await httpClient.post(url, buildPayload(chatId), {
        headers: { 'Content-Type': 'application/json' },
        timeout: 15000,
      });
      results.push({ chat_id: chatId, ok: true, status: res.status, data: res.data });
    } catch (err) {
      results.push({ chat_id: chatId, ok: false, error: sanitizeError(err, token) });
    }
  }

  return {
    sent: results.some((r) => r.ok),
    dryRun: false,
    results,
  };
}

async function sendCriticalStockSummary(
  pool,
  { onlyIfCritical = false, env = process.env, httpClient = axios, chatIdOverride = null } = {}
) {
  const { habisItems, menipisItems, totalPhysical } = await getCriticalPhysicalItems(pool);

  if (onlyIfCritical && habisItems.length === 0 && menipisItems.length === 0) {
    return {
      sent: false,
      dryRun: false,
      reason: 'no_critical_items',
      habisCount: 0,
      menipisCount: 0,
      totalPhysical,
      results: [],
    };
  }

  const text = buildCriticalStockSummaryMessage({ habisItems, menipisItems });
  const recipients = chatIdOverride
    ? [String(chatIdOverride).trim()].filter(Boolean)
    : parseChatIds(env.TELEGRAM_CHAT_ID);

  const delivery = await sendTelegramText(text, {
    recipients,
    env,
    httpClient,
  });

  return {
    ...delivery,
    habisCount: habisItems.length,
    menipisCount: menipisItems.length,
    totalPhysical,
    message: text,
  };
}

async function notifyStockTransition(
  {
    itemId,
    namaBarang,
    kategori,
    satuan = 'pcs',
    prevStok,
    newStok,
    batasMinimum,
    prevBatasMinimum,
    prevStatusManual = null,
    newStatusManual = null,
  },
  { env = process.env, httpClient = axios } = {}
) {
  if (!isAlertableCategory(kategori)) {
    return {
      sent: false,
      reason: 'non_physical_category',
      kategori,
      results: [],
    };
  }

  const resolvedPrevMin =
    prevBatasMinimum !== undefined && prevBatasMinimum !== null
      ? prevBatasMinimum
      : batasMinimum;

  const prevStatus = evaluateEffectiveStatus(prevStok, resolvedPrevMin, prevStatusManual);
  const nextStatus = evaluateEffectiveStatus(newStok, batasMinimum, newStatusManual);

  if (!shouldNotifyTransition(prevStatus, nextStatus)) {
    return { sent: false, reason: 'no_alert_transition', prevStatus, nextStatus, results: [] };
  }

  const recipients = resolveRecipients(nextStatus, env);
  if (recipients.length === 0) {
    return { sent: false, reason: 'no_recipients', prevStatus, nextStatus, results: [] };
  }

  const nextNumericStatus = evaluateStockStatus(newStok, batasMinimum);
  const nextManualStatus = evaluateManualStatus(newStatusManual);
  const prevManualStatus = evaluateManualStatus(prevStatusManual);
  const triggeredByManual =
    STATUS_SEVERITY[nextManualStatus] > STATUS_SEVERITY[nextNumericStatus] &&
    STATUS_SEVERITY[nextManualStatus] > STATUS_SEVERITY[prevManualStatus];

  const text = formatAlertMessage({
    namaBarang,
    stokTerkini: newStok,
    batasMinimum,
    satuan,
    statusBaru: nextStatus,
    triggeredByManual,
    statusManual: newStatusManual,
  });

  const delivery = await sendTelegramText(text, {
    recipients,
    env,
    httpClient,
    parseMode: 'Markdown',
  });

  return {
    ...delivery,
    itemId,
    prevStatus,
    nextStatus,
    triggeredByManual,
  };
}

function startTelegramCommandListener(
  pool,
  { env = process.env, httpClient = axios } = {}
) {
  const isTestEnv =
    String(env.NODE_ENV || process.env.NODE_ENV || '').toLowerCase() === 'test';
  const enabled = String(env.TELEGRAM_ENABLED || 'false').toLowerCase() === 'true';
  const dryRun = String(env.TELEGRAM_DRY_RUN || 'true').toLowerCase() === 'true';
  const token = String(env.TELEGRAM_BOT_TOKEN || '').trim();

  if (isTestEnv || !enabled || dryRun || !token) {
    return { started: false, stop: () => {} };
  }

  if (activeCommandListener) {
    return activeCommandListener;
  }

  const allowedChatIds = new Set(parseChatIds(env.TELEGRAM_CHAT_ID));
  let stopped = false;
  let offset = 0;
  let initialized = false;
  let retryTimer = null;

  const scheduleNext = (delayMs) => {
    if (stopped) return;
    retryTimer = setTimeout(pollOnce, delayMs);
    if (typeof retryTimer.unref === 'function') {
      retryTimer.unref();
    }
  };

  const pollOnce = async () => {
    if (stopped) return;
    try {
      const timeoutSec = initialized ? 25 : 0;
      const res = await httpClient.get(
        `https://api.telegram.org/bot${token}/getUpdates`,
        {
          params: {
            offset,
            timeout: timeoutSec,
            allowed_updates: JSON.stringify(['message']),
          },
          timeout: (timeoutSec + 10) * 1000,
        }
      );

      const updates = Array.isArray(res.data?.result) ? res.data.result : [];
      if (!initialized) {
        // Lewati pesan lama sebelum server menyala agar tidak membalas perintah lawas
        if (updates.length > 0) {
          offset = updates[updates.length - 1].update_id + 1;
        }
        initialized = true;
        scheduleNext(500);
        return;
      }

      for (const upd of updates) {
        if (typeof upd.update_id === 'number') {
          offset = Math.max(offset, upd.update_id + 1);
        }

        const chatId = String(upd?.message?.chat?.id ?? '').trim();
        const text = String(upd?.message?.text || '').trim();
        if (!chatId || !text) continue;
        if (allowedChatIds.size > 0 && !allowedChatIds.has(chatId)) continue;

        if (/^\/(cekstok|stok)(?:@[a-zA-Z0-9_]+)?(?:\s|$)/i.test(text)) {
          await sendCriticalStockSummary(pool, {
            onlyIfCritical: false,
            env,
            httpClient,
            chatIdOverride: chatId,
          }).catch((err) =>
            console.warn(
              '[TelegramBot] Gagal membalas perintah /cekstok:',
              sanitizeError(err, token)
            )
          );
        }
      }

      scheduleNext(300);
    } catch (err) {
      if (!stopped) {
        console.warn(
          '[TelegramBot] Polling getUpdates tertunda:',
          sanitizeError(err, token)
        );
        scheduleNext(5000);
      }
    }
  };

  console.log('[TelegramBot] Listener perintah /cekstok & /stok aktif.');
  scheduleNext(1000);

  const handle = {
    started: true,
    stop: () => {
      stopped = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (activeCommandListener === handle) {
        activeCommandListener = null;
      }
    },
  };

  activeCommandListener = handle;
  return handle;
}

module.exports = {
  formatCleanNumber,
  formatAlertNumber,
  isAlertableCategory,
  evaluateStockStatus,
  evaluateManualStatus,
  evaluateEffectiveStatus,
  shouldNotifyTransition,
  resolveRecipients,
  formatAlertMessage,
  getCriticalPhysicalItems,
  buildCriticalStockSummaryMessage,
  sendCriticalStockSummary,
  notifyStockTransition,
  startTelegramCommandListener,
};
