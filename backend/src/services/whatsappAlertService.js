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

function parsePhoneList(raw) {
  if (!raw || typeof raw !== 'string') return [];
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)
    )
  );
}

function resolveRecipients(nextStatus, env = process.env) {
  const managers = parsePhoneList(env.WHATSAPP_MANAGER_PHONES);
  const owners = parsePhoneList(env.WHATSAPP_OWNER_PHONES);
  if (nextStatus === 'MENIPIS') return managers;
  if (nextStatus === 'HABIS') return Array.from(new Set([...managers, ...owners]));
  return [];
}

function buildTemplatePayload(to, { namaBarang, stokTerkini, batasMinimum, satuan, statusBaru }, env = process.env) {
  const templateName = env.WHATSAPP_ALERT_TEMPLATE_NAME || 'rokkus_stock_alert';
  const langCode = env.WHATSAPP_ALERT_TEMPLATE_LANG || 'id';
  return {
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: {
      name: templateName,
      language: { code: langCode },
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', text: String(namaBarang) },
            { type: 'text', text: String(statusBaru) },
            { type: 'text', text: `${stokTerkini} ${satuan || 'pcs'}` },
            { type: 'text', text: `${batasMinimum} ${satuan || 'pcs'}` },
          ],
        },
      ],
    },
  };
}

async function notifyStockTransition(
  { itemId, namaBarang, satuan = 'pcs', prevStok, newStok, batasMinimum },
  { env = process.env, httpClient = axios } = {}
) {
  const enabled = String(env.WHATSAPP_ALERT_ENABLED || 'false').toLowerCase() === 'true';
  const dryRun = String(env.WHATSAPP_DRY_RUN || 'true').toLowerCase() === 'true';

  const prevStatus = evaluateStockStatus(prevStok, batasMinimum);
  const nextStatus = evaluateStockStatus(newStok, batasMinimum);

  if (!shouldNotifyTransition(prevStatus, nextStatus)) {
    return { sent: false, reason: 'no_alert_transition', prevStatus, nextStatus, results: [] };
  }

  const recipients = resolveRecipients(nextStatus, env);
  if (recipients.length === 0) {
    return { sent: false, reason: 'no_recipients', prevStatus, nextStatus, results: [] };
  }

  if (!enabled || dryRun) {
    const simulated = recipients.map((to) => ({
      to,
      dryRun: true,
      payload: buildTemplatePayload(to, { namaBarang, stokTerkini: newStok, batasMinimum, satuan, statusBaru: nextStatus }, env),
    }));
    return { sent: true, dryRun: true, prevStatus, nextStatus, results: simulated };
  }

  const token = env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) {
    return { sent: false, reason: 'missing_whatsapp_credentials', prevStatus, nextStatus, results: [] };
  }

  const url = `https://graph.facebook.com/v19.0/${phoneNumberId}/messages`;
  const results = [];
  for (const to of recipients) {
    try {
      const payload = buildTemplatePayload(
        to,
        { namaBarang, stokTerkini: newStok, batasMinimum, satuan, statusBaru: nextStatus },
        env
      );
      const res = await httpClient.post(url, payload, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        timeout: 5000,
      });
      results.push({ to, ok: true, status: res.status, data: res.data });
    } catch (err) {
      results.push({ to, ok: false, error: err.message });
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
  buildTemplatePayload,
  notifyStockTransition,
};
