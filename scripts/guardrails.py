from __future__ import annotations

import os
import re
from datetime import datetime, timezone
from typing import Any

import httpx

from schemas import (
    AlertModel,
    ExtractedUnitFact,
    GuardrailDecision,
    VideoCandidate,
    parse_timestamp_seconds,
)


MAX_UNFLAGGED_DMG_DELTA_RATIO = 0.40
MIN_PATCH_CHANGE_CONFIDENCE = 0.80
CONFLICT_DIFF_THRESHOLD = 0.05


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug or "unknown-unit"


def _normalize(text: str) -> str:
    return "".join(ch.lower() for ch in text if ch.isalnum())


def _parse_iso_dt(value: str | None) -> datetime | None:
    if not value:
        return None
    cleaned = value.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def _iso_date_day(value: str | None) -> str | None:
    dt = _parse_iso_dt(value)
    return dt.strftime("%Y-%m-%d") if dt else None


def find_existing_unit(
    units_data: list[dict[str, Any]], fact: ExtractedUnitFact
) -> dict[str, Any] | None:
    """Find matching unit in units.json by unit_id, exact name, or normalized alias."""
    if fact.unit_id:
        for u in units_data:
            if u.get("id") == fact.unit_id:
                return u

    target_norm = _normalize(fact.unit_name)
    for u in units_data:
        if _normalize(u.get("name", "")) == target_norm:
            return u
        if _normalize(u.get("alias", "")) == target_norm:
            return u
        name_head = u.get("name", "").split("(")[0]
        if name_head and _normalize(name_head) == target_norm:
            return u

    return None


def build_timestamped_url(base_url: str, timestamp: str) -> str:
    seconds = parse_timestamp_seconds(timestamp)
    sep = "&" if "?" in base_url else "?"
    return f"{base_url}{sep}t={seconds}"


def send_discord_alert(
    alert: AlertModel, *, webhook_url: str | None = None
) -> bool:
    """Optionally forward guardrail/conflict alerts to Discord Webhook if configured."""
    url = (webhook_url or os.getenv("DISCORD_WEBHOOK_URL", "")).strip()
    if not url:
        return False

    color_map = {
        "blocked": 0xE11D48,   # rose-600
        "conflict": 0xF97316,  # orange-500
        "warning": 0xF59E0B,   # amber-500
        "info": 0x38BDF8,      # sky-400
    }
    embed: dict[str, Any] = {
        "title": f"[{alert.severity.upper()}] {alert.title}",
        "description": alert.details,
        "color": color_map.get(alert.severity, 0x6366F1),
        "fields": [],
        "timestamp": alert.createdAt,
    }
    if alert.unitName:
        embed["fields"].append(
            {"name": "Юнит", "value": alert.unitName, "inline": True}
        )
    if alert.reasoning:
        embed["fields"].append(
            {"name": "Обоснование", "value": alert.reasoning[:1000], "inline": False}
        )
    if alert.sourceUrl:
        embed["fields"].append(
            {"name": "Источник", "value": alert.sourceUrl, "inline": False}
        )

    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(url, json={"embeds": [embed]})
            resp.raise_for_status()
        return True
    except Exception as exc:
        print(f"[guardrails] Discord webhook notification failed: {exc}")
        return False


def evaluate_and_apply_fact(
    fact: ExtractedUnitFact,
    candidate: VideoCandidate,
    units_data: list[dict[str, Any]],
    *,
    now_iso: str | None = None,
) -> GuardrailDecision:
    """
    Validate an ExtractedUnitFact against strict anti-corruption guardrails and freshness rules.
    Mutates the matched unit in `units_data` in-place ONLY if all guardrails pass.
    """
    timestamp_now = now_iso or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    ts_url = build_timestamped_url(candidate.url, fact.timestamp)
    ts_seconds = parse_timestamp_seconds(fact.timestamp)
    alert_prefix = f"alert-{timestamp_now[:10].replace('-', '')}-{candidate.video_id}"

    # 1. Basic structural sanity guardrails
    if not fact.unit_name or not fact.unit_name.strip():
        alert = AlertModel(
            id=f"{alert_prefix}-missing-name",
            createdAt=timestamp_now,
            severity="blocked",
            category="guardrail",
            sourceUrl=ts_url,
            title="Заблокирована запись без имени юнита",
            details="Модель вернула факт с пустым unit_name. Запись в units.json отклонена.",
            reasoning=fact.reasoning,
        )
        return GuardrailDecision(
            allowed=False, status="blocked", reason="Missing unit_name", alert=alert
        )

    if not fact.element or not fact.element.strip():
        alert = AlertModel(
            id=f"{alert_prefix}-{_slugify(fact.unit_name)}-missing-element",
            createdAt=timestamp_now,
            severity="blocked",
            category="guardrail",
            unitName=fact.unit_name,
            sourceUrl=ts_url,
            title=f"Заблокирована запись без элемента ({fact.unit_name})",
            details="Отсутствует обязательное поле element. Запись в units.json отклонена.",
            reasoning=fact.reasoning,
        )
        return GuardrailDecision(
            allowed=False, status="blocked", reason="Missing element", alert=alert
        )

    if fact.base_damage <= 0 or fact.base_spa <= 0:
        alert = AlertModel(
            id=f"{alert_prefix}-{_slugify(fact.unit_name)}-nonpositive",
            createdAt=timestamp_now,
            severity="blocked",
            category="guardrail",
            unitName=fact.unit_name,
            sourceUrl=ts_url,
            title=f"Guardrail заблокировал некорректные статы ({fact.unit_name})",
            details=(
                f"Получены недопустимые значения: baseDamage={fact.base_damage}, "
                f"baseSpa={fact.base_spa}. Оба значения должны быть строго > 0."
            ),
            reasoning=fact.reasoning,
        )
        return GuardrailDecision(
            allowed=False,
            status="blocked",
            reason="baseDamage <= 0 or baseSpa <= 0",
            alert=alert,
        )

    existing = find_existing_unit(units_data, fact)
    unit_id = existing["id"] if existing else (fact.unit_id or _slugify(fact.unit_name))
    unit_label = existing["name"] if existing else fact.unit_name

    # 2. Prevent buffed/Unique/LB stats from corrupting raw baseDamage / baseSpa
    if not fact.is_raw_unbuffed_stat:
        alert = AlertModel(
            id=f"{alert_prefix}-{unit_id}-buffed-stats",
            createdAt=timestamp_now,
            severity="blocked",
            category="guardrail",
            unitId=unit_id,
            unitName=unit_label,
            sourceUrl=ts_url,
            title=f"Отклонена запись баффнутых статов в сырую базу ({unit_label})",
            details=(
                f"На {fact.timestamp} зафиксированы статы под баффами/трейтом/LB "
                f"({fact.measurement_conditions}). Перезапись сырых baseDamage/baseSpa заблокирована."
            ),
            reasoning=fact.reasoning,
        )
        return GuardrailDecision(
            allowed=False,
            status="blocked",
            reason="Attempted to write non-raw (buffed/trait/LB) stats into base stats",
            alert=alert,
        )

    if existing is None:
        # Unknown unit: do not auto-create half-empty unit cards without manual metadata, log info alert
        alert = AlertModel(
            id=f"{alert_prefix}-{unit_id}-new-unit",
            createdAt=timestamp_now,
            severity="info",
            category="patch_update",
            unitId=unit_id,
            unitName=fact.unit_name,
            sourceUrl=ts_url,
            title=f"Обнаружен новый юнит в видео: {fact.unit_name}",
            details=(
                f"Сырые статы на {fact.timestamp}: DMG {fact.base_damage:g}, SPA {fact.base_spa:g}s, "
                f"Element {fact.element}. Требуется проверка и добавление карточки в units.json."
            ),
            reasoning=fact.reasoning,
        )
        return GuardrailDecision(
            allowed=False,
            status="skipped",
            reason=f"New unit '{fact.unit_name}' queued via alert for review",
            alert=alert,
        )

    # 3. Check freshness and same-day conflict against existing verified video data
    existing_ver = existing.get("verification", {})
    existing_status = existing_ver.get("status", "wiki_only")
    existing_verified_at = existing_ver.get("lastVerifiedAt")
    existing_dt = _parse_iso_dt(existing_verified_at)
    video_dt = _parse_iso_dt(candidate.published_at)

    old_dmg = float(existing.get("baseDamage", 0))
    old_spa = float(existing.get("baseSpa", 0))
    dmg_delta_ratio = abs(fact.base_damage - old_dmg) / old_dmg if old_dmg > 0 else 0.0
    spa_delta_ratio = abs(fact.base_spa - old_spa) / old_spa if old_spa > 0 else 0.0
    has_material_diff = (
        dmg_delta_ratio > CONFLICT_DIFF_THRESHOLD
        or spa_delta_ratio > CONFLICT_DIFF_THRESHOLD
    )

    if existing_status == "verified_video" and existing_dt and video_dt:
        # Older video must NOT overwrite a newer verified video
        if video_dt < existing_dt and _iso_date_day(candidate.published_at) != _iso_date_day(existing_verified_at):
            return GuardrailDecision(
                allowed=False,
                status="skipped",
                reason=(
                    f"Video ({candidate.published_at}) is older than latest verified proof "
                    f"({existing_verified_at}); keeping newer data."
                ),
            )

        # Same-day contradiction -> mark status = conflict and log to alerts.json
        if (
            _iso_date_day(candidate.published_at) == _iso_date_day(existing_verified_at)
            and has_material_diff
            and fact.patch_change is None
        ):
            conflict_note = (
                f"Конфликт за {_iso_date_day(candidate.published_at)}: в базе DMG={old_dmg:g}/SPA={old_spa:g}s, "
                f"а в видео '{candidate.title}' ({fact.timestamp}) — DMG={fact.base_damage:g}/SPA={fact.base_spa:g}s."
            )
            existing["verification"]["status"] = "conflict"
            existing["verification"]["conflictNote"] = conflict_note

            alert = AlertModel(
                id=f"{alert_prefix}-{unit_id}-conflict",
                createdAt=timestamp_now,
                severity="conflict",
                category="conflict",
                unitId=unit_id,
                unitName=unit_label,
                sourceUrl=ts_url,
                title=f"Расхождение данных внутри одного дня для {unit_label}",
                details=conflict_note,
                reasoning=fact.reasoning,
            )
            return GuardrailDecision(
                allowed=False,
                status="conflict",
                reason=conflict_note,
                alert=alert,
            )

    # 4. >40% damage shift guardrail without explicit patchChange + high confidence
    if dmg_delta_ratio > MAX_UNFLAGGED_DMG_DELTA_RATIO:
        valid_patch_flag = fact.patch_change in ("nerf", "buff", "rework")
        high_confidence = fact.confidence >= MIN_PATCH_CHANGE_CONFIDENCE
        if not (valid_patch_flag and high_confidence):
            pct = ((fact.base_damage - old_dmg) / old_dmg) * 100.0
            alert = AlertModel(
                id=f"{alert_prefix}-{unit_id}-dmg-spike",
                createdAt=timestamp_now,
                severity="blocked",
                category="guardrail",
                unitId=unit_id,
                unitName=unit_label,
                sourceUrl=ts_url,
                title=f"Guardrail заблокировал скачок урона ({pct:+.1f}%) для {unit_label}",
                details=(
                    f"Попытка изменить baseDamage с {old_dmg:g} на {fact.base_damage:g} "
                    f"({pct:+.1f}%, порог ±40%) без подтверждённого patchChange "
                    f"(получено: {fact.patch_change}) и confidence >= 0.8 (получено: {fact.confidence:.2f})."
                ),
                reasoning=fact.reasoning,
            )
            return GuardrailDecision(
                allowed=False,
                status="blocked",
                reason="Damage delta > 40% without patchChange and confidence >= 0.8",
                alert=alert,
            )

    # 5. All guardrails passed — apply verified updates cleanly
    changes: list[str] = []

    if round(fact.base_damage, 2) != round(old_dmg, 2):
        existing["baseDamage"] = round(fact.base_damage, 2)
        changes.append(f"{unit_label}: baseDamage {old_dmg:g} -> {fact.base_damage:g}")

    if round(fact.base_spa, 2) != round(old_spa, 2):
        existing["baseSpa"] = round(fact.base_spa, 2)
        changes.append(f"{unit_label}: baseSpa {old_spa:g}s -> {fact.base_spa:g}s")

    if fact.base_range is not None and fact.base_range > 0:
        old_range = float(existing.get("baseRange", 0))
        if round(fact.base_range, 2) != round(old_range, 2):
            existing["baseRange"] = round(fact.base_range, 2)
            changes.append(f"{unit_label}: baseRange {old_range:g} -> {fact.base_range:g}")

    if fact.placement_limit is not None and fact.placement_limit != existing.get("placementLimit"):
        old_cap = existing.get("placementLimit")
        existing["placementLimit"] = fact.placement_limit
        changes.append(f"{unit_label}: placementLimit {old_cap} -> {fact.placement_limit}")

    if fact.fixed_spa is not None and fact.fixed_spa != existing.get("fixedSpa"):
        existing["fixedSpa"] = fact.fixed_spa
        changes.append(f"{unit_label}: fixedSpa -> {fact.fixed_spa}")

    if fact.hits_soaring is not None and fact.hits_soaring != existing.get("hitsSoaring"):
        existing["hitsSoaring"] = fact.hits_soaring
        changes.append(f"{unit_label}: hitsSoaring -> {fact.hits_soaring}")

    # Merge unique hidden mechanics and weaknesses without duplicates
    existing_hidden: list[str] = existing.setdefault("hiddenMechanics", [])
    for item in fact.hidden_mechanics:
        if item and item not in existing_hidden:
            existing_hidden.append(item)
            changes.append(f"{unit_label}: +hiddenMechanic '{item}'")

    existing_weak: list[str] = existing.setdefault("weaknesses", [])
    for item in fact.weaknesses:
        if item and item not in existing_weak:
            existing_weak.append(item)
            changes.append(f"{unit_label}: +weakness '{item}'")

    # Append timestamped proof if not already present
    proofs: list[dict[str, Any]] = existing.setdefault("proofs", [])
    already_linked = any(
        p.get("videoId") == candidate.video_id and p.get("timestamp") == fact.timestamp
        for p in proofs
    )
    if not already_linked:
        proofs.insert(
            0,
            {
                "videoId": candidate.video_id,
                "title": candidate.title,
                "channel": candidate.channel,
                "timestamp": fact.timestamp,
                "timestampSeconds": ts_seconds,
                "url": ts_url,
                "claim": fact.reasoning,
                "conditions": fact.measurement_conditions,
                "publishedAt": candidate.published_at or timestamp_now,
                "confidence": round(fact.confidence, 2),
            },
        )
        changes.append(f"{unit_label}: добавлен видео-пруф [{fact.timestamp}]")

    unique_video_ids = {p.get("videoId") for p in proofs if p.get("videoId")}
    existing["verification"] = {
        "status": "verified_video",
        "videoCount": len(unique_video_ids),
        "lastVerifiedAt": candidate.published_at or timestamp_now,
    }

    info_alert = None
    if fact.patch_change in ("nerf", "buff", "rework"):
        info_alert = AlertModel(
            id=f"{alert_prefix}-{unit_id}-{fact.patch_change}",
            createdAt=timestamp_now,
            severity="info",
            category="patch_update",
            unitId=unit_id,
            unitName=unit_label,
            sourceUrl=ts_url,
            title=f"Подтверждён патч ({fact.patch_change.upper()}) для {unit_label}",
            details="; ".join(changes) if changes else fact.reasoning,
            reasoning=fact.reasoning,
            resolved=True,
        )

    return GuardrailDecision(
        allowed=True,
        status="applied",
        reason="Passed all guardrails and updated units.json",
        alert=info_alert,
        changes=changes,
    )
