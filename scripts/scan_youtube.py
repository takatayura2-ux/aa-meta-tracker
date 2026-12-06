from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path

import httpx

from schemas import VideoCandidate


SCRIPTS_DIR = Path(__file__).resolve().parent
DATA_DIR = SCRIPTS_DIR.parent / "data"
CHANNELS_FILE = SCRIPTS_DIR / "channels.json"
PROCESSED_FILE = DATA_DIR / "processed_videos.json"

RSS_URL_TEMPLATE = "https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}"

ATOM_NS = {
    "atom": "http://www.w3.org/2005/Atom",
    "yt": "http://www.youtube.com/xml/schemas/2015",
    "media": "http://search.yahoo.com/mrss/",
}

DEFAULT_KEYWORDS = [
    "showcase",
    "unique",
    "tier list",
    "update",
    "nerf",
    "buff",
    "tournament",
    "value",
    "meta",
]

OTHER_GAME_KEYWORDS = [
    "anime reborn",
    "anime vanguards",
    "anime defenders",
    "anime last stand",
    "anime royale",
]


def parse_youtube_rss(
    xml_text: str,
    *,
    channel_name: str,
    channel_id: str,
    keywords: list[str],
    processed_ids: set[str],
) -> list[VideoCandidate]:
    """Parse YouTube Atom RSS XML and filter unseen AA videos by meta keywords."""
    root = ET.fromstring(xml_text)
    candidates: list[VideoCandidate] = []
    lower_keywords = [kw.lower() for kw in keywords]

    for entry in root.findall("atom:entry", ATOM_NS):
        video_id_el = entry.find("yt:videoId", ATOM_NS)
        title_el = entry.find("atom:title", ATOM_NS)
        published_el = entry.find("atom:published", ATOM_NS)
        desc_el = entry.find("media:group/media:description", ATOM_NS)

        if video_id_el is None or not video_id_el.text:
            continue
        video_id = video_id_el.text.strip()
        if video_id in processed_ids:
            continue

        title = (title_el.text or "").strip() if title_el is not None else ""
        description = (desc_el.text or "").strip() if desc_el is not None else ""
        published_at = (
            (published_el.text or "").strip() if published_el is not None else ""
        )

        title_l = title.lower()
        # Skip videos explicitly titled for other Roblox TD games unless Anime Adventures is also mentioned
        if (
            any(other in title_l for other in OTHER_GAME_KEYWORDS)
            and "anime adventures" not in title_l
        ):
            continue

        haystack = f"{title}\n{description[:400]}".lower()
        matched = [kw for kw in lower_keywords if kw in haystack]
        if not matched:
            continue

        candidates.append(
            VideoCandidate(
                video_id=video_id,
                title=title,
                channel=channel_name,
                channel_id=channel_id,
                url=f"https://www.youtube.com/watch?v={video_id}",
                published_at=published_at,
                matched_keywords=matched,
            )
        )

    return candidates


def scan_whitelisted_channels(
    *,
    channels_path: Path = CHANNELS_FILE,
    processed_path: Path = PROCESSED_FILE,
    max_videos: int = 5,
) -> list[VideoCandidate]:
    """
    Read free YouTube RSS feeds from scripts/channels.json (zero yt-dlp usage)
    and return only new keyword-matched videos not yet in processed_videos.json.
    """
    config = json.loads(channels_path.read_text(encoding="utf-8"))
    keywords: list[str] = config.get("keywords", DEFAULT_KEYWORDS)
    channels = [
        ch
        for ch in config.get("channels", [])
        if ch.get("enabled", True)
        and ch.get("channel_id")
        and not str(ch.get("channel_id")).startswith("UC_REPLACE")
    ]

    if not channels:
        print(
            "[scan_youtube] No enabled YouTube channels configured in scripts/channels.json."
        )
        return []

    processed_raw = json.loads(processed_path.read_text(encoding="utf-8"))
    processed_ids = {item["videoId"] for item in processed_raw if "videoId" in item}

    all_candidates: list[VideoCandidate] = []
    with httpx.Client(
        timeout=20.0,
        headers={"User-Agent": "AA-Meta-Value-Tracker/1.0 (RSS Reader)"},
        follow_redirects=True,
    ) as client:
        for ch in channels:
            channel_id = ch["channel_id"].strip()
            channel_name = ch.get("name", channel_id)
            rss_url = RSS_URL_TEMPLATE.format(channel_id=channel_id)
            try:
                resp = client.get(rss_url)
                resp.raise_for_status()
                found = parse_youtube_rss(
                    resp.text,
                    channel_name=channel_name,
                    channel_id=channel_id,
                    keywords=keywords,
                    processed_ids=processed_ids,
                )
                all_candidates.extend(found)
                print(
                    f"[scan_youtube] {channel_name}: found {len(found)} new candidate video(s)."
                )
            except Exception as exc:
                print(f"[scan_youtube] Failed to read RSS for {channel_name}: {exc}")

    # Sort newest first and enforce cap
    all_candidates.sort(key=lambda c: c.published_at, reverse=True)
    return all_candidates[:max_videos]


if __name__ == "__main__":
    vids = scan_whitelisted_channels()
    print(f"Total new videos: {len(vids)}")
    for v in vids:
        print(f" - {v.title} ({v.url}) matched={v.matched_keywords}")
