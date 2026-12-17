import { USE_MOCK, apiRequest } from './apiClient';
import publicReferences from '../data/referensiProdukBahanBaku.json';

export const materialReferenceService = {
  async getReferences({ materialId = '', status = '', q = '' } = {}) {
    if (USE_MOCK) {
      const query = q.trim().toLowerCase();
      return publicReferences.filter((row) => {
        const matchesMaterial = !materialId || row.material_id === materialId;
        const matchesStatus = !status || row.decision_status === status;
        const haystack = [
          row.material_id, row.material_name, row.public_product_name,
          row.brand, row.barcode, row.keyword,
        ].join(' ').toLowerCase();
        return matchesMaterial && matchesStatus && (!query || haystack.includes(query));
      });
    }

    const params = new URLSearchParams();
    if (materialId) params.set('material_id', materialId);
    if (status) params.set('status', status);
    if (q) params.set('q', q);
    params.set('limit', '500');
    const response = await apiRequest(`/material-references?${params.toString()}`);
    return response.data || [];
  },
};
