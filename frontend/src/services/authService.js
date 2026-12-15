import { USE_MOCK, apiRequest } from './apiClient';
import { DEMO_ACCOUNTS } from '../config/constants';

const AUTH_STORAGE_KEY = 'rokkus_auth_user';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const normalizeUser = (rawUser, token) => {
  const rawRole = String(rawUser.role || '').trim().toLowerCase();
  const normalizedRole = rawRole === 'pengelola_stok' ? 'pemilik' : rawRole;

  return {
    id: rawUser.id,
    username: rawUser.username,
    email: rawUser.email || '',
    name: rawUser.nama || rawUser.name || rawUser.email || rawUser.username,
    role: normalizedRole,
    title:
      rawUser.title ||
      (normalizedRole === 'manajer' ? 'Manajer' : 'Pemilik'),
    token: token || rawUser.token || '',
  };
};

export const authService = {
  async login({ email, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) {
      throw new Error('Email wajib diisi');
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      throw new Error('Format email tidak valid (contoh: pemilik@gmail.com)');
    }
    if (!password || !password.trim()) {
      throw new Error('Password wajib diisi');
    }

    if (USE_MOCK) {
      await new Promise((resolve) => setTimeout(resolve, 500));

      const account = DEMO_ACCOUNTS.find(
        (acc) => acc.email.toLowerCase() === cleanEmail
      );

      if (!account || password.length < 4) {
        throw new Error('Email atau password salah. Silakan coba lagi.');
      }

      const userData = normalizeUser(account, `mock-token-${Date.now()}`);
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(userData));
      return userData;
    }

    // Real API mode: buka bungkusan response.data dari backend
    const response = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: cleanEmail, password }),
    });

    const payload = response?.data || response;
    const rawUser = payload?.user;
    const token = payload?.token;

    if (!rawUser || !rawUser.role) {
      throw new Error(
        response?.message || 'Format respons login dari server tidak valid'
      );
    }

    const userData = normalizeUser(rawUser, token);

    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(userData));
    if (token) {
      localStorage.setItem('rokkus_token', token);
    }
    return userData;
  },

  async logout() {
    if (USE_MOCK) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      localStorage.removeItem(AUTH_STORAGE_KEY);
      localStorage.removeItem('rokkus_token');
      return { success: true };
    }

    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Abaikan jika backend belum menyediakan endpoint /auth/logout (JWT stateless)
    } finally {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      localStorage.removeItem('rokkus_token');
    }
    return { success: true };
  },

  getCurrentUser() {
    try {
      const stored = localStorage.getItem(AUTH_STORAGE_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  },
};