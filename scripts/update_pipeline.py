from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

# Ensure sibling modules in /scripts are importable regardless of CWD
SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from analyze_video import analyze_youtube_video  # noqa: E402
from fetch_values import update_values_history  # noqa: E402
from guardrails import evaluate_and_apply_fact, send_discord_alert  # noqa: E402
from scan_youtube import scan_whitelisted_channels  # noqa: E402
from schemas import ProcessedVideoModel  # noqa: E402


DATA_DIR = SCRIPTS_DIR.parent / "data"
UNITS_FILE = DATA_DIR / "units.json"
PROCESSED_FILE = DATA_DIR / "processed_videos.json"
ALERTS_FILE = DATA_DIR / "alerts.json"


def _write_json(path: Path, payload: Any) -> None:
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def run_pipeline(
    *,
    skip_values: bool = False,
    skip_youtube: bool = False,
    dry_run: bool = False,
    max_videos: int = 5,
) -> dict[str, Any]:
    """
    End-to-end auto-update pipeline for AA Meta & Value Tracker:
    1. Sync Value Sheet CSV -> data/values_history.json
    2. Scan whitelisted YouTube RSS feeds -> find unseen keyword-matched videos
    3. If 0 new videos -> exit cleanly with 0 LLM calls
    4. Run Gemini Skeptic Agent -> validate via Guardrails -> update /data JSON files
    """
    summary: dict[str, Any] = {
        "values": {"fetched": 0, "updated": 0, "alerts": 0},
        "videos_found": 0,
        "videos_processed": 0,
        "facts_applied": 0,
        "facts_blocked": 0,
        "conflicts": 0,
    }

    # Step 1: Value Sheet CSV sync
    if not skip_values:
        try:
            summary["values"] = update_values_history(dry_run=dry_run)
        except Exception as exc:
            print(f"[pipeline] Value sync error (continuing pipeline): {exc}")

    if skip_youtube:
        print("[pipeline] YouTube scan skipped by flag.")
        return summary

    # Step 2: Free YouTube RSS scan (zero yt-dlp, zero 429 bans)
    candidates = scan_whitelisted_channels(max_videos=max_videos)
    summary["videos_found"] = len(candidates)

    if not candidates:
        print("[pipeline] No new relevant YouTube videos found. Exiting with 0 LLM calls.")
        return summary

    if not os.getenv("GEMINI_API_KEY", "").strip():
        print(
            "[pipeline] Found new videos, but GEMINI_API_KEY is not configured — skipping LLM analysis."
        )
        return summary

    units_data: list[dict[str, Any]] = json.loads(UNITS_FILE.read_text(encoding="utf-8"))
    processed_data: list[dict[str, Any]] = json.loads(
        PROCESSED_FILE.read_text(encoding="utf-8")
    )
    alerts_data: list[dict[str, Any]] = json.loads(ALERTS_FILE.read_text(encoding="utf-8"))

    units_dirty = False
    alerts_dirty = False
    processed_dirty = False

    # Step 3 & 4: Skeptic Agent + Guardrails per video
    for candidate in candidates:
        print(f"[pipeline] Analyzing video: {candidate.title} ({candidate.url})")
        now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

        try:
            analysis = analyze_youtube_video(candidate, units_data)
        except Exception as exc:
            print(f"[pipeline] Failed Gemini analysis for {candidate.video_id}: {exc}")
            continue

        units_touched: set[str] = set()
        video_changes: list[str] = []
        had_applied = False
        had_blocked = False
        had_conflict = False

        for fact in analysis.extracted_facts:
            decision = evaluate_and_apply_fact(
                fact, candidate, units_data, now_iso=now_iso
            )

            if decision.status == "applied":
                had_applied = True
                units_dirty = True
                summary["facts_applied"] += 1
                units_touched.add(fact.unit_id or fact.unit_name)
                video_changes.extend(decision.changes)
            elif decision.status == "blocked":
                had_blocked = True
                summary["facts_blocked"] += 1
            elif decision.status == "conflict":
                had_conflict = True
                units_dirty = True
                summary["conflicts"] += 1

            if decision.alert is not None:
                alerts_data.insert(0, decision.alert.model_dump())
                alerts_dirty = True
                if not dry_run and decision.alert.severity in ("blocked", "conflict"):
                    send_discord_alert(decision.alert)

        if had_conflict:
            video_status = "conflict"
        elif had_applied:
            video_status = "applied"
        elif had_blocked:
            video_status = "blocked"
        else:
            video_status = "no_changes"

        processed_record = ProcessedVideoModel(
            videoId=candidate.video_id,
            title=candidate.title,
            channel=candidate.channel,
            channelId=candidate.channel_id,
            url=candidate.url,
            publishedAt=candidate.published_at or now_iso,
            processedAt=now_iso,
            status=video_status,
            unitsTouched=sorted(units_touched),
            summary=analysis.video_summary,
            changes=video_changes,
        )
        processed_data.insert(0, processed_record.model_dump())
        processed_dirty = True
        summary["videos_processed"] += 1
        print(
            f"[pipeline] Finished {candidate.video_id}: status={video_status}, "
            f"changes={len(video_changes)}"
        )

    if not dry_run:
        if units_dirty:
            _write_json(UNITS_FILE, units_data)
        if processed_dirty:
            _write_json(PROCESSED_FILE, processed_data[:200])
        if alerts_dirty:
            _write_json(ALERTS_FILE, alerts_data[:150])

    print(f"[pipeline] Completed run: {json.dumps(summary, ensure_ascii=False)}")
    return summary


def main() -> None:
    load_dotenv()

    parser = argparse.ArgumentParser(
        description="AA Meta & Value Tracker auto-update pipeline"
    )
    parser.add_argument(
        "--skip-values", action="store_true", help="Skip Google Sheet CSV value sync"
    )
    parser.add_argument(
        "--skip-youtube", action="store_true", help="Skip YouTube RSS + Gemini analysis"
    )
    parser.add_argument(
        "--dry-run", action="store_true", help="Run without modifying /data JSON files"
    )
    parser.add_argument(
        "--max-videos",
        type=int,
        default=int(os.getenv("MAX_VIDEOS_PER_RUN", "5")),
        help="Maximum number of new YouTube videos to analyze in a single run",
    )

    args = parser.parse_args()
    run_pipeline(
        skip_values=args.skip_values,
        skip_youtube=args.skip_youtube,
        dry_run=args.dry_run,
        max_videos=args.max_videos,
    )


if __name__ == "__main__":
    main()
