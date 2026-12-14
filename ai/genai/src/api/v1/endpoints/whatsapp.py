"""Endpoint integrasi WhatsApp Cloud API Webhook dan Chatbot ROKKUS.

Menyediakan:
1. GET /api/v1/whatsapp/webhook: Verifikasi handshake webhook Meta (hub.challenge, hub.verify_token).
2. POST /api/v1/whatsapp/webhook: Menerima notifikasi pesan masuk dari WhatsApp Cloud API dengan validasi HMAC SHA-256 (X-Hub-Signature-256).
3. POST /api/v1/whatsapp/simulate: Endpoint pengujian simulasi chat tanpa kredensial Meta live.
"""

import hmac
import hashlib
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status

from ....core.security import require_whatsapp_enabled
from typing import Optional, Dict, Any

from ....schemas.rag_whatsapp import (
    IntentType,
    WhatsAppIncomingMessage,
    WhatsAppResponseMessage
)
# Lazy import WhatsAppAssistantService di get_whatsapp_service() agar tidak memuat numpy/sklearn/chromadb saat startup production

router = APIRouter(
    prefix="/whatsapp",
    tags=["WhatsApp Assistant & Webhook"],
    dependencies=[Depends(require_whatsapp_enabled)],
)

# Lazy-initialized singleton service instance
_whatsapp_service = None


def get_whatsapp_service():
    """Mengembalikan singleton WhatsAppAssistantService secara lazy."""
    global _whatsapp_service
    if _whatsapp_service is None:
        from ....services.whatsapp_service import WhatsAppAssistantService
        _whatsapp_service = WhatsAppAssistantService()
    return _whatsapp_service
VERIFY_TOKEN_DEFAULT = "rokkus_webhook_verify_token_2026"
APP_SECRET_DEFAULT = "rokkus_meta_app_secret_test_key_2026"


def verify_meta_signature(payload: bytes, signature_header: Optional[str], secret: str = APP_SECRET_DEFAULT) -> bool:
    """Memvalidasi integritas pesan webhook menggunakan HMAC SHA-256 sesuai standar Meta."""
    if not signature_header:
        return False
    if not signature_header.startswith("sha256="):
        return False

    expected_hash = signature_header.split("sha256=")[1]
    mac = hmac.new(secret.encode("utf-8"), msg=payload, digestmod=hashlib.sha256)
    computed_hash = mac.hexdigest()

    return hmac.compare_digest(computed_hash, expected_hash)


@router.get(
    "/webhook",
    summary="Verifikasi Webhook WhatsApp Cloud API (Meta)",
    description="Endpoint verifikasi handshake dari server Meta menggunakan hub.mode, hub.verify_token, dan hub.challenge.",
)
async def verify_webhook(
    hub_mode: Optional[str] = Query(None, alias="hub.mode"),
    hub_challenge: Optional[str] = Query(None, alias="hub.challenge"),
    hub_verify_token: Optional[str] = Query(None, alias="hub.verify_token"),
):
    """Menangani permintaan GET verifikasi dari Meta Developer Dashboard."""
    if hub_mode == "subscribe" and hub_verify_token == VERIFY_TOKEN_DEFAULT:
        return Response(content=hub_challenge or "", media_type="text/plain")
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Verifikasi token webhook WhatsApp tidak valid.",
    )


@router.post(
    "/webhook",
    summary="Menerima pesan masuk dari WhatsApp Cloud API",
    description="Menerima payload JSON notifikasi pesan WhatsApp resmi dari Meta dengan validasi keamanan X-Hub-Signature-256.",
)
async def handle_whatsapp_webhook(
    request: Request,
    x_hub_signature_256: Optional[str] = Header(None, alias="X-Hub-Signature-256")
):
    """Memproses pesan masuk dari WhatsApp Cloud API secara aman."""
    raw_body = await request.body()

    # Validasi signature X-Hub-Signature-256
    if not verify_meta_signature(raw_body, x_hub_signature_256):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Hub-Signature-256 payload signature."
        )

    body = await request.json()

    # Ekstraksi pesan dari payload resmi Meta WhatsApp Cloud API
    try:
        entries = body.get("entry", [])
        if not entries:
            return {"status": "ignored", "reason": "no_entries"}

        changes = entries[0].get("changes", [])
        if not changes:
            return {"status": "ignored", "reason": "no_changes"}

        value = changes[0].get("value", {})
        messages = value.get("messages", [])
        contacts = value.get("contacts", [])

        if not messages:
            return {"status": "ignored", "reason": "no_messages"}

        msg_obj = messages[0]
        msg_id = msg_obj.get("id", "")
        sender_phone = msg_obj.get("from", "")
        msg_text = msg_obj.get("text", {}).get("body", "")
        sender_name = contacts[0].get("profile", {}).get("name", "Pelanggan") if contacts else "Pelanggan"

        # Cek deduplikasi pesan
        if get_whatsapp_service().is_message_duplicate(msg_id):
            return {"status": "duplicate_skipped", "message_id": msg_id}

        incoming = WhatsAppIncomingMessage(
            message_id=msg_id,
            from_number=sender_phone,
            sender_name=sender_name,
            text=msg_text
        )

        response = await get_whatsapp_service().process_incoming_message(incoming)
        return {
            "status": "success",
            "message_id": msg_id,
            "response": response.model_dump()
        }

    except Exception as e:
        return {"status": "error", "detail": str(e)}


@router.post(
    "/simulate",
    response_model=WhatsAppResponseMessage,
    summary="Simulasi Pesan WhatsApp ROKKUS (Offline / Zero-Cost Testing)",
    description="Endpoint simulasi interaksi percakapan WhatsApp untuk pengujian lokal tanpa membutuhkan token Meta live.",
)
async def simulate_whatsapp_chat(incoming: WhatsAppIncomingMessage) -> WhatsAppResponseMessage:
    """Mensimulasikan respons asisten terhadap pesan pelanggan."""
    if get_whatsapp_service().is_message_duplicate(incoming.message_id):
        return WhatsAppResponseMessage(
            reply_text="[Deduplikasi] Pesan ini sudah pernah diproses sebelumnya.",
            detected_intent=IntentType.OUT_OF_CONTEXT,
            confidence=1.0,
            action_taken="duplicate_skipped"
        )

    return await get_whatsapp_service().process_incoming_message(incoming)
