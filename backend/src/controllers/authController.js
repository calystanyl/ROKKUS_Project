
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

const login = async (req, res) => {
  const { email, password } = req.body;

  try {
    const result = await pool.query(
      'SELECT id, nama, username, email, password_hash, role FROM users WHERE LOWER(email) = LOWER($1)',
      [String(email || '').trim()]
    );

    if (result.rowCount === 0) {
      return res.status(401).json({
        status: 'fail',
        message: 'Email atau password salah',
      });
    }

    const user = result.rows[0];
    const isPasswordValid = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!isPasswordValid) {
      return res.status(401).json({
        status: 'fail',
        message: 'Email atau password salah',
      });
    }

    // Penyesuaian role database dengan role aplikasi
    const rawRole = String(user.role || '').trim().toLowerCase();

    const normalizedRole =
      rawRole === 'pengelola_stok'
        ? 'pemilik'
        : rawRole === 'pengelola'
          ? 'manajer'
          : rawRole;

    // Membuat JWT token
    const token = jwt.sign(
      {
        id: user.id,
        username: user.username,
        email: user.email,
        role: normalizedRole,
        nama: user.nama,
      },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    return res.status(200).json({
      status: 'success',
      message: 'Login berhasil',
      data: {
        token,
        user: {
          id: user.id,
          nama: user.nama,
          username: user.username,
          email: user.email,
          role: normalizedRole,
        },
      },
    });
  } catch (error) {
    console.error('Error login:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat proses login',
    });
  }
};

const logout = (req, res) => {
  return res.status(200).json({
    status: 'success',
    message: 'Logout berhasil',
  });
};

const getCurrentUser = (req, res) => {
  return res.status(200).json({
    status: 'success',
    data: req.user,
  });
};

module.exports = { login, getCurrentUser, logout };
