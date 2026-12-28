"""Local, bounded diagnostics. No request bodies, headers, exception messages or transcripts."""
import json
import logging
from datetime import datetime, timezone
from functools import lru_cache
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ROOT = Path.home() / ".local" / "state" / "sangkeuh-translation"


class CaptureEvent(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    event: Literal["start", "listening", "pause", "limit", "manual", "no_signal",
                   "permission_denied", "mic_error", "mic_timeout", "disconnected",
                   "no_words", "ready", "request_failed", "timeout", "cancelled", "stopped",
                   "audio_drop", "translation_drop", "heartbeat", "suspended"]
    segment: int = Field(default=0, ge=0, le=999999999)
    pending: int = Field(default=0, ge=0, le=100)
    elapsed_ms: int = Field(ge=0, le=604800000)
    captured_ms: int = Field(ge=0, le=10000)
    peak_db: int = Field(ge=-100, le=0)


@lru_cache(maxsize=4)
def writer(provider, root):
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = root / f"{provider}.jsonl"
    path.touch(mode=0o600, exist_ok=True)
    handler = RotatingFileHandler(path, maxBytes=1_000_000, backupCount=2, encoding="utf-8")
    logger = logging.Logger("studio.events")
    logger.addHandler(handler)
    return logger


def event(provider, trace, stage, **fields):
    row = dict(time=datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
               provider=provider, trace=trace, stage=stage, **fields)
    try:
        writer(provider, ROOT).info(json.dumps(row, separators=(",", ":")))
    except OSError:
        logging.warning("Local diagnostics unavailable")
