"""Skema data DTO untuk fitur Daily Stock Summary."""

from datetime import date as date_type, datetime, timezone
import math
from typing import Any, Dict, List, Optional, Literal
from pydantic import BaseModel, Field, field_validator

from ..core.rules import StockStatus, STOCK_STATUS_DESCRIPTIONS


class DailyStockItemInput(BaseModel):
    """Input data barang stok harian yang dikirim ke endpoint summary."""
    name: str = Field(..., description="Nama barang inventaris (tidak boleh kosong)")
    current_stock: float = Field(..., ge=0, allow_inf_nan=False, description="Jumlah stok saat ini (angka finite non-negatif)")
    minimum_stock: float = Field(..., ge=0, allow_inf_nan=False, description="Batas stok minimum (angka finite non-negatif)")
    unit: str = Field(..., description="Satuan unit barang, misal kg, porsi, pcs")
    category: Optional[str] = Field(default="umum", description="Kategori barang opsional")
    id: Optional[str] = Field(default=None, description="Kode unik item jika ada")
    total_masuk: Optional[float] = Field(default=None, ge=0, description="Total barang masuk (opsional untuk ML)")
    total_keluar: Optional[float] = Field(default=None, ge=0, description="Total barang keluar (opsional untuk ML)")
    avg_keluar_7h: Optional[float] = Field(default=None, ge=0, description="Rata-rata keluar 7 hari terakhir (opsional untuk ML)")
    total_masuk_7h: Optional[float] = Field(default=None, ge=0, description="Total masuk 7 hari terakhir (opsional untuk ML)")
    total_keluar_7h: Optional[float] = Field(default=None, ge=0, description="Total keluar 7 hari terakhir (opsional untuk ML)")

    @field_validator("name", "unit", mode="before")
    @classmethod
    def validate_non_empty_strings(cls, v: str, info) -> str:
        """Memastikan field teks wajib tidak kosong atau hanya terdiri dari spasi."""
        if not isinstance(v, str) or not v.strip():
            field_name = info.field_name
            raise ValueError(f"Field '{field_name}' wajib diisi dan tidak boleh hanya berisi spasi.")
        return v.strip()

    @field_validator("current_stock", "minimum_stock")
    @classmethod
    def validate_finite_numbers(cls, v: float, info) -> float:
        """Memastikan nilai stok merupakan angka berhingga (finite) dan bukan NaN / Infinity."""
        if math.isnan(v) or math.isinf(v):
            field_name = info.field_name
            raise ValueError(f"Nilai '{field_name}' harus berupa angka berhingga (finite), tidak boleh NaN atau Infinity.")
        if v < 0:
            field_name = info.field_name
            raise ValueError(f"Nilai '{field_name}' tidak boleh bernilai negatif.")
        return float(v)


class DailyStockSummaryRequest(BaseModel):
    """Payload permintaan pembuatan ringkasan stok harian."""
    date: date_type = Field(..., description="Tanggal data stok kalender valid (format YYYY-MM-DD)")
    store_name: Optional[str] = Field(default="UMKM ROKKUS Mardani Raya", description="Nama gerai/unit usaha ROKKUS")
    items: List[DailyStockItemInput] = Field(..., min_length=1, description="Daftar item stok harian (minimal 1 barang)")

    @field_validator("store_name", mode="before")
    @classmethod
    def validate_store_name(cls, v: Optional[str]) -> str:
        if v is not None and isinstance(v, str):
            stripped = v.strip()
            if not stripped:
                return "UMKM ROKKUS Mardani Raya"
            return stripped
        return "UMKM ROKKUS Mardani Raya"


class ProcessedStockItem(BaseModel):
    """Item barang yang telah dievaluasi status ketersediaannya."""
    id: Optional[str] = None
    item_ref: Optional[str] = Field(default=None, description="Identifier unik per-request (misal 'BB-001' atau 'ITEM_1')")
    name: str
    category: Optional[str] = None
    current_stock: float
    minimum_stock: float
    unit: str
    status: StockStatus
    status_description: str


class StockStatusCounts(BaseModel):
    """Agregasi kuantitas barang berdasarkan status stok.

    Label diselaraskan dengan dataset Data Science ROKKUS (origin/main):
    - empty: stok habis (current_stock == 0)
    - low:   stok menipis (0 < current_stock <= 5)
    - safe:  stok aman (current_stock > 5)
    """
    empty: int = Field(default=0, ge=0, description="Jumlah item stok habis (current_stock == 0)")
    low: int = Field(default=0, ge=0, description="Jumlah item stok menipis (0 < current_stock <= 5)")
    safe: int = Field(default=0, ge=0, description="Jumlah item stok aman (current_stock > 5)")
    total_items: int = Field(default=0, ge=0, description="Total keseluruhan barang yang diproses")


class DailySummaryMeta(BaseModel):
    """Metadata eksekusi dan penanda sumber data ringkasan."""
    provider: str = Field(
        default="mock",
        description="Identitas penyedia aktif yang menghasilkan ringkasan ('mock', 'gemini-2.5-flash', atau 'deterministic_fallback')"
    )
    requested_provider: Optional[str] = Field(
        default=None,
        description="Identitas penyedia AI/LLM yang awalnya diminta (misal 'gemini-2.5-flash' atau 'mock')"
    )
    execution_provider: Optional[str] = Field(
        default=None,
        description="Penyedia yang secara nyata mengeksekusi dan menghasilkan teks ringkasan ('gemini-2.5-flash', 'mock', atau 'deterministic_fallback')"
    )
    is_synthetic: bool = Field(default=True, description="Penanda apakah data berasal dari sumber sintetis/ilustratif")
    source: str = Field(default="synthetic_input", description="Sumber masukan data (dapat disesuaikan pada integrasi database)")
    disclaimer: str = Field(
        default="PERINGATAN: Ringkasan ini dihasilkan menggunakan data sintetis/ilustratif untuk prototipe ROKKUS, bukan data operasional nyata UMKM.",
        description="Pernyataan resmi sifat data ilustratif"
    )
    generated_at: str = Field(..., description="Timestamp ISO-8601 pembuatan ringkasan")
    fallback_applied: bool = Field(default=False, description="Penanda apakah ringkasan beralih ke fallback deterministik")
    guardrail_status: str = Field(default="passed", description="Status verifikasi guardrail ('passed', 'fallback_triggered', dll.)")


class DailySummaryData(BaseModel):
    """Data hasil olahan ringkasan stok harian."""
    date: str = Field(..., description="Tanggal ringkasan stok dalam format ISO (YYYY-MM-DD)")
    store_name: str
    summary: str = Field(..., description="Narasi ringkasan stok harian dalam bahasa Indonesia")
    status_counts: StockStatusCounts
    items: List[ProcessedStockItem]
    suggested_actions: List[str]
    meta: DailySummaryMeta


class DailyStockSummaryResponse(BaseModel):
    """Kontrak respons standar API untuk Daily Stock Summary."""
    status: Literal["success", "error"] = "success"
    data: DailySummaryData
    ml_predictions: Optional[List[Dict[str, Any]]] = Field(
        default=None,
        description="Hasil prediksi status stok dari model ML terlatih (opsional)",
    )
    ml_forecasts: Optional[List[Dict[str, Any]]] = Field(
        default=None,
        description="Hasil forecasting stok 7 hari dari model ML terlatih (opsional)",
    )


class ActualMaterialItem(BaseModel):
    """Schema item bahan baku aktual dari data/final/hasil_analisis_stok.json (nilai null dipertahankan)."""
    id_bahan_baku: str = Field(..., description="Kode unik bahan baku (mis. RM001)")
    nama_bahan_baku: str = Field(..., description="Nama bahan baku")
    satuan: str = Field(default="pcs", description="Satuan pencatatan")
    stok_minimum_pcs: Optional[float] = Field(default=None, description="Stok minimum (null jika belum tersedia)")
    stok_awal_pcs: Optional[float] = Field(default=None, description="Stok awal (null jika belum tersedia)")
    total_masuk_pcs: Optional[float] = Field(default=None, description="Total masuk (null jika belum tersedia)")
    total_keluar_pcs: Optional[float] = Field(default=None, description="Total keluar (null jika belum tersedia)")
    stok_akhir_pcs: Optional[float] = Field(default=None, description="Stok akhir (null jika belum tersedia)")
    cadangan_pcs: Optional[float] = Field(default=None, description="Cadangan buffer perencanaan")
    barang_keluar_tercatat_pcs: Optional[float] = Field(default=None, description="Barang keluar tercatat")
    barang_masuk_tercatat_pcs: Optional[float] = Field(default=None, description="Barang masuk tercatat")
    status_analisis: str = Field(..., description="Status analisis faktual dari DS")


class ActualStockAnalysisRequest(BaseModel):
    """Request analisis stok bahan baku aktual (snapshot DS atau payload terstruktur)."""
    periode_analisis: str = Field(..., description="Periode analisis (mis. 2026-12)")
    tanggal_catatan_aktual: Optional[str] = Field(default=None, description="Tanggal catatan aktual")
    basis_data: str = Field(default="aktual", description="Penanda basis data aktual")
    status_prediksi: str = Field(
        default="TIDAK_DILAKUKAN_DATA_HISTORIS_TIDAK_CUKUP",
        description="Status kelayakan prediksi ML",
    )
    items: List[ActualMaterialItem] = Field(..., min_length=1, description="Daftar item bahan baku aktual")


class ActualStockAnalysisResponse(BaseModel):
    """Response ringkasan analisis stok bahan baku aktual tanpa klasifikasi/prediksi palsu."""
    status: Literal["success", "error"] = "success"
    summary: str = Field(..., description="Ringkasan faktual kondisi data aktual dan keterbatasannya")
    items: List[ActualMaterialItem] = Field(..., description="Daftar item bahan baku aktual")
    ml_skipped_reason: Optional[str] = Field(
        default=None,
        description="Alasan eksplisit jika prediksi ML dilewati",
    )
    is_synthetic: bool = Field(default=False, description="False untuk data aktual UMKM")
    source: str = Field(default="ds_final_actual_dec2026", description="Sumber data aktual")
    provider: str = Field(default="deterministic_fallback", description="Provider yang menghasilkan ringkasan")
