const Joi = require('joi');

const loginSchema = Joi.object({
  email: Joi.string()
    .trim()
    .email({ tlds: { allow: false } })
    .required()
    .messages({
      'string.empty': 'Email wajib diisi',
      'string.email': 'Format email tidak valid',
      'any.required': 'Email wajib diisi',
    }),
  password: Joi.string().required().messages({
    'string.empty': 'Password wajib diisi',
    'any.required': 'Password wajib diisi',
  }),
});

const createStockSchema = Joi.object({
  kode_barang: Joi.string().trim().max(50).allow('', null).optional(),
  nama_barang: Joi.string().trim().min(2).max(100).required().messages({
    'string.empty': 'Nama barang wajib diisi',
    'any.required': 'Nama barang wajib diisi',
  }),
  kategori: Joi.string().trim().min(2).max(50).required().messages({
    'string.empty': 'Kategori wajib diisi',
    'any.required': 'Kategori wajib diisi',
  }),
  satuan: Joi.string().trim().min(1).max(20).required().messages({
    'string.empty': 'Satuan wajib diisi',
    'any.required': 'Satuan wajib diisi',
  }),
  stok_awal: Joi.number().min(0).required().messages({
    'number.base': 'Stok awal harus berupa angka',
    'number.min': 'Stok awal tidak boleh negatif',
    'any.required': 'Stok awal wajib diisi',
  }),
  batas_minimum: Joi.number().min(0).default(10).messages({
    'number.min': 'Batas minimum tidak boleh negatif',
  }),
  penanda: Joi.string().trim().max(50).allow('', null).default(''),
  status_manual: Joi.string().valid('Aman', 'Hampir Habis', 'Habis').default('Aman'),
  harga: Joi.number().min(0).allow(null).optional(),
  harga_jual: Joi.number().min(0).allow(null).optional(),
  harga_beli: Joi.number().min(0).allow(null).optional(),
});

const updateStockSchema = Joi.object({
  kode_barang: Joi.string().trim().max(50).allow('', null),
  nama_barang: Joi.string().trim().min(2).max(100),
  kategori: Joi.string().trim().min(2).max(50),
  satuan: Joi.string().trim().min(1).max(20),
  stok_awal: Joi.number().min(0),
  stok_terkini: Joi.number().min(0),
  batas_minimum: Joi.number().min(0),
  penanda: Joi.string().trim().max(50).allow('', null),
  status_manual: Joi.string().valid('Aman', 'Hampir Habis', 'Habis').messages({
    'any.only': 'Status manual harus bernilai "Aman", "Hampir Habis", atau "Habis"',
  }),
  harga: Joi.number().min(0).allow(null),
  harga_jual: Joi.number().min(0).allow(null),
  harga_beli: Joi.number().min(0).allow(null),
}).min(1).messages({
  'object.min': 'Minimal satu field harus diisi untuk memperbarui data barang',
});

const createTransactionSchema = Joi.object({
  kode_transaksi: Joi.string().trim().max(50).allow('', null).optional(),
  item_id: Joi.number().integer().positive().required().messages({
    'number.base': 'ID barang harus berupa angka',
    'any.required': 'Barang wajib dipilih',
  }),
  tipe_transaksi: Joi.string().valid('masuk', 'keluar').required().messages({
    'any.only': 'Tipe transaksi harus bernilai "masuk" atau "keluar"',
    'any.required': 'Tipe transaksi wajib diisi',
  }),
  jumlah: Joi.number().positive().required().messages({
    'number.base': 'Jumlah harus berupa angka',
    'number.positive': 'Jumlah transaksi harus lebih dari 0',
    'any.required': 'Jumlah transaksi wajib diisi',
  }),
  harga_beli: Joi.number().min(0).allow(null).optional().messages({
    'number.base': 'Harga pembelian harus berupa angka',
    'number.min': 'Harga pembelian tidak boleh negatif',
  }),
  total_nominal: Joi.number().min(0).allow(null).optional(),
  satuan_beli: Joi.string()
    .trim()
    .lowercase()
    .valid('gram', 'kg', 'pack', 'toples')
    .allow('', null)
    .optional()
    .messages({
      'any.only': 'Satuan beli harus bernilai "gram", "kg", "pack", atau "toples"',
    }),
  tanggal: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .allow('', null)
    .optional()
    .messages({
      'string.pattern.base': 'Format tanggal transaksi harus YYYY-MM-DD',
    }),
  catatan: Joi.string().trim().max(255).allow('', null).default(''),
});

const dailyNoteSchema = Joi.object({
  date: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .messages({
      'string.pattern.base': 'Format tanggal harus YYYY-MM-DD',
    }),
  stokBahanTerhitung: Joi.array()
    .items(
      Joi.object({
        nama: Joi.string().trim().allow('').required(),
        sisa: Joi.number().min(0).default(0),
        dari: Joi.number().min(0).default(0),
      })
    )
    .default([]),
  barangKosong: Joi.array().items(Joi.string().trim().allow('')).default([]),
  pengeluaran: Joi.array()
    .items(
      Joi.object({
        keterangan: Joi.string().trim().allow('').required(),
        kategori: Joi.string().trim().default('Operasional'),
        nominal: Joi.number().min(0).default(0),
      })
    )
    .default([]),
  uangCash: Joi.number().min(0).default(0),
  modalKembalianAwal: Joi.number().min(0).default(0),
  transfer: Joi.number().min(0).default(0),
  rotiTerjual: Joi.number().min(0).allow(null).optional(),
  roti_terjual: Joi.number().min(0).allow(null).optional(),
  total_barang_keluar: Joi.number().min(0).allow(null).optional(),
  catatan: Joi.string().trim().max(1000).allow('', null).default(''),
  createdBy: Joi.string().trim().max(100).allow('', null).optional(),
});

const chatAssistantSchema = Joi.object({
  message: Joi.string().trim().min(2).max(500).required().messages({
    'string.empty': 'Pertanyaan tidak boleh kosong',
    'string.min': 'Pertanyaan minimal 2 karakter',
    'string.max': 'Pertanyaan maksimal 500 karakter',
    'any.required': 'Pertanyaan wajib diisi',
  }),
  category_filter: Joi.string().trim().max(50).allow('', null).optional(),
  status_filter: Joi.string()
    .trim()
    .uppercase()
    .valid('SAFE', 'LOW', 'EMPTY')
    .allow('', null)
    .optional(),
  session_id: Joi.string().trim().max(100).allow('', null).optional(),
  store_name: Joi.string().trim().max(100).allow('', null).optional(),
});

module.exports = {
  loginSchema,
  createStockSchema,
  updateStockSchema,
  createTransactionSchema,
  dailyNoteSchema,
  chatAssistantSchema,
};