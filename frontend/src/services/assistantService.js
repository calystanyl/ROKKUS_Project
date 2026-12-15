import { USE_MOCK, apiRequest } from './apiClient';

const cleanAssistantText = (rawText) => {
  if (!rawText || typeof rawText !== 'string') return '';
  return rawText
    .replace(/\[NO_ACTION\]/gi, '')
    .replace(/\bModel\s*:\s*[\d.a-zA-Z_-]+/gi, '')
    .replace(/\bHorizon\s+H\+\d+\b/gi, '')
    .replace(/\s*\((?:==|<=|>=|<|>|=)\s*[^)]+\)/g, '')
    .replace(/\bEMPTY\s*\(habis\)/gi, 'habis')
    .replace(/\bLOW\s*\(menipis\)/gi, 'menipis')
    .replace(/\bSAFE\s*\(aman\)/gi, 'aman')
    .replace(/\bEMPTY\b/g, 'habis')
    .replace(/\bLOW\b/g, 'menipis')
    .replace(/\bSAFE\b/g, 'aman')
    .replace(/\b(\d+)\.0(\s+[a-zA-Z]+)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
};

export const assistantService = {
  async sendMessage(message, options = {}) {
    const cleanMsg = String(message || '').trim();
    if (cleanMsg.length < 2) {
      throw new Error('Pertanyaan minimal 2 karakter.');
    }

    if (USE_MOCK) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      return {
        reply:
          'Berdasarkan pantauan stok gerai ROKKUS saat ini, stok utama roti hijau pandan berada di angka 45 pcs (menipis), sedangkan topping Nutella habis dan Keju Parut hampir habis.',
        suggestedActions: [
          'Siapkan pasokan roti sesi sore minimal 40 pcs.',
          'Jadwalkan pembelian ulang Nutella dan Keju Parut.',
        ],
        statusCounts: { empty: 1, low: 2, safe: 15, total_items: 18 },
        meta: {
          provider: 'mock',
          fallback_applied: false,
          guardrail_status: 'passed',
          data_source: 'mock_repository',
        },
      };
    }

    const body = { message: cleanMsg };
    if (options.categoryFilter) body.category_filter = options.categoryFilter;
    if (options.statusFilter) body.status_filter = options.statusFilter;
    if (options.sessionId) body.session_id = options.sessionId;

    const res = await apiRequest('/assistant/chat', {
      method: 'POST',
      body: JSON.stringify(body),
    });

    const data = res?.data || {};
    return {
      reply:
        cleanAssistantText(data.reply) ||
        'Asisten inventaris belum memiliki jawaban untuk pertanyaan tersebut.',
      suggestedActions: Array.isArray(data.suggested_actions)
        ? data.suggested_actions.map(cleanAssistantText).filter(Boolean)
        : [],
      statusCounts: data.status_counts || null,
      meta: data.meta || null,
    };
  },
};
