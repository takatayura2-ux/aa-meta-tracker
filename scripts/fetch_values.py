from __future__ import annotations

import csv
import io
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx

from schemas import AlertModel


DATA_DIR = Path(__file__).resolve().parent.parent / "data"
VALUES_FILE = DATA_DIR / "values_history.json"
ALERTS_FILE = DATA_DIR / "alerts.json"

SHEET_ID_RE = re.compile(r"/spreadsheets/d/([a-zA-Z0-9-_]+)")


def _normalize(text: str) -> str:
    return "".join(ch.lower() for ch in text if ch.isalnum())


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug or "unit"


def _parse_float(raw: str) -> float | None:
    cleaned = raw.strip().replace(",", "").replace("$", "").replace("+", "")
    if not cleaned:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _parse_demand(raw: str) -> float | None:
    cleaned = raw.strip().split("/")[0].strip()
    val = _parse_float(cleaned)
    if val is None:
        return None
    clamped = max(1.0, min(10.0, round(val, 1)))
    return int(clamped) if clamped.is_integer() else clamped


def _detect_tier_from_text(text: str, current_tier: str) -> str:
    """Detect canonical tier (S+, S, A+, A, B, C) from sheet header/subheader rows."""
    t = text.lower()
    if any(tok in t for tok in ("highest tier", "/ sss", "top s tier", "/ ss", "high s tier", "/ s+")):
        return "S+"
    if any(tok in t for tok in ("mid s tier", "low s tier", "/ s-", "/ s")):
        return "S"
    if any(tok in t for tok in ("high a tier", "/ a+")):
        return "A+"
    if any(tok in t for tok in ("mid a tier", "low a tier", "/ a-", "/ a")):
        return "A"
    if any(tok in t for tok in ("high b tier", "mid b tier", "low b tier", "/ b+", "/ b-", "/ b")):
        return "B"
    if any(tok in t for tok in ("high c tier", "mid c tier", "low c tier", "/ c+", "/ c-", "/ c")):
        return "C"
    return current_tier


def to_gviz_csv_url(url: str) -> str | None:
    """
    Convert a Google Sheets /export?format=csv URL into the public
    /gviz/tq?tqx=out:csv endpoint (works even when direct file export returns 401).
    """
    match = SHEET_ID_RE.search(url)
    if not match:
        return None
    sheet_id = match.group(1)
    parsed = urlparse(url)
    qs = parse_qs(parsed.query)
    gid = (qs.get("gid") or [""])[0]
    if not gid and "gid=" in parsed.fragment:
        gid = parsed.fragment.split("gid=")[-1].split("&")[0]
    base = f"https://docs.google.com/spreadsheets/d/{sheet_id}/gviz/tq?tqx=out:csv"
    return f"{base}&gid={gid}" if gid else base


def download_csv_with_gviz_fallback(url: str, client: httpx.Client) -> str:
    """Download CSV from url; if Google Sheets /export returns 401/403, try /gviz/tq CSV."""
    resp = client.get(url)
    if resp.status_code in (401, 403):
        gviz_url = to_gviz_csv_url(url)
        if gviz_url and gviz_url != url:
            print(
                f"[fetch_values] /export returned {resp.status_code}; "
                f"falling back to Google Sheets GViz CSV endpoint..."
            )
            resp = client.get(gviz_url)
    resp.raise_for_status()

    content_type = resp.headers.get("content-type", "").lower()
    if "text/html" in content_type and resp.text.lstrip().startswith("<"):
        raise RuntimeError(
            "Google Sheets returned HTML login page instead of CSV. "
            "Make sure the sheet is shared as 'Anyone with the link can view'."
        )
    return resp.text


def _find_column_index(
    headers: list[str],
    keywords: tuple[str, ...],
    default_idx: int,
    *,
    exclude: set[int] | None = None,
) -> int:
    excluded = exclude or set()
    # Pass 1: exact or starts-with match on cleaned header
    for idx, header in enumerate(headers):
        if idx in excluded:
            continue
        h = header.strip().lower()
        if any(h == kw or h.startswith(f"{kw} ") for kw in keywords):
            return idx
    # Pass 2: substring match (ignoring excluded columns)
    for idx, header in enumerate(headers):
        if idx in excluded:
            continue
        h = header.strip().lower()
        if any(kw in h for kw in keywords):
            return idx
    return default_idx


def parse_value_sheet_csv(csv_text: str) -> list[dict[str, Any]]:
    """
    Parse public Google Sheet CSV export into normalized rows.
    Handles both simple headers ('Unit,Value,Demand') and real AA Value Sheet
    merged disclaimer headers ('DISCLAIMER... Name High A Tier', 'Value Units...', 'Demand ').
    """
    raw_rows = list(csv.reader(io.StringIO(csv_text)))
    if not raw_rows:
        return []

    headers = raw_rows[0]
    name_idx = _find_column_index(headers, ("unit", "name", "character"), 0)
    value_idx = _find_column_index(
        headers, ("value", "price", "val"), 1, exclude={name_idx}
    )
    demand_idx = _find_column_index(
        headers, ("demand", "dem"), 2, exclude={name_idx, value_idx}
    )
    supply_idx = _find_column_index(
        headers, ("supply",), -1, exclude={name_idx, value_idx, demand_idx}
    )
    trend_idx = _find_column_index(
        headers, ("trend",), -1, exclude={name_idx, value_idx, demand_idx, supply_idx}
    )
    info_idx = _find_column_index(
        headers,
        ("information", "info", "obtain", "notes"),
        -1,
        exclude={name_idx, value_idx, demand_idx, supply_idx, trend_idx},
    )

    current_tier = _detect_tier_from_text(headers[name_idx] if len(headers) > name_idx else "", "A")

    rows: list[dict[str, Any]] = []
    for raw_row in raw_rows[1:]:
        if len(raw_row) <= name_idx:
            continue

        name = raw_row[name_idx].strip()
        if not name:
            continue

        raw_val_str = raw_row[value_idx].strip() if len(raw_row) > value_idx else ""
        value = _parse_float(raw_val_str)

        # Tier section subheader row (no numeric value)
        if value is None or value <= 0:
            current_tier = _detect_tier_from_text(name, current_tier)
            continue

        demand_raw = raw_row[demand_idx] if len(raw_row) > demand_idx else "5"
        demand = _parse_demand(demand_raw) or 5
        supply_raw = raw_row[supply_idx] if supply_idx >= 0 and len(raw_row) > supply_idx else ""
        supply = _parse_float(supply_raw)
        trend = (
            raw_row[trend_idx].strip()
            if trend_idx >= 0 and len(raw_row) > trend_idx
            else ""
        )
        info = (
            raw_row[info_idx].strip()
            if info_idx >= 0 and len(raw_row) > info_idx
            else ""
        )

        is_shiny = "(shiny)" in name.lower() or "(shny)" in name.lower()
        clean_name = re.sub(r"\(\s*sh[iy]?ny\s*\)", "", name, flags=re.IGNORECASE).strip()
        aliases = [
            _normalize(part)
            for part in re.split(r"[/()]", clean_name)
            if part.strip()
        ]

        rows.append(
            {
                "name": name,
                "norm": _normalize(name),
                "clean_norm": _normalize(clean_name),
                "aliases": aliases,
                "is_shiny": is_shiny,
                "tier": current_tier,
                "value": round(value, 2),
                "demand": demand,
                "supply": supply,
                "trend": trend,
                "info": info,
            }
        )
    return rows


def _build_entry_from_sheet_row(row: dict[str, Any], today: str) -> dict[str, Any]:
    """Deterministically build a UnitValueHistory entry from a real AA Value Sheet row."""
    info = row.get("info") or "AA Trade Value Sheet"
    info_l = info.lower()
    trend = (row.get("trend") or "Stable").strip()
    trend_l = trend.lower()
    supply = row.get("supply")
    is_shiny = bool(row.get("is_shiny"))

    is_leaderboard = "leaderboard" in info_l or "tournament" in info_l
    is_limited = any(
        kw in info_l
        for kw in ("limited", "leaderboard", "tournament", "capsule", "halloween", "christmas", "summer", "easter", "april fools", "secret")
    )
    has_pity = "banner" in info_l and "secret" not in info_l and not is_leaderboard
    is_macroable = ("portal" in info_l or "raid" in info_l or "dungeon" in info_l) and not is_leaderboard

    # Pillar 1: Rarity & Acquisition (0-25)
    rarity_score = 14
    if is_leaderboard:
        rarity_score = 23
    elif is_shiny:
        rarity_score = 20
    elif "secret" in info_l:
        rarity_score = 18
    elif is_limited:
        rarity_score = 16
    if supply is not None:
        if supply <= 2.5:
            rarity_score = min(25, rarity_score + 4)
        elif supply <= 4.5:
            rarity_score = min(25, rarity_score + 2)
        elif supply >= 7.5:
            rarity_score = max(6, rarity_score - 4)

    supply_label = f"Supply {supply:g}/10" if supply is not None else "Supply н/д"
    rarity_note = f"{info}. {supply_label}."

    # Pillar 2: Event Lifecycle (0-25)
    if is_leaderboard or any(kw in info_l for kw in ("update 1", "update 2", "update 3", "update 4", "update 5", "update 6", "update 7", "update 8", "update 9", "2023", "season")):
        lifecycle_score = 21
        lifecycle_note = "Старая закрытая лимитка — новое предложение на рынке не появляется."
    elif is_limited:
        lifecycle_score = 17
        lifecycle_note = "Лимитированный источник добычи — фиксированный пул копий."
    else:
        lifecycle_score = 12
        lifecycle_note = "Активный или возвращаемый источник — возможен приток копий."

    # Pillar 3: Market Trend / Synergy proxy from official Value Sheet Trend (0-25)
    if "overpriced" in trend_l or "rising" in trend_l or "hyped" in trend_l:
        synergy_score = 21
        synergy_note = f"Рыночный статус в таблице: {trend} — повышенный интерес трейдеров."
    elif "lowballed" in trend_l or "dropping" in trend_l:
        synergy_score = 9
        synergy_note = f"Рыночный статус в таблице: {trend} — частые заниженные офферы."
    elif "unstable" in trend_l:
        synergy_score = 13
        synergy_note = f"Рыночный статус в таблице: {trend} — высокая волатильность цены."
    else:
        synergy_score = 15
        synergy_note = f"Рыночный статус в таблице: {trend or 'Stable'} — стабильный спрос без перегрева."

    return {
        "unitId": f"sheet-{_slugify(row['name'])}",
        "unitName": row["name"],
        "tier": row["tier"],
        "obtainMethod": info,
        "isLimited": is_limited,
        "isMacroable": is_macroable,
        "hasPity": has_pity,
        "factors": {
            "rarityScore": rarity_score,
            "rarityNote": rarity_note,
            "eventLifecycleScore": lifecycle_score,
            "eventLifecycleNote": lifecycle_note,
            "synergyScore": synergy_score,
            "synergyNote": synergy_note,
        },
        "history": [
            {
                "date": today,
                "value": row["value"],
                "demand": row["demand"],
            }
        ],
    }


def update_values_history(
    csv_url: str | None = None,
    *,
    values_path: Path = VALUES_FILE,
    alerts_path: Path = ALERTS_FILE,
    dry_run: bool = False,
) -> dict[str, Any]:
    """
    Download one or more (comma-separated) public Google Sheet CSVs from VALUE_SHEET_CSV_URL,
    update existing units in data/values_history.json, and import new real units across all tiers.
    """
    raw_urls = csv_url or os.getenv("VALUE_SHEET_CSV_URL", "").strip()
    urls = [u.strip() for u in raw_urls.split(",") if u.strip()]
    if not urls:
        print("[fetch_values] VALUE_SHEET_CSV_URL is not set — skipping value sync.")
        return {"tabs": 0, "fetched": 0, "updated": 0, "added": 0, "total_entries": 0, "tiers": {}, "alerts": 0}

    parsed_rows: list[dict[str, Any]] = []
    with httpx.Client(timeout=30.0, follow_redirects=True) as client:
        for url in urls:
            print(f"[fetch_values] Downloading Value Sheet CSV from {url[:80]}...")
            csv_text = download_csv_with_gviz_fallback(url, client)
            rows = parse_value_sheet_csv(csv_text)
            parsed_rows.extend(rows)

    if not parsed_rows:
        print("[fetch_values] Warning: CSV returned 0 valid unit rows.")
        return {"tabs": len(urls), "fetched": 0, "updated": 0, "added": 0, "total_entries": 0, "tiers": {}, "alerts": 0}

    # Deduplicate parsed rows by normalized full name (keep first occurrence)
    deduped_rows: list[dict[str, Any]] = []
    seen_norms: set[str] = set()
    for row in parsed_rows:
        if row["norm"] not in seen_norms:
            seen_norms.add(row["norm"])
            deduped_rows.append(row)
    parsed_rows = deduped_rows

    history_data: list[dict[str, Any]] = json.loads(values_path.read_text(encoding="utf-8"))
    alerts_data: list[dict[str, Any]] = json.loads(alerts_path.read_text(encoding="utf-8"))

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    matched_sheet_norms: set[str] = set()
    updated_count = 0
    added_count = 0
    new_alerts = 0

    # 1. Update existing entries in data/values_history.json
    row_by_full_norm = {r["norm"]: r for r in parsed_rows}
    regular_rows = [r for r in parsed_rows if not r.get("is_shiny")]
    row_by_clean_norm = {r["clean_norm"]: r for r in regular_rows}

    for entry in history_data:
        unit_name = entry.get("unitName", "")
        entry_is_shiny = "shiny" in unit_name.lower() or "shny" in unit_name.lower()
        full_norm = _normalize(unit_name)

        matched = row_by_full_norm.get(full_norm)
        if matched is None and not entry_is_shiny:
            candidates = [
                _normalize(unit_name),
                _normalize(entry.get("unitId", "")),
            ]
            for part in re.split(r"[/()]", unit_name):
                norm_part = _normalize(part)
                if len(norm_part) >= 4:
                    candidates.append(norm_part)
            for key in candidates:
                if key in row_by_clean_norm:
                    matched = row_by_clean_norm[key]
                    break
            if matched is None:
                for r in regular_rows:
                    if any(cand in r.get("aliases", []) for cand in candidates):
                        matched = r
                        break

        if not matched:
            continue

        matched_sheet_norms.add(matched["norm"])
        entry["tier"] = matched["tier"]
        if matched.get("info"):
            entry["obtainMethod"] = matched["info"]

        history_list: list[dict[str, Any]] = entry.setdefault("history", [])
        prev_snapshot = history_list[-1] if history_list else None

        # Detect sharp value jump/drop (>25%) for alerts.json
        if prev_snapshot and prev_snapshot.get("date") != today:
            prev_val = float(prev_snapshot.get("value", 0))
            if prev_val > 0:
                pct = ((matched["value"] - prev_val) / prev_val) * 100.0
                if abs(pct) >= 25.0:
                    alert = AlertModel(
                        id=f"alert-{today.replace('-', '')}-{entry['unitId']}-value",
                        createdAt=now_iso,
                        severity="warning",
                        category="value_spike",
                        unitId=entry["unitId"],
                        unitName=entry["unitName"],
                        title=f"Резкое движение Value ({pct:+.1f}%) для {entry['unitName']}",
                        details=(
                            f"Value изменилось с {prev_val:g} до {matched['value']:g}, "
                            f"Demand: {matched['demand']}/10."
                        ),
                        reasoning="Автоматический контроль резких скачков Value Sheet CSV.",
                        resolved=False,
                    )
                    alerts_data.insert(0, alert.model_dump())
                    new_alerts += 1

        new_snap = {
            "date": today,
            "value": matched["value"],
            "demand": matched["demand"],
        }

        if history_list and history_list[-1].get("date") == today:
            history_list[-1] = new_snap
        else:
            history_list.append(new_snap)
        updated_count += 1

    # 2. Import all remaining real units from S/A/B/C sheet tabs
    for row in parsed_rows:
        if row["norm"] in matched_sheet_norms:
            continue
        history_data.append(_build_entry_from_sheet_row(row, today))
        added_count += 1

    tier_counts: dict[str, int] = {}
    for entry in history_data:
        t = str(entry.get("tier", "?"))
        tier_counts[t] = tier_counts.get(t, 0) + 1

    if not dry_run and (updated_count > 0 or added_count > 0):
        values_path.write_text(
            json.dumps(history_data, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        if new_alerts > 0:
            alerts_path.write_text(
                json.dumps(alerts_data[:100], ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )

    print(
        f"[fetch_values] Parsed {len(parsed_rows)} CSV rows across {len(urls)} tab(s); "
        f"updated {updated_count}, added {added_count}; total in values_history.json: {len(history_data)}; "
        f"tiers={tier_counts}; alerts={new_alerts}."
    )
    return {
        "tabs": len(urls),
        "fetched": len(parsed_rows),
        "updated": updated_count,
        "added": added_count,
        "total_entries": len(history_data),
        "tiers": tier_counts,
        "alerts": new_alerts,
    }


if __name__ == "__main__":
    from dotenv import load_dotenv

    load_dotenv()
    update_values_history()
