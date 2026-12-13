# Dokumentasi Integrasi Inventory Assistant Chatbot (`POST /api/v1/assistant/chat`)

## 1. Endpoint & Method
- **URL GenAI:** `POST /api/v1/assistant/chat`
- **Akses:** GenAI berjalan pada port `8002`. GenAI **tidak** mengakses PostgreSQL secara langsung; Backend Express wajib mengambil data stok dari PostgreSQL dan meneruskannya ke GenAI melalui proxy terproteksi JWT (mis. `POST /api/v1/assistant/chat` pada Backend).

## 2. Request Schema (`ChatRequest`)
| Field | Tipe | Wajib | Keterangan |
| :--- | :--- | :---: | :--- |
| `message` | `string` (2..500 char) | Ya | Pertanyaan pengguna seputar stok inventaris |
| `inventory_items` | `List[DailyStockItemInput]` | Opsional | Data stok aktual dari PostgreSQL (`name`, `current_stock`, `minimum_stock`, `unit`, `category`, `id`). Jika `[]`, GenAI menjawab bahwa data belum tersedia. |
| `store_name` | `string` | Opsional | Default `"UMKM ROKKUS Mardani Raya"` |
| `category_filter` | `string` | Opsional | Filter kategori |
| `status_filter` | `SAFE \| LOW \| EMPTY` | Opsional | Filter status |

### Contoh Request JSON
```json
{
  "message": "Barang apa saja yang stoknya menipis atau habis?",
  "store_name": "UMKM ROKKUS Mardani Raya",
  "inventory_items": [
    { "id": "1", "name": "Roti Kukus Coklat", "category": "produk_jadi", "current_stock": 25, "minimum_stock": 10, "unit": "pcs" },
    { "id": "2", "name": "Bungkus Roti", "category": "kemasan", "current_stock": 0, "minimum_stock": 10, "unit": "pcs" }
  ]
}
```

## 3. Response Schema (`ChatResponse`)
- **Normal:** `status: "success"`, `data.reply`, `data.suggested_actions`, `data.status_counts` (`empty`, `low`, `safe`, `total_items`), `data.meta` (`provider`, `fallback_applied`, `guardrail_status`, `data_source`: `"request_inventory_data"` / `"mock_repository"` / `"unavailable"`).
- **Fallback:** `data.meta.provider = "deterministic_fallback"`, `data.meta.fallback_applied = true` (aktif saat timeout, HTTP 429/503/504, atau pelanggaran guardrails).
- **Guardrail Blocked:** `data.meta.guardrail_status = "blocked_out_of_context"` atau `"blocked_prompt_injection"`.
- **Error:** `422` (input/stok tidak valid), `500` (pesan generik aman tanpa detail exception internal).

## 4. Environment Variables & Cara Menjalankan
- `LLM_PROVIDER=gemini` (atau `mock` untuk pengujian offline)
- `GEMINI_API_KEY=<api_key>`
- `GEMINI_MODEL_NAME=gemini-3.8-flash`
- `GEMINI_TIMEOUT_SECONDS=10.0`
- Jalankan dari `ai/genai/`: `uvicorn src.main:app --host 127.0.0.1 --port 8002`

## 5. Contoh Integrasi Backend Express (Proxy JWT)
```javascript
// Contoh pada backend (wajib diproteksi authenticateToken + authorizeRoles)
const { data } = await axios.post(`${process.env.GENAI_API_URL}/api/v1/assistant/chat`, {
  message: req.body.message,
  inventory_items: itemsFromPostgres,
}, { timeout: 15000 });
return res.status(200).json(data);
```
