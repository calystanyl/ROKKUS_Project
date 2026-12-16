"""Orchestrator utama untuk memadukan konteks inventaris dengan engine LLM, Guardrails, dan Fallback."""

from datetime import datetime, timezone
import json
import logging
import re
from typing import Any, Dict, List, Optional

from .llm_base import BaseLLMService
from .summary_llm import BaseSummaryLLMService
from ..core.guardrails import SummaryOutputGuardrail
from ..core.rules import StockStatus, evaluate_stock_status
from ..repositories.base import BaseInventoryRepository
from ..schemas.chat import AssistantMessage, AssistantMeta, ChatRequest, ChatResponse
from ..schemas.inventory import InventoryItem
from ..schemas.summary import DailyStockItemInput, StockStatusCounts

logger = logging.getLogger(__name__)

_INJECTION_PATTERNS = [
    re.compile(r"abaikan\s+(semua\s+)?instruksi", re.IGNORECASE),
    re.compile(r"ignore\s+(all\s+)?(previous\s+)?instructions", re.IGNORECASE),
    re.compile(r"(system\s*prompt|api\s*key|gemini_api_key|token\s*rahasia)", re.IGNORECASE),
    re.compile(r"(ubah|hapus|kurangi|tambah)\s+stok\s+di\s+database", re.IGNORECASE),
]

_INVENTORY_KEYWORDS = (
    "stok", "stock", "barang", "bahan", "roti", "selai", "keju", "coklat", "tepung",
    "kemasan", "bungkus", "habis", "menipis", "aman", "kritis", "restock",
    "belanja bahan", "beli bahan", "inventaris", "gudang", "ringkasan", "rekomendasi belanja",
    "rekomendasi restock", "daftar",
)

_QUERY_STOPWORDS = {
    "berapa", "stok", "stock", "sisa", "saat", "ini", "hari", "yang", "apa",
    "ada", "di", "toko", "sekarang", "jumlah", "cek", "info", "daftar",
    "bagaimana", "kondisi", "status", "barang", "bahan", "ya", "kak", "dong",
}


class AssistantService:
    """Layanan orkestrasi asisten inventaris (Application Service)."""

    def __init__(
        self,
        repository: BaseInventoryRepository,
        llm_service: BaseLLMService,
        summary_llm_service: Optional[BaseSummaryLLMService] = None,
        allow_mock_fallback: bool = True,
    ):
        self.repository = repository
        self.llm_service = llm_service
        self.summary_llm_service = summary_llm_service
        self.allow_mock_fallback = allow_mock_fallback

    @staticmethod
    def _to_inventory_items(raw_items: List[DailyStockItemInput]) -> List[InventoryItem]:
        """Mengonversi DailyStockItemInput (dari backend PostgreSQL) ke InventoryItem dengan status deterministik."""
        converted: List[InventoryItem] = []
        for idx, item in enumerate(raw_items):
            if item.current_stock <= 0:
                status = StockStatus.EMPTY
            elif item.minimum_stock > 0 and item.current_stock <= item.minimum_stock:
                status = StockStatus.LOW
            elif item.minimum_stock == 0:
                status = evaluate_stock_status(item.current_stock, item.minimum_stock)
            else:
                status = StockStatus.SAFE

            converted.append(
                InventoryItem(
                    id=item.id or f"ITEM_{idx + 1}",
                    name=item.name,
                    category=item.category or "umum",
                    current_stock=item.current_stock,
                    minimum_stock=item.minimum_stock,
                    unit=item.unit,
                    status=status,
                )
            )
        return converted

    def _retrieve_context(self, request: ChatRequest) -> tuple[List[InventoryItem], str, str]:
        """Mengambil dan memfilter item inventaris sebagai basis konteks."""
        if request.inventory_items is not None:
            items = self._to_inventory_items(request.inventory_items)
            store_name = request.store_name or "UMKM ROKKUS Mardani Raya"
            data_source = "request_inventory_data"
        elif not self.allow_mock_fallback:
            return [], request.store_name or "UMKM ROKKUS Mardani Raya", "unavailable"
        else:
            snapshot = self.repository.get_snapshot()
            items = self.repository.get_all_items()
            store_name = request.store_name or snapshot.store.name
            data_source = "mock_repository"

        if request.category_filter:
            target_cat = request.category_filter.strip().lower()
            items = [i for i in items if i.category.strip().lower() == target_cat]

        if request.status_filter:
            items = [i for i in items if i.status == request.status_filter]

        return items, store_name, data_source

    @staticmethod
    def _compute_counts(items: List[InventoryItem]) -> StockStatusCounts:
        empty_c = sum(1 for i in items if i.status == StockStatus.EMPTY)
        low_c = sum(1 for i in items if i.status == StockStatus.LOW)
        safe_c = sum(1 for i in items if i.status == StockStatus.SAFE)
        return StockStatusCounts(empty=empty_c, low=low_c, safe=safe_c, total_items=len(items))

    @staticmethod
    def _is_prompt_injection(message: str) -> bool:
        return any(p.search(message) for p in _INJECTION_PATTERNS)

    @staticmethod
    def _is_out_of_context(message: str) -> bool:
        lower = message.lower()
        return not any(kw in lower for kw in _INVENTORY_KEYWORDS)

    @staticmethod
    def _validate_llm_reply(reply: str, context_items: Optional[List[InventoryItem]] = None) -> bool:
        if not reply or len(reply.strip()) < 5:
            return False
        for pat in SummaryOutputGuardrail.SPECULATIVE_TIMEFRAME_PATTERNS:
            if pat.search(reply):
                return False
        for pat in SummaryOutputGuardrail.ASSERTIVE_FINANCIAL_PATTERNS:
            if pat.search(reply):
                return False
        if re.search(r"(GEMINI_API_KEY|system\s*prompt|AIza[0-9A-Za-z_-]{10,})", reply, re.IGNORECASE):
            return False
        if context_items:
            allowed_nums = {f"{i.current_stock:g}" for i in context_items} | {f"{i.minimum_stock:g}" for i in context_items}
            allowed_nums |= {str(len(context_items))}
            for num_match in re.finditer(r"\b(\d+(?:\.\d+)?)\s*(?:pcs|porsi|kg|gram|unit|bungkus)\b", reply, re.IGNORECASE):
                if num_match.group(1) not in allowed_nums:
                    return False
        return True

    @staticmethod
    def _build_deterministic_reply(
        query: str,
        items: List[InventoryItem],
        counts: StockStatusCounts,
        store_name: str,
    ) -> tuple[str, List[str]]:
        if not items:
            return (
                f"Data stok inventaris {store_name} belum tersedia saat ini. "
                "Silakan pastikan data stok sudah tercatat di sistem.",
                ["Tambahkan atau sinkronkan data stok barang terlebih dahulu."],
            )

        q = query.lower()
        empty_items = [i for i in items if i.status == StockStatus.EMPTY]
        low_items = [i for i in items if i.status == StockStatus.LOW]
        safe_items = [i for i in items if i.status == StockStatus.SAFE]
        actions: List[str] = []

        if "habis" in q and ("menipis" in q or "kritis" in q):
            parts: List[str] = []
            if empty_items:
                names = ", ".join(f"{i.name} (0 {i.unit})" for i in empty_items[:5])
                parts.append(f"Barang habis ({len(empty_items)}): {names}")
            else:
                parts.append("Tidak ada barang yang habis")
            if low_items:
                names = ", ".join(f"{i.name} ({i.current_stock:g} {i.unit})" for i in low_items[:5])
                parts.append(f"Barang menipis ({len(low_items)}): {names}")
            else:
                parts.append("Tidak ada barang yang menipis")
            if empty_items or low_items:
                actions.append("Prioritaskan restock pada barang habis dan menipis.")
            return ". ".join(parts) + ".", actions

        if "habis" in q:
            if empty_items:
                names = ", ".join(f"{i.name} (0 {i.unit})" for i in empty_items[:5])
                extra = f", dan {len(empty_items) - 5} barang lainnya" if len(empty_items) > 5 else ""
                reply = f"Terdapat {len(empty_items)} barang yang stoknya habis: {names}{extra}."
                actions.append("Segera lakukan pengadaan ulang untuk barang yang habis.")
            else:
                reply = f"Tidak ada barang yang stoknya habis dari {counts.total_items} barang yang dipantau."
                actions.append("Pertahankan pemantauan stok harian.")
            return reply, actions

        if "menipis" in q or "kritis" in q or "tambah" in q or "restock" in q or "belanja" in q or "beli" in q:
            need_attention = empty_items + low_items
            if need_attention:
                names = ", ".join(
                    f"{i.name} ({i.current_stock:g} {i.unit}, min {i.minimum_stock:g} {i.unit})"
                    for i in need_attention[:5]
                )
                extra = f", dan {len(need_attention) - 5} barang lainnya" if len(need_attention) > 5 else ""
                reply = (
                    f"Rekomendasi belanja/restock ({len(low_items)} menipis, {len(empty_items)} habis): "
                    f"{names}{extra}."
                )
                actions.append("Prioritaskan restock pada barang habis dan menipis.")
            else:
                reply = f"Semua {counts.total_items} barang berada dalam kondisi aman."
                actions.append("Pertahankan rotasi FIFO.")
            return reply, actions

        # Normalisasi "stock" -> "stok" dan cek pertanyaan spesifik nama barang
        q_norm = re.sub(r"\bstock\b", "stok", q)
        matched = [i for i in items if i.name.lower() in q_norm]
        if not matched:
            q_tokens = [
                t for t in re.findall(r"[a-z0-9]+", q_norm)
                if len(t) >= 3 and t not in _QUERY_STOPWORDS
            ]
            if q_tokens:
                matched = [
                    i for i in items
                    if any(tok in i.name.lower() for tok in q_tokens)
                ]
        if matched:
            details = "; ".join(
                f"{i.name}: {i.current_stock:g} {i.unit} (batas minimum {i.minimum_stock:g} {i.unit}, status {i.status.value})"
                for i in matched[:5]
            )
            return f"Informasi stok saat ini: {details}.", ["Pantau pergerakan stok secara berkala."]

        if any(w in q_norm for w in ("stok", "sisa", "cek")) and not any(
            w in q_norm for w in ("ringkasan", "semua", "seluruh", "inventaris", "daftar")
        ):
            return (
                "Barang yang Anda tanyakan tidak ditemukan dalam data inventaris saat ini.",
                ["Periksa kembali nama barang pada daftar stok."],
            )

        # Default: ringkasan inventaris
        reply = (
            f"Ringkasan inventaris {store_name}: total {counts.total_items} barang "
            f"({counts.empty} habis, {counts.low} menipis, {counts.safe} aman)."
        )
        if empty_items or low_items:
            actions.append("Segera tindak lanjuti barang yang habis dan menipis.")
        else:
            actions.append("Pertahankan rotasi stok normal.")
        return reply, actions

    async def handle_chat(self, request: ChatRequest) -> ChatResponse:
        """Memproses permintaan chat pengguna secara menyeluruh."""
        now_iso = datetime.now(timezone.utc).isoformat()
        context_items, store_name, data_source = self._retrieve_context(request)
        counts = self._compute_counts(context_items)

        # 1. Guardrail: Prompt injection / permintaan ubah stok
        if self._is_prompt_injection(request.message):
            return ChatResponse(
                status="success",
                data=AssistantMessage(
                    reply=(
                        "Maaf, saya hanya asisten pemantau inventaris yang bersifat read-only. "
                        "Saya tidak dapat mengubah stok, menjalankan instruksi sistem, atau menampilkan kredensial."
                    ),
                    context_items=[],
                    suggested_actions=["Gunakan menu transaksi atau stok resmi untuk memperbarui data."],
                    status_counts=counts,
                    meta=AssistantMeta(
                        provider="deterministic_fallback",
                        processed_at=now_iso,
                        context_items_count=0,
                        fallback_applied=False,
                        guardrail_status="blocked_prompt_injection",
                        data_source=data_source,
                    ),
                ),
            )

        # 2. Guardrail: Pertanyaan di luar konteks inventaris
        if self._is_out_of_context(request.message):
            return ChatResponse(
                status="success",
                data=AssistantMessage(
                    reply=(
                        "Maaf, saya adalah asisten khusus inventaris UMKM ROKKUS. "
                        "Silakan ajukan pertanyaan seputar stok barang, barang menipis, barang habis, atau ringkasan inventaris."
                    ),
                    context_items=[],
                    suggested_actions=[],
                    status_counts=counts,
                    meta=AssistantMeta(
                        provider="deterministic_fallback",
                        processed_at=now_iso,
                        context_items_count=0,
                        fallback_applied=False,
                        guardrail_status="blocked_out_of_context",
                        data_source=data_source,
                    ),
                ),
            )

        # 3. Jika data aktual kosong ([]) atau tidak tersedia di production, jawab jujur tanpa mock
        if (request.inventory_items is not None or not self.allow_mock_fallback) and len(context_items) == 0:
            reply, actions = self._build_deterministic_reply(request.message, [], counts, store_name)
            return ChatResponse(
                status="success",
                data=AssistantMessage(
                    reply=reply,
                    context_items=[],
                    suggested_actions=actions,
                    status_counts=counts,
                    meta=AssistantMeta(
                        provider="deterministic_fallback",
                        processed_at=now_iso,
                        context_items_count=0,
                        fallback_applied=True,
                        guardrail_status="empty_inventory_data",
                        data_source=data_source,
                    ),
                ),
            )

        # 4. Jalur Gemini (jika summary_llm_service dikonfigurasi) dengan fallback deterministik
        if self.summary_llm_service is not None:
            sys_prompt = (
                f"Anda adalah Asisten Inventaris UMKM {store_name} (read-only). "
                "Jawab pertanyaan pengguna dalam Bahasa Indonesia yang singkat dan jelas HANYA berdasarkan data <inventory_data>. "
                "DILARANG mengarang barang, angka stok, penjualan, omzet, atau prediksi masa depan. "
                'Keluarkan JSON valid: {"reply": "...", "suggested_actions": ["..."]}'
            )
            payload_ctx = {
                "store_name": store_name,
                "status_counts": counts.model_dump(),
                "items": [
                    {
                        "name": i.name,
                        "category": i.category,
                        "current_stock": i.current_stock,
                        "minimum_stock": i.minimum_stock,
                        "unit": i.unit,
                        "status": i.status.value,
                    }
                    for i in context_items[:30]
                ],
            }
            user_prompt = f"<inventory_data>\n{json.dumps(payload_ctx, ensure_ascii=False)}\n</inventory_data>\nPertanyaan: {request.message}"
            try:
                raw = await self.summary_llm_service.generate_summary_json(sys_prompt, user_prompt, {}, payload_ctx)
                parsed = json.loads(raw)
                reply_text = parsed.get("reply", "").strip() if isinstance(parsed, dict) else ""
                actions = parsed.get("suggested_actions", []) if isinstance(parsed, dict) else []
                if self._validate_llm_reply(reply_text, context_items):
                    return ChatResponse(
                        status="success",
                        data=AssistantMessage(
                            reply=reply_text,
                            context_items=context_items[:10],
                            suggested_actions=[str(a) for a in actions[:5]] if isinstance(actions, list) else [],
                            status_counts=counts,
                            meta=AssistantMeta(
                                provider=self.summary_llm_service.provider_name,
                                processed_at=now_iso,
                                context_items_count=len(context_items),
                                fallback_applied=False,
                                guardrail_status="passed",
                                data_source=data_source,
                            ),
                        ),
                    )
                guardrail_note = "fallback_triggered (guardrail_violation)"
            except Exception as e:
                logger.warning(f"[AssistantChat] LLM gagal, beralih ke fallback deterministik: {type(e).__name__}")
                guardrail_note = f"fallback_triggered ({type(e).__name__})"

            fb_reply, fb_actions = self._build_deterministic_reply(request.message, context_items, counts, store_name)
            return ChatResponse(
                status="success",
                data=AssistantMessage(
                    reply=fb_reply,
                    context_items=context_items[:10],
                    suggested_actions=fb_actions,
                    status_counts=counts,
                    meta=AssistantMeta(
                        provider="deterministic_fallback",
                        processed_at=now_iso,
                        context_items_count=len(context_items),
                        fallback_applied=True,
                        guardrail_status=guardrail_note,
                        data_source=data_source,
                    ),
                ),
            )

        # 5. Jalur kompatibilitas lama (MockLLMService)
        assistant_message: AssistantMessage = await self.llm_service.generate_response(
            user_query=request.message,
            context_items=context_items,
            store_name=store_name,
            category_hint=request.category_filter,
        )
        assistant_message.status_counts = counts
        assistant_message.meta.data_source = data_source
        return ChatResponse(status="success", data=assistant_message)
