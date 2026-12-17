# Notifikasi Telegram Stok Menipis & Habis (Internal UMKM)

## Alasan Migrasi
- WhatsApp Cloud API terhambat persyaratan verifikasi bisnis Meta untuk penggunaan nomor uji.
- Telegram Bot API dipilih untuk **pengembangan, pengujian, dan demonstrasi Capstone**, dengan satu akun (`TELEGRAM_CHAT_ID`) sebagai simulasi penerima **Owner dan Manager**.
- Pemisahan penerima Owner dan Manager dapat diaktifkan kembali melalui WhatsApp Cloud API pada tahap *production* apabila aplikasi digunakan oleh UMKM.

## Konfigurasi Environment Variables (`backend/.env`)
- `TELEGRAM_ENABLED`: `true` / `false` (default `false`)
- `TELEGRAM_BOT_TOKEN`: Token bot dari `@BotFather` (jangan di-commit)
- `TELEGRAM_CHAT_ID`: Satu Chat ID tujuan untuk simulasi Owner & Manager
- `TELEGRAM_DRY_RUN`: `true` / `false` (default `true`, simulasi tanpa mengirim pesan nyata)

## Alur Notifikasi & Keamanan
1. Setiap transaksi stok (`transactionController.js`) atau pembaruan stok manual (`stockController.js`) mengevaluasi status sebelum dan sesudah dari PostgreSQL (`stok <= 0` → `HABIS`, `0 < stok <= batas_minimum` → `MENIPIS`, `stok > batas_minimum` → `AMAN`).
2. Notifikasi hanya dikirim pada transisi `AMAN → MENIPIS`, `AMAN → HABIS`, dan `MENIPIS → HABIS` (mencegah notifikasi berulang).
3. Kegagalan/timeout Telegram API tidak pernah membatalkan transaksi database, dan token bot disensor (`[REDACTED]`) dari pesan error.

## Pengujian
- Unit test: `node --test backend/tests/telegramAlertService.test.js`
- Uji integrasi langsung: set `TELEGRAM_ENABLED=true`, `TELEGRAM_DRY_RUN=false`, isi `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID` di `backend/.env`, lalu lakukan transaksi keluar hingga stok menyentuh batas minimum atau 0.


## Hasil Pengujian Aktual
- **Automated Testing (`node --test backend/tests/telegramAlertService.test.js backend/tests/whatsappAlertService.test.js`):** **11 passed, 0 failed, 0 skipped**.
- **Manual Telegram API Testing:** **6/6 berhasil** (`HTTP 200`, timeout `15000 ms`).
- **End-to-End Testing (Frontend React + Backend Express + PostgreSQL + Telegram, menggunakan stok utama Roti Hijau Pandan):**
  - Stok `60 → 20 pcs`: notifikasi `MENIPIS` diterima.
  - Stok `20 → 10 pcs`: tidak ada notifikasi duplikat.
  - Stok `10 → 0 pcs`: notifikasi `HABIS` diterima.
  *(Catatan: Pengujian E2E dilakukan pada stok utama Roti Hijau Pandan; kategori topping dan bahan baku lain belum diuji E2E).*
