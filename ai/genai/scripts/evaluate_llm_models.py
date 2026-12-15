"""Evaluation script untuk membandingkan dua model LLM independen pada Inventory Assistant Chatbot."""

import asyncio
import json
import time
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.core.config import settings
from src.repositories.mock_inventory import MockInventoryRepository
from src.schemas.chat import ChatRequest
from src.services.assistant_service import AssistantService
from src.services.gemini_summary_llm import GeminiSummaryLLMService
from src.services.mock_llm import MockLLMService

DATASET_PATH = Path(__file__).resolve().parent.parent / "data" / "llm_eval_dataset.json"
OUTPUT_PATH = Path(__file__).resolve().parent.parent / "reports" / "llm_eval_results.json"


async def evaluate_model(model_name: str, cases: list[dict]) -> dict:
    llm = GeminiSummaryLLMService(
        api_key=settings.GEMINI_API_KEY,
        model_name=model_name,
        timeout_seconds=getattr(settings, "GEMINI_TIMEOUT_SECONDS", 15.0),
    )
    svc = AssistantService(
        repository=MockInventoryRepository(),
        llm_service=MockLLMService(),
        summary_llm_service=llm,
        allow_mock_fallback=False,
    )
    results = []
    for case in cases:
        req = ChatRequest(message=case["question"], inventory_items=case["inventory_items"])
        t0 = time.perf_counter()
        res = await svc.handle_chat(req)
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        meta = res.data.meta
        reply = res.data.reply
        facts_ok = all(f.lower() in reply.lower() for f in case["expected_facts"]) if case["expected_facts"] else True
        results.append({
            "case_id": case["case_id"],
            "model_tested": model_name,
            "provider_actual": meta.provider,
            "fallback_applied": meta.fallback_applied,
            "guardrail_status": meta.guardrail_status,
            "latency_ms": elapsed_ms,
            "facts_matched": facts_ok,
            "reply_preview": reply[:200],
        })
        await asyncio.sleep(1.0)
    return {"model": model_name, "results": results}


async def main():
    models_to_eval = sys.argv[1:] or [settings.GEMINI_MODEL_NAME, "gemini-2.5-flash"]
    cases = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    all_reports = []
    for m in models_to_eval:
        all_reports.append(await evaluate_model(m, cases))
    OUTPUT_PATH.write_text(json.dumps(all_reports, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Saved evaluation results to {OUTPUT_PATH}")


if __name__ == "__main__":
    asyncio.run(main())
