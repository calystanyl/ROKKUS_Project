const pool = require('../config/db');

// GET /api/v1/material-references
// Read-only catalog: public product candidates mapped to ROKKUS raw-material IDs.
const getMaterialReferences = async (req, res) => {
  try {
    const { material_id, status, q } = req.query;
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10));
    const limit = Math.min(500, Math.max(1, Number.parseInt(req.query.limit || '100', 10)));
    const offset = (page - 1) * limit;
    const values = [];
    const clauses = [];

    if (material_id) {
      values.push(String(material_id).trim().toUpperCase());
      clauses.push(`material_id = $${values.length}`);
    }
    if (status) {
      values.push(String(status).trim());
      clauses.push(`decision_status = $${values.length}`);
    }
    if (q) {
      values.push(`%${String(q).trim()}%`);
      clauses.push(`(
        material_name ILIKE $${values.length}
        OR public_product_name ILIKE $${values.length}
        OR COALESCE(brand, '') ILIKE $${values.length}
        OR COALESCE(barcode, '') ILIKE $${values.length}
        OR material_id ILIKE $${values.length}
      )`);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total FROM material_product_references ${where}`,
      values
    );
    const dataResult = await pool.query(
      `SELECT reference_no, material_id, material_name, keyword,
              public_product_name, brand, barcode, product_category,
              listed_countries, source_dataset, product_url,
              decision_status, rokkus_usage_status
       FROM material_product_references
       ${where}
       ORDER BY material_id, reference_no
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    );

    return res.status(200).json({
      status: 'success',
      message: 'Referensi produk publik berhasil diambil',
      total: countResult.rows[0].total,
      page,
      limit,
      data: dataResult.rows,
      note: 'Data ini merupakan kandidat referensi publik, bukan bukti produk yang digunakan UMKM ROKKUS.',
    });
  } catch (error) {
    console.error('Error getMaterialReferences:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil referensi bahan baku',
    });
  }
};

module.exports = { getMaterialReferences };
