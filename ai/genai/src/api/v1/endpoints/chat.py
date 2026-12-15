"""Endpoint untuk interaksi AI Inventory Assistant."""

import logging
from fastapi import APIRouter, Depends, HTTPException, status

from ....core.config import settings
from ....core.security import verify_internal_api_key
from ....repositories.mock_inventory import MockInventoryRepository
from ....services.assistant_service import AssistantService
from ....services.gemini_summary_llm import GeminiSummaryLLMService
from ....services.mock_llm import MockLLMService
from ....schemas.chat import ChatRequest, ChatResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/assistant", tags=["Assistant"])


def get_assistant_service() -> AssistantService:
    """Dependency provider untuk AssistantService (Gemini jika dikonfigurasi, atau Mock)."""
    is_prod = str(settings.ENVIRONMENT).lower() == "production"
    repo = MockInventoryRepository()
    llm = MockLLMService()
    summary_llm = None
    if str(settings.LLM_PROVIDER).lower() == "gemini" and settings.GEMINI_API_KEY:
        try:
            chatbot_model_name = (
                getattr(settings, "GEMINI_CHATBOT_MODEL_NAME", None) or ""
            ).strip() or settings.GEMINI_MODEL_NAME
            summary_llm = GeminiSummaryLLMService(
                api_key=settings.GEMINI_API_KEY,
                model_name=chatbot_model_name,
                timeout_seconds=getattr(settings, "GEMINI_TIMEOUT_SECONDS", 10.0),
            )
        except Exception as e:
            logger.warning(f"Gagal menginisialisasi GeminiSummaryLLMService untuk chatbot: {type(e).__name__}")
    return AssistantService(
        repository=repo,
        llm_service=llm,
        summary_llm_service=summary_llm,
        allow_mock_fallback=not is_prod,
    )


@router.post(
    "/chat",
    response_model=ChatResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(verify_internal_api_key)],
    summary="Interaksi percakapan dengan AI Inventory Assistant",
    description=(
        "Menerima pertanyaan seputar stok operasional UMKM ROKKUS dan mengembalikan "
        "rekomendasi berbasis data inventaris. Pada tahap prototipe ini, respons "
        "dihasilkan oleh MockLLMService dengan provider bernilai 'mock'."
    ),
)
async def chat_with_assistant(
    request: ChatRequest,
    service: AssistantService = Depends(get_assistant_service),
) -> ChatResponse:
    """Memproses pesan pengguna dan menghasilkan rekomendasi stok."""
    try:
        return await service.handle_chat(request)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Validasi data gagal: {str(e)}",
        )
    except Exception:
        logger.exception("Terjadi kesalahan internal pada /assistant/chat")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Terjadi kesalahan internal saat memproses permintaan asisten.",
        )

