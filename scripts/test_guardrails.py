from __future__ import annotations

import copy
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from fetch_values import parse_value_sheet_csv  # noqa: E402
from guardrails import evaluate_and_apply_fact  # noqa: E402
from scan_youtube import DEFAULT_KEYWORDS, parse_youtube_rss  # noqa: E402
from schemas import ExtractedUnitFact, VideoCandidate  # noqa: E402


SAMPLE_UNIT = {
    "id": "sky-god-enel",
    "name": "Sky God (Rumble / Enel)",
    "alias": "Enel",
    "element": "Storm",
    "damageType": "Magic",
    "baseDamage": 100000,
    "baseSpa": 5.0,
    "baseRange": 42,
    "placementLimit": 3,
    "fixedSpa": False,
    "hitsSoaring": True,
    "hiddenMechanics": [],
    "weaknesses": [],
    "verification": {
        "status": "verified_video",
        "videoCount": 1,
        "lastVerifiedAt": "2026-12-01T12:00:00Z",
    },
    "proofs": [
        {
            "videoId": "oldvid01",
            "title": "Old Enel Test",
            "channel": "AA Lab",
            "timestamp": "01:10",
            "timestampSeconds": 70,
            "url": "https://www.youtube.com/watch?v=oldvid01&t=70",
            "claim": "Old unbuffed stat test",
            "conditions": "No trait, no buffs",
            "publishedAt": "2026-12-01T12:00:00Z",
            "confidence": 0.9,
        }
    ],
}


def _candidate(published_at: str = "2026-12-05T14:00:00Z", video_id: str = "newvid99") -> VideoCandidate:
    return VideoCandidate(
        video_id=video_id,
        title="Enel Showcase Update 21.5",
        channel="AA Math",
        channel_id="UC123",
        url=f"https://www.youtube.com/watch?v={video_id}",
        published_at=published_at,
        matched_keywords=["showcase", "update"],
    )


def _fact(**overrides) -> ExtractedUnitFact:
    base = {
        "unit_id": "sky-god-enel",
        "unit_name": "Sky God (Rumble / Enel)",
        "element": "Storm",
        "damage_type": "Magic",
        "base_damage": 105000.0,
        "base_spa": 5.0,
        "base_range": 42.0,
        "placement_limit": 3,
        "is_raw_unbuffed_stat": True,
        "measurement_conditions": "Max upgrade, No Trait, No Buffs, Relics off",
        "patch_change": None,
        "timestamp": "02:15",
        "confidence": 0.91,
        "reasoning": "UI tooltip clearly shows unbuffed damage and SPA on screen.",
    }
    base.update(overrides)
    return ExtractedUnitFact(**base)


def test_blocks_nonpositive_damage_and_spa() -> None:
    units = [copy.deepcopy(SAMPLE_UNIT)]
    dec_dmg = evaluate_and_apply_fact(_fact(base_damage=0), _candidate(), units)
    assert dec_dmg.allowed is False
    assert dec_dmg.status == "blocked"
    assert dec_dmg.alert is not None

    dec_spa = evaluate_and_apply_fact(_fact(base_spa=-1.5), _candidate(), units)
    assert dec_spa.allowed is False
    assert dec_spa.status == "blocked"
    assert units[0]["baseDamage"] == 100000


def test_blocks_buffed_or_unique_stats_overwrite() -> None:
    units = [copy.deepcopy(SAMPLE_UNIT)]
    dec = evaluate_and_apply_fact(
        _fact(
            base_damage=420000,
            is_raw_unbuffed_stat=False,
            measurement_conditions="Unique + Griffith + 6x Chuuni",
        ),
        _candidate(),
        units,
    )
    assert dec.allowed is False
    assert dec.status == "blocked"
    assert units[0]["baseDamage"] == 100000


def test_blocks_over_40pct_damage_jump_without_patch_flag_and_high_conf() -> None:
    units = [copy.deepcopy(SAMPLE_UNIT)]
    # +60% jump without patch_change -> blocked
    dec1 = evaluate_and_apply_fact(
        _fact(base_damage=160000, patch_change=None, confidence=0.95),
        _candidate(),
        units,
    )
    assert dec1.allowed is False
    assert dec1.status == "blocked"
    assert units[0]["baseDamage"] == 100000

    # +60% jump with patch_change='buff' but low confidence 0.65 -> blocked
    dec2 = evaluate_and_apply_fact(
        _fact(base_damage=160000, patch_change="buff", confidence=0.65),
        _candidate(),
        units,
    )
    assert dec2.allowed is False
    assert dec2.status == "blocked"

    # +60% jump with patch_change='buff' and confidence=0.9 -> allowed
    dec3 = evaluate_and_apply_fact(
        _fact(base_damage=160000, patch_change="buff", confidence=0.90),
        _candidate(),
        units,
    )
    assert dec3.allowed is True
    assert dec3.status == "applied"
    assert units[0]["baseDamage"] == 160000
    assert units[0]["verification"]["videoCount"] == 2


def test_marks_same_day_contradiction_as_conflict() -> None:
    units = [copy.deepcopy(SAMPLE_UNIT)]
    same_day_candidate = _candidate(published_at="2026-12-01T18:30:00Z", video_id="vid_same_day")
    dec = evaluate_and_apply_fact(
        _fact(base_damage=120000, patch_change=None),
        same_day_candidate,
        units,
    )
    assert dec.allowed is False
    assert dec.status == "conflict"
    assert units[0]["verification"]["status"] == "conflict"
    assert dec.alert is not None and dec.alert.severity == "conflict"


def test_older_video_does_not_overwrite_newer_verified_data() -> None:
    units = [copy.deepcopy(SAMPLE_UNIT)]
    older_candidate = _candidate(published_at="2026-11-20T10:00:00Z", video_id="vid_old")
    dec = evaluate_and_apply_fact(_fact(base_damage=95000), older_candidate, units)
    assert dec.allowed is False
    assert dec.status == "skipped"
    assert units[0]["baseDamage"] == 100000


def test_parse_youtube_rss_filters_processed_and_keywords() -> None:
    sample_xml = """<?xml version="1.0" encoding="UTF-8"?>
    <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"
          xmlns:media="http://search.yahoo.com/mrss/"
          xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <yt:videoId>vid_done</yt:videoId>
        <title>Unique Enel Showcase Update 21.5</title>
        <published>2026-12-05T10:00:00+00:00</published>
        <media:group><media:description>Showcase</media:description></media:group>
      </entry>
      <entry>
        <yt:videoId>vid_irrelevant</yt:videoId>
        <title>Playing random obby with friends</title>
        <published>2026-12-05T11:00:00+00:00</published>
        <media:group><media:description>Just chilling</media:description></media:group>
      </entry>
      <entry>
        <yt:videoId>vid_new_meta</yt:videoId>
        <title>Update 21.5 Meta Tier List &amp; Unique Showcase</title>
        <published>2026-12-05T12:00:00+00:00</published>
        <media:group><media:description>Testing nerf and buff</media:description></media:group>
      </entry>
    </feed>
    """
    results = parse_youtube_rss(
        sample_xml,
        channel_name="AA Lab",
        channel_id="UC123",
        keywords=DEFAULT_KEYWORDS,
        processed_ids={"vid_done"},
    )
    assert len(results) == 1
    assert results[0].video_id == "vid_new_meta"
    assert "unique" in results[0].matched_keywords


def test_parse_value_sheet_csv() -> None:
    csv_sample = "Unit,Value,Demand\nSky God (Enel),1850,9/10\nInvalidRow,0,5\nElyssia,2400,10\n"
    rows = parse_value_sheet_csv(csv_sample)
    assert len(rows) == 2
    assert rows[0]["value"] == 1850.0
    assert rows[0]["demand"] == 9
    assert rows[1]["value"] == 2400.0
    assert rows[1]["demand"] == 10


def test_parse_real_aa_gviz_sheet_format() -> None:
    csv_sample = (
        '"DISCLAIMER: STATS WILL NOT INCREASE THE VALUE OF A UNIT Name High A Tier / A+","Value Units Valued 900+","Demand ","Supply ","Trend "\n'
        '"Millie / Mamy (SHINY)","1,625","5.5","6.5","Stable"\n'
        '"Mid A Tier / A","","","",""\n'
        '"Shadowgirl / Homura ","950","7","8.5","Unstable"\n'
    )
    rows = parse_value_sheet_csv(csv_sample)
    assert len(rows) == 2
    assert rows[0]["value"] == 1625.0
    assert rows[0]["demand"] == 5.5
    assert rows[0]["is_shiny"] is True
    assert rows[1]["value"] == 950.0
    assert rows[1]["demand"] == 7
    assert rows[1]["is_shiny"] is False

