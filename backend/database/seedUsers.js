const bcrypt = require('bcryptjs');
const pool = require('../src/config/db');

const seedUsers = async () => {
  try {
    const pemilikHash = await bcrypt.hash('pemilik123', 10);
    const manajerHash = await bcrypt.hash('manajer123', 10);

    // Pastikan kolom email tersedia secara idempoten sebelum upsert
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(100)');
    await pool.query(
      "UPDATE users SET email = LOWER(username) || '@gmail.com' WHERE email IS NULL OR TRIM(email) = ''"
    );
    await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_uq ON users (LOWER(email))');

    // Pastikan constraint role mendukung 'pemilik' dan 'manajer'
    await pool.query('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check');

    // Hapus akun lama 'pengelola' jika masih ada dari skema sebelumnya
    await pool.query("DELETE FROM users WHERE username = 'pengelola' OR role = 'pengelola_stok'");

    await pool.query(
      `INSERT INTO users (nama, username, email, password_hash, role)
       VALUES 
         ('Pemilik ROKKUS', 'pemilik', 'pemilik@gmail.com', $1, 'pemilik'),
         ('Manajer Outlet', 'manajer', 'manajer@gmail.com', $2, 'manajer')
       ON CONFLICT (username) DO UPDATE
       SET nama = EXCLUDED.nama,
           email = EXCLUDED.email,
           password_hash = EXCLUDED.password_hash,
           role = EXCLUDED.role`,
      [pemilikHash, manajerHash]
    );

    await pool.query('ALTER TABLE users ALTER COLUMN email SET NOT NULL');
    await pool.query(
      "ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('pemilik', 'manajer'))"
    );

    console.log('Akun demo berhasil dibuat/diperbarui:');
    console.log('- Pemilik (Akses Penuh) -> email: pemilik@gmail.com | password: pemilik123');
    console.log('- Manajer (Pantau)      -> email: manajer@gmail.com | password: manajer123');
  } catch (error) {
    console.error('Gagal seeding users:', error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
};

seedUsers();
