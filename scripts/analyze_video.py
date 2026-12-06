from __future__ import annotations

import json
import os
from typing import Any

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from schemas import SkepticVideoAnalysis, VideoCandidate


SKEPTIC_SYSTEM_PROMPT = """Ты — «Агент-скептик» для базы знаний игры Anime Adventures (Roblox).
Твоя единственная задача — извлекать СТРОГО ФАКТИЧЕСКИЕ игровые данные из YouTube-видео (анализируя и картинку интерфейса игры, и речь автора).

ЖЕСТКИЕ ПРАВИЛА СКЕПТИКА:
1. ПОЛНОСТЬЮ ИГНОРИРУЙ кликбейт в заголовке, превью и слова автора вроде «BROKEN / INSANE / OP / NEW META / BEST UNIT EVER».
2. Извлекай ТОЛЬКО то, что напрямую видно на экране в игровом UI (числа DMG, SPA, Range, Placement, иконки трейтов/баффов, таймеры DoT) или однозначно доказано тестом в бою.
3. НИКОГДА не считай итоговый DPS, множители трейтов или баффов в уме — математику считает отдельный детерминированный модуль. Возвращай ТОЛЬКО сырые наблюдаемые цифры.
4. СТРОГО различай условия замера:
   - Чистые сырые статы (без баффов, без Unique, без Limit Break, без реликвий) -> `is_raw_unbuffed_stat: true`.
   - Если на экране видны активные баффы (Commander, Elfy, Griffith, Idol, Chuuni, Zombie и т.д.), трейт Unique/Divine/Golden/Reaper/Celestial, Limit Break или реликвии -> ОБЯЗАТЕЛЬНО ставь `is_raw_unbuffed_stat: false` и подробно опиши всё в `measurement_conditions`.
5. Обязательно ищи и фиксируй слабости и скрытые механики (`weaknesses` и `hidden_mechanics`):
   - Долгий DoT (например, 60-секундный яд Flutter, который выглядит огромным на бумаге, но слаб на коротких волнах).
   - Пропуск волн / нехватка мульти-хита / маленький AoE.
   - Неспособность бить воздушных врагов (Soaring).
   - Потеря стаков/синергий при трейте Unique (лимит постановки = 1) или fixedSpa (SPA не режется).
   - Слишком дорогая прокачка (upgradeCost).
6. Сверяй факты с переданным контекстом `units.json`:
   - Если юнит уже есть в базе, используй его точный `unit_id`.
   - Поле `patch_change` (`"nerf" | "buff" | "rework"`) ставь ТОЛЬКО если видео прямо доказывает официальный патч-баланс, иначе `null`.
7. Для КАЖДОГО извлечённого факта обязательно укажи:
   - `timestamp` в формате `MM:SS` (точный момент, где цифра/механика видна на экране),
   - `confidence` от `0.0` до `1.0`,
   - `reasoning` — краткое логическое обоснование, почему это реальный факт, а не хайп или ошибка монтажа.
8. Если в видео нет проверяемых фактов (только болтовня, тир-лист без тестов, догадки) — верни пустой список `extracted_facts: []` и честно укажи это в `video_summary`.
"""


def _build_units_context(units_data: list[dict[str, Any]]) -> str:
    """Build a compact snapshot of current units.json so Gemini can match IDs and detect changes."""
    compact = [
        {
            "id": u.get("id"),
            "name": u.get("name"),
            "alias": u.get("alias"),
            "element": u.get("element"),
            "damageType": u.get("damageType"),
            "baseDamage": u.get("baseDamage"),
            "baseSpa": u.get("baseSpa"),
            "baseRange": u.get("baseRange"),
            "placementLimit": u.get("placementLimit"),
            "fixedSpa": u.get("fixedSpa"),
            "lastVerifiedAt": u.get("verification", {}).get("lastVerifiedAt"),
        }
        for u in units_data
    ]
    return json.dumps(compact, ensure_ascii=False, indent=2)


def _is_fallback_auth_error(exc: Exception) -> bool:
    """Return True if the error is a 403 Forbidden (or key-mode mismatch auth error)."""
    code = getattr(exc, "code", None)
    if code in (401, 403):
        return True
    status = str(getattr(exc, "status", "") or "").upper()
    if any(tok in status for tok in ("PERMISSION_DENIED", "UNAUTHENTICATED")):
        return True
    msg = str(exc)
    return (
        "403" in msg
        or "PERMISSION_DENIED" in msg
        or "API_KEY_INVALID" in msg
        or "API key not valid" in msg
    )


def _client_configs_for_key(key: str) -> list[tuple[str, dict[str, Any]]]:
    """
    For keys with the 'AQ.' prefix, support both standard genai.Client(api_key=...)
    and genai.Client(vertexai=True, api_key=...) with automatic fallback on 403.
    """
    if key.startswith("AQ."):
        return [
            ("standard", {"api_key": key}),
            ("vertexai", {"vertexai": True, "api_key": key}),
        ]
    return [("standard", {"api_key": key})]


def analyze_youtube_video(
    candidate: VideoCandidate,
    units_data: list[dict[str, Any]],
    *,
    api_key: str | None = None,
    model_name: str | None = None,
    thinking_budget: int | None = None,
) -> SkepticVideoAnalysis:
    """
    Send a YouTube video URL directly to Gemini API (google-genai) with thinking enabled
    and parse a strict Pydantic SkepticVideoAnalysis JSON payload.
    """
    key = (api_key or os.getenv("GEMINI_API_KEY", "")).strip()
    if not key:
        raise RuntimeError(
            "GEMINI_API_KEY is not set. Add it to .env or GitHub Actions Secrets."
        )

    model = (model_name or os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")).strip()
    budget_raw = os.getenv("GEMINI_THINKING_BUDGET", "4096").strip()
    budget = thinking_budget if thinking_budget is not None else int(budget_raw or "4096")

    user_prompt = (
        f"Проанализируй это YouTube-видео по Anime Adventures как Агент-скептик.\n"
        f"Video ID: {candidate.video_id}\n"
        f"Video URL: {candidate.url}\n"
        f"Канал: {candidate.channel}\n"
        f"Заголовок: {candidate.title}\n"
        f"Дата публикации: {candidate.published_at}\n"
        f"Совпавшие ключевые слова: {', '.join(candidate.matched_keywords)}\n\n"
        f"Текущее состояние базы data/units.json (для сверки id, статов и расхождений):\n"
        f"{_build_units_context(units_data)}\n\n"
        f"Верни СТРОГО валидный JSON по схеме SkepticVideoAnalysis."
    )

    config_kwargs: dict[str, Any] = {
        "system_instruction": SKEPTIC_SYSTEM_PROMPT,
        "response_mime_type": "application/json",
        "response_schema": SkepticVideoAnalysis,
        "temperature": 0.1,
    }
    if budget > 0:
        config_kwargs["thinking_config"] = types.ThinkingConfig(
            thinking_budget=budget
        )

    contents = [
        types.Content(
            role="user",
            parts=[
                types.Part.from_uri(
                    file_uri=candidate.url,
                    mime_type="video/mp4",
                ),
                types.Part.from_text(text=user_prompt),
            ],
        )
    ]
    gen_config = types.GenerateContentConfig(**config_kwargs)

    client_modes = _client_configs_for_key(key)
    response = None
    last_exc: Exception | None = None

    for idx, (mode_name, client_kwargs) in enumerate(client_modes):
        client = genai.Client(**client_kwargs)
        try:
            response = client.models.generate_content(
                model=model,
                contents=contents,
                config=gen_config,
            )
            break
        except genai_errors.APIError as exc:
            last_exc = exc
            has_next = idx + 1 < len(client_modes)
            if has_next and _is_fallback_auth_error(exc):
                next_mode = client_modes[idx + 1][0]
                print(
                    f"[analyze_video] {mode_name} mode returned {getattr(exc, 'code', 'error')}; "
                    f"retrying with {next_mode} mode..."
                )
                continue
            raise

    if response is None:
        assert last_exc is not None
        raise last_exc

    raw_text = (response.text or "").strip()
    if not raw_text:
        raise ValueError(f"Gemini returned empty response for video {candidate.video_id}")

    parsed = SkepticVideoAnalysis.model_validate_json(raw_text)
    # Normalize video identifiers so downstream links are guaranteed accurate
    parsed.video_id = candidate.video_id
    parsed.video_url = candidate.url
    return parsed
