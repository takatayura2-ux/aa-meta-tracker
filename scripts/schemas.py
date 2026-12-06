from __future__ import annotations

import re
from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator


TIMESTAMP_RE = re.compile(r"^\d{1,2}:\d{2}$")


def parse_timestamp_seconds(ts: str) -> int:
    """Convert 'MM:SS' string into integer seconds."""
    parts = ts.split(":")
    if len(parts) != 2:
        return 0
    return int(parts[0]) * 60 + int(parts[1])


class ExtractedUnitFact(BaseModel):
    """Single unit observation extracted by the Skeptic Agent from a YouTube video."""

    unit_id: Optional[str] = Field(
        default=None,
        description="Existing unit id from units.json if matched, else slugified name.",
    )
    unit_name: str = Field(..., min_length=1, description="Exact unit name shown in game UI.")
    element: str = Field(..., min_length=1, description="Unit element (Dark, Storm, Fire, Aqua, Ice, Nature, Light, Physical).")
    damage_type: Literal["Physical", "Magic", "True"] = Field(
        default="Magic", description="Physical, Magic, or True damage."
    )
    placement_type: Optional[Literal["Ground", "Hill", "Hybrid"]] = None
    hits_soaring: Optional[bool] = None

    base_damage: float = Field(..., description="Observed unit damage in UI.")
    base_spa: float = Field(..., description="Observed SPA in seconds in UI.")
    base_range: Optional[float] = Field(default=None, description="Observed Range in UI.")
    placement_limit: Optional[int] = Field(default=None, ge=1, le=10)
    fixed_spa: Optional[bool] = Field(
        default=None, description="True if video proves SPA does not scale with Unique/traits."
    )

    is_raw_unbuffed_stat: bool = Field(
        ...,
        description="True ONLY if the UI numbers were recorded WITHOUT buffs, relics, Unique, or Limit Break inflated stats.",
    )
    measurement_conditions: str = Field(
        ...,
        min_length=5,
        description="Exact test conditions visible on screen (e.g. 'Max upgrade, No Trait, No Buffs, Relics off, Lvl 100').",
    )

    dot_type: Optional[Literal["None", "Bleed", "Burn", "Poison", "BlackFlames"]] = None
    dot_multiplier: Optional[float] = Field(default=None, ge=0.0)
    dot_duration_sec: Optional[float] = Field(default=None, ge=0.0)

    hidden_mechanics: list[str] = Field(default_factory=list)
    weaknesses: list[str] = Field(default_factory=list)

    patch_change: Optional[Literal["nerf", "buff", "rework"]] = Field(
        default=None,
        description="Set ONLY if the video explicitly proves an official patch nerf, buff, or rework.",
    )
    timestamp: str = Field(
        ...,
        description="Video timestamp in MM:SS format where the stat/mechanic is clearly shown on screen.",
    )
    confidence: float = Field(..., ge=0.0, le=1.0, description="Confidence score 0.0 to 1.0.")
    reasoning: str = Field(
        ...,
        min_length=10,
        description="Short logical justification why this observation is factual and not clickbait.",
    )

    @field_validator("timestamp")
    @classmethod
    def validate_timestamp(cls, value: str) -> str:
        cleaned = value.strip()
        if not TIMESTAMP_RE.match(cleaned):
            raise ValueError(f"timestamp must match MM:SS format, got '{value}'")
        mins, secs = cleaned.split(":")
        if int(secs) >= 60:
            raise ValueError(f"seconds in timestamp must be < 60, got '{value}'")
        return f"{int(mins):02d}:{int(secs):02d}"


class SkepticVideoAnalysis(BaseModel):
    """Strict structured JSON schema returned by Gemini Skeptic Agent."""

    video_id: str
    video_url: str
    video_summary: str = Field(..., min_length=10)
    clickbait_detected: bool = False
    extracted_facts: list[ExtractedUnitFact] = Field(default_factory=list)


class VideoCandidate(BaseModel):
    video_id: str
    title: str
    channel: str
    channel_id: str
    url: str
    published_at: str
    matched_keywords: list[str] = Field(default_factory=list)


class AlertModel(BaseModel):
    id: str
    createdAt: str
    severity: Literal["info", "warning", "blocked", "conflict"]
    category: Literal["guardrail", "conflict", "value_spike", "patch_update"]
    unitId: Optional[str] = None
    unitName: Optional[str] = None
    sourceUrl: Optional[str] = None
    title: str
    details: str
    reasoning: Optional[str] = None
    resolved: bool = False


class ProcessedVideoModel(BaseModel):
    videoId: str
    title: str
    channel: str
    channelId: str
    url: str
    publishedAt: str
    processedAt: str
    status: Literal["applied", "no_changes", "blocked", "conflict"]
    unitsTouched: list[str] = Field(default_factory=list)
    summary: str
    changes: list[str] = Field(default_factory=list)


class GuardrailDecision(BaseModel):
    allowed: bool
    status: Literal["applied", "blocked", "conflict", "skipped"]
    reason: str
    alert: Optional[AlertModel] = None
    changes: list[str] = Field(default_factory=list)
