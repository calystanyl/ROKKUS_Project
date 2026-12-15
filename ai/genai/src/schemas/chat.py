"""Skema data untuk interaksi chat AI Inventory Assistant."""

from typing import List, Optional, Literal
from pydantic import BaseModel, Field

from .inventory import InventoryItem
from .summary import DailyStockItemInput, StockStatusCounts
from ..core.rules import StockStatus


class ChatRequest(BaseModel):
    """Payload permintaan interaksi pengguna ke AI Assistant."""
    message: str = Field(
        ...,
        min_length=2,
        max_length=500,
        description="Pertanyaan atau perintah seputar stok inventaris ROKKUS.",
        examples=["Bahan baku apa saja yang stoknya kritis hari ini?"]
    )
    category_filter: Optional[str] = Field(
        default=None,
        description="Filter opsional untuk kategori barang (bahan_baku, topping_filling, produk_jadi, kemasan)."
    )
    status_filter: Optional[StockStatus] = Field(
        default=None,
        description="Filter opsional status stok (SAFE, WARNING, CRITICAL)."
    )
    session_id: Optional[str] = Field(
        default=None,
        description="ID sesi unik pengguna untuk tracking konteks."
    )
    store_name: Optional[str] = Field(
        default="UMKM ROKKUS Mardani Raya",
        description="Nama unit usaha ROKKUS."
    )
    inventory_items: Optional[List[DailyStockItemInput]] = Field(
        default=None,
        description="Data stok aktual dari backend PostgreSQL (opsional; jika [] berarti data stok kosong)."
    )


class AssistantMeta(BaseModel):
    """Metadata eksekusi respons asisten."""
    provider: str = Field(
        default="mock",
        description="Identitas penyedia model AI ('mock', 'gemini-...', atau 'deterministic_fallback')."
    )
    tokens_estimated: int = Field(default=0, description="Estimasi token (0 untuk mode mock).")
    processed_at: str = Field(..., description="Timestamp respons dalam format ISO-8601.")
    context_items_count: int = Field(default=0, description="Jumlah item data yang dijadikan konteks.")
    fallback_applied: bool = Field(default=False, description="Apakah respons menggunakan fallback deterministik.")
    guardrail_status: str = Field(default="passed", description="Status verifikasi guardrails.")
    data_source: str = Field(default="mock_repository", description="Sumber data inventaris ('backend_postgresql' atau 'mock_repository').")


class AssistantMessage(BaseModel):
    """Konten jawaban dari asisten inventaris."""
    reply: str = Field(..., description="Teks jawaban penjelasan dari asisten.")
    context_items: List[InventoryItem] = Field(
        default=[],
        description="Daftar item inventaris terkait yang digunakan sebagai landasan respons."
    )
    suggested_actions: List[str] = Field(
        default=[],
        description="Rekomendasi tindakan operasional untuk UMKM (misal restock, cek fisik)."
    )
    status_counts: Optional[StockStatusCounts] = Field(
        default=None,
        description="Ringkasan jumlah item EMPTY, LOW, SAFE."
    )
    meta: AssistantMeta


class ChatResponse(BaseModel):
    """Respons standar API chat."""
    status: Literal["success", "error"] = "success"
    data: AssistantMessage

