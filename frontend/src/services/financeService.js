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

export const financeService = {
  async getMonthlyReport({ month } = {}) {
    if (USE_MOCK) return mockStore.getFinanceMonthlyReport({ month });

    const res = await apiRequest(`/finance/monthly-report${buildQuery({ month })}`);
    return res?.data || res;
  },

  async getDailySummaries({ from, to } = {}) {
    if (USE_MOCK) return [];

    const res = await apiRequest(`/finance/daily-summaries${buildQuery({ from, to })}`);
    return res?.data || [];
  },

  async getMonthlyStockRecaps({ month } = {}) {
    if (USE_MOCK) return [];

    const res = await apiRequest(`/finance/stock-recaps${buildQuery({ month })}`);
    return res?.data || [];
  },
};
