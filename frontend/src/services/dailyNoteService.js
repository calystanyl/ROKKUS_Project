import { USE_MOCK, apiRequest } from './apiClient';
import { mockStore } from './mockStore';

function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      qs.set(k, String(v));
    }
  });
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export const dailyNoteService = {
  async getDailyNotes({ from, to } = {}) {
    if (USE_MOCK) return mockStore.getDailyNotes({ from, to });

    const res = await apiRequest(`/daily-notes${buildQuery({ from, to })}`);
    return res?.data || res || [];
  },

  async getDailyNoteByDate(date) {
    if (USE_MOCK) return mockStore.getDailyNoteByDate(date);

    const res = await apiRequest(`/daily-notes/${encodeURIComponent(date)}`);
    return res?.data || res || null;
  },

  async createDailyNote(payload) {
    if (USE_MOCK) return mockStore.saveDailyNote(payload);

    const body = {
      ...payload,
      ...(payload.rotiTerjual !== undefined && payload.rotiTerjual !== null
        ? {
            rotiTerjual: Number(payload.rotiTerjual),
            roti_terjual: Number(payload.rotiTerjual),
          }
        : {}),
    };

    const res = await apiRequest('/daily-notes', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return res?.data || res;
  },

  async updateDailyNote(date, payload) {
    if (USE_MOCK) return mockStore.saveDailyNote({ ...payload, date });

    const body = {
      ...payload,
      ...(payload.rotiTerjual !== undefined && payload.rotiTerjual !== null
        ? {
            rotiTerjual: Number(payload.rotiTerjual),
            roti_terjual: Number(payload.rotiTerjual),
          }
        : {}),
    };

    const res = await apiRequest(`/daily-notes/${encodeURIComponent(date)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
    return res?.data || res;
  },

  async getStatus({ from, to } = {}) {
    if (USE_MOCK) return mockStore.getDailyNoteStatus({ from, to });

    const res = await apiRequest(`/daily-notes/status${buildQuery({ from, to })}`);
    return res?.data || res;
  },

  async getSuggestions() {
    if (USE_MOCK) return mockStore.getDailyNoteSuggestions();

    const res = await apiRequest('/daily-notes/suggestions');
    return res?.data || res;
  },
};
