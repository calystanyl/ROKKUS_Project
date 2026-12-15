# Notifikasi WhatsApp Stok Menipis & Habis (Internal UMKM)

## Konfigurasi Environment Variables (`backend/.env`)
- `WHATSAPP_ALERT_ENABLED`: `true` / `false` (default `false`)
- `WHATSAPP_DRY_RUN`: `true` / `false` (default `true`, simulasi tanpa mengirim pesan nyata)
- `WHATSAPP_ACCESS_TOKEN`: Token WhatsApp Cloud API Meta
- `WHATSAPP_PHONE_NUMBER_ID`: Phone Number ID dari Meta Developer Console
- `WHATSAPP_MANAGER_PHONES`: Daftar nomor Manajer dipisahkan koma (mis. `62812xxx,62813xxx`)
- `WHATSAPP_OWNER_PHONES`: Daftar nomor Pemilik dipisahkan koma
- `WHATSAPP_ALERT_TEMPLATE_NAME`: Nama template pesan disetujui Meta (default `rokkus_stock_alert`)
- `WHATSAPP_ALERT_TEMPLATE_LANG`: Kode bahasa template (default `id`)

## Alur Kerja
1. Setiap transaksi stok (`transactionController.js`) atau pembaruan stok manual (`stockController.js`) mengevaluasi status sebelum & sesudah berdasarkan data PostgreSQL (`stok === 0` → `HABIS`, `0 < stok <= batas_minimum` → `MENIPIS`, `stok > batas_minimum` → `AMAN`).
2. Notifikasi hanya dikirim pada transisi `AMAN → MENIPIS`, `AMAN → HABIS`, dan `MENIPIS → HABIS` (mencegah spam berulang pada kondisi yang sama).
3. `MENIPIS` dikirim ke Manajer; `HABIS` dikirim ke Manajer dan Pemilik.
4. Kegagalan WhatsApp API tidak pernah membatalkan penyimpanan transaksi stok.

## Cara Pengujian
```bash
node --test backend/tests/whatsappAlertService.test.js
```
