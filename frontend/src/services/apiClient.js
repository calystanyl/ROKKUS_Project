import axios from 'axios';

const normalizeApiBaseUrl = (rawUrl) => {
  const base = String(rawUrl || 'http://localhost:5000/api/v1')
    .trim()
    .replace(/\/+$/, '');
  return /\/api$/i.test(base) ? `${base}/v1` : base;
};

const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false';

const axiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

axiosInstance.interceptors.request.use((config) => {
  const token = localStorage.getItem('rokkus_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function shouldSimulateLoadFail() {
  if (typeof window !== 'undefined') {
    return (
      new URLSearchParams(window.location.search).get('simulateLoadFail') === '1'
    );
  }
  return false;
}

export function shouldSimulateSaveFail() {
  if (typeof window !== 'undefined') {
    return (
      new URLSearchParams(window.location.search).get('simulateSaveFail') === '1'
    );
  }
  return false;
}

export function shouldSimulateAiFail() {
  if (typeof window !== 'undefined') {
    return (
      new URLSearchParams(window.location.search).get('simulateAiFail') === '1'
    );
  }
  return false;
}

export async function apiRequest(endpoint, options = {}) {
  const method = (options.method || 'GET').toUpperCase();

  if (shouldSimulateLoadFail() && method === 'GET') {
    throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
  }

  if (
    shouldSimulateSaveFail() &&
    (method === 'POST' || method === 'PUT' || method === 'PATCH')
  ) {
    throw new Error('Transaksi gagal disimpan. Silakan coba lagi.');
  }

  try {
    const response = await axiosInstance({
      url: endpoint,
      method,
      headers: options.headers,
      data: options.body,
    });

    return response.data;
  } catch (err) {
    const errorData = err.response?.data || {};
    const error = new Error(
      errorData.message || 'Terjadi kesalahan pada server'
    );
    error.status = err.response?.status;
    error.data = errorData;
    throw error;
  }
}