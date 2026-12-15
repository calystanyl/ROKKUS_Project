"""Unit tests untuk konfigurasi model independen Inventory Assistant Chatbot."""

from unittest.mock import MagicMock, patch
import pytest

from src.api.v1.endpoints.chat import get_assistant_service
from src.api.v1.endpoints.summary import get_summary_service
from src.schemas.chat import ChatRequest


class TestChatbotModelConfiguration:
    """Menguji konfigurasi GEMINI_CHATBOT_MODEL_NAME secara independen tanpa live API."""

    def test_chatbot_uses_dedicated_model_name(self, monkeypatch):
        """Inventory Assistant Chatbot menggunakan GEMINI_CHATBOT_MODEL_NAME jika diset."""
        from src.api.v1.endpoints import chat as chat_ep

        monkeypatch.setattr(chat_ep.settings, "LLM_PROVIDER", "gemini")
        monkeypatch.setattr(chat_ep.settings, "GEMINI_API_KEY", "dummy-key")
        monkeypatch.setattr(chat_ep.settings, "GEMINI_MODEL_NAME", "gemini-3.8-flash")
        monkeypatch.setattr(chat_ep.settings, "GEMINI_CHATBOT_MODEL_NAME", "gemini-3.5-flash-lite")

        with patch("src.api.v1.endpoints.chat.GeminiSummaryLLMService") as mock_gemini_cls:
            mock_instance = MagicMock()
            mock_gemini_cls.return_value = mock_instance
            service = get_assistant_service()

            mock_gemini_cls.assert_called_once()
            _, kwargs = mock_gemini_cls.call_args
            assert kwargs["model_name"] == "gemini-3.5-flash-lite"
            assert service.summary_llm_service is mock_instance

    @pytest.mark.parametrize("empty_val", [None, "", "   "])
    def test_chatbot_falls_back_to_gemini_model_name_when_empty(self, monkeypatch, empty_val):
        """Jika GEMINI_CHATBOT_MODEL_NAME kosong/None, fallback ke GEMINI_MODEL_NAME."""
        from src.api.v1.endpoints import chat as chat_ep

        monkeypatch.setattr(chat_ep.settings, "LLM_PROVIDER", "gemini")
        monkeypatch.setattr(chat_ep.settings, "GEMINI_API_KEY", "dummy-key")
        monkeypatch.setattr(chat_ep.settings, "GEMINI_MODEL_NAME", "gemini-3.8-flash")
        monkeypatch.setattr(chat_ep.settings, "GEMINI_CHATBOT_MODEL_NAME", empty_val)

        with patch("src.api.v1.endpoints.chat.GeminiSummaryLLMService") as mock_gemini_cls:
            get_assistant_service()
            mock_gemini_cls.assert_called_once()
            _, kwargs = mock_gemini_cls.call_args
            assert kwargs["model_name"] == "gemini-3.8-flash"

    def test_daily_summary_keeps_using_gemini_model_name(self, monkeypatch):
        """Daily Stock Summary tetap menggunakan GEMINI_MODEL_NAME meski chatbot pakai model lain."""
        from src.api.v1.endpoints import summary as summary_ep

        monkeypatch.setattr(summary_ep.settings, "LLM_PROVIDER", "gemini")
        monkeypatch.setattr(summary_ep.settings, "GEMINI_API_KEY", "dummy-key")
        monkeypatch.setattr(summary_ep.settings, "GEMINI_MODEL_NAME", "gemini-3.8-flash")
        monkeypatch.setattr(summary_ep.settings, "GEMINI_CHATBOT_MODEL_NAME", "gemini-3.5-flash-lite")

        with patch("src.api.v1.endpoints.summary.GeminiSummaryLLMService") as mock_gemini_cls:
            get_summary_service()
            mock_gemini_cls.assert_called_once()
            _, kwargs = mock_gemini_cls.call_args
            assert kwargs["model_name"] == "gemini-3.8-flash"

    @pytest.mark.asyncio
    async def test_provider_metadata_reflects_chatbot_model(self, monkeypatch):
        """Metadata provider pada ChatResponse mencerminkan model chatbot yang digunakan."""
        from src.api.v1.endpoints import chat as chat_ep

        monkeypatch.setattr(chat_ep.settings, "LLM_PROVIDER", "gemini")
        monkeypatch.setattr(chat_ep.settings, "GEMINI_API_KEY", "dummy-key")
        monkeypatch.setattr(chat_ep.settings, "GEMINI_MODEL_NAME", "gemini-3.8-flash")
        monkeypatch.setattr(chat_ep.settings, "GEMINI_CHATBOT_MODEL_NAME", "gemini-3.5-flash-lite")

        mock_summary_llm = MagicMock()
        mock_summary_llm.provider_name = "gemini-3.5-flash-lite"

        async def fake_generate(*args, **kwargs):
            return '{"reply": "Stok Roti Kukus Coklat saat ini 25 pcs.", "suggested_actions": []}'

        mock_summary_llm.generate_summary_json = fake_generate

        with patch("src.api.v1.endpoints.chat.GeminiSummaryLLMService", return_value=mock_summary_llm):
            service = get_assistant_service()
            req = ChatRequest(
                message="Berapa stok Roti Kukus Coklat?",
                inventory_items=[
                    {
                        "item_id": "1",
                        "name": "Roti Kukus Coklat",
                        "current_stock": 25,
                        "minimum_stock": 10,
                        "unit": "pcs",
                    }
                ],
            )
            resp = await service.handle_chat(req)
            assert resp.data.meta.provider == "gemini-3.5-flash-lite"
            assert resp.data.meta.fallback_applied is False

    @pytest.mark.asyncio
    async def test_deterministic_fallback_when_gemini_init_fails(self, monkeypatch):
        """Jika inisialisasi Gemini gagal, chatbot tetap berjalan dengan deterministic fallback."""
        from src.api.v1.endpoints import chat as chat_ep

        monkeypatch.setattr(chat_ep.settings, "LLM_PROVIDER", "gemini")
        monkeypatch.setattr(chat_ep.settings, "GEMINI_API_KEY", "dummy-key")
        monkeypatch.setattr(chat_ep.settings, "ENVIRONMENT", "production")
        monkeypatch.setattr(chat_ep.settings, "GEMINI_CHATBOT_MODEL_NAME", "gemini-3.5-flash-lite")

        mock_summary_llm = MagicMock()
        mock_summary_llm.provider_name = "gemini-3.5-flash-lite"

        async def fake_fail(*args, **kwargs):
            raise RuntimeError("API failed")

        mock_summary_llm.generate_summary_json = fake_fail

        with patch("src.api.v1.endpoints.chat.GeminiSummaryLLMService", return_value=mock_summary_llm):
            service = get_assistant_service()

            req = ChatRequest(
                message="Berapa stok Roti Kukus Coklat?",
                inventory_items=[
                    {
                        "item_id": "1",
                        "name": "Roti Kukus Coklat",
                        "current_stock": 25,
                        "minimum_stock": 10,
                        "unit": "pcs",
                    }
                ],
            )
            resp = await service.handle_chat(req)
            assert resp.data.meta.provider == "deterministic_fallback"
            assert resp.data.meta.fallback_applied is True
            assert "25 pcs" in resp.data.reply
