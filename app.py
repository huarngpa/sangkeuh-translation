import asyncio
import os
import re
import secrets
from functools import lru_cache
from pathlib import Path
from time import monotonic
from typing import Annotated

import diagnostics
import translation
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"])
app.mount("/web", StaticFiles(directory="web"))
models = Path(".models")
speech_lock = asyncio.Lock()
caption = ""
expires = 0.0


@app.middleware("http")
async def local(request: Request, call_next):
    if request.method != "GET" and (
        request.headers.get("origin") != str(request.base_url).rstrip("/")
        or request.headers.get("x-studio") != "1"
    ):
        return Response(status_code=403)
    stage = request.url.path
    if request.method == "POST" and stage in ("/speech", "/translate", "/diagnostics"):
        trace = request.headers.get("x-trace", "")
        if not re.fullmatch("[a-f0-9]{16}", trace):
            trace = secrets.token_hex(8)
        request.state.trace = trace
        request.state.metrics = {}
        seq = request.headers.get("x-segment", "")
        if re.fullmatch("[0-9]{1,9}", seq):
            request.state.metrics["segment"] = int(seq)
        started = monotonic()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["X-Trace"] = trace
        finally:
            if stage != "/diagnostics":
                diagnostics.event(provider, trace, stage[1:], status=status,
                                  ms=round((monotonic()-started)*1000), **request.state.metrics)
    else:
        response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Frame-Options"] = "DENY"
    return response


@app.post("/diagnostics", status_code=204)
async def capture(event: diagnostics.CaptureEvent, request: Request):
    diagnostics.event(provider, request.state.trace, "browser", **event.model_dump())


@app.get("/")
def operator():
    return FileResponse("web/index.html")


@app.get("/display")
def display():
    return FileResponse("web/display.html")


class Line(BaseModel):
    text: str = Field(max_length=180)


@app.post("/caption")
async def publish(line: Line):
    global caption, expires
    caption = line.text.strip()
    expires = monotonic() + 10
    return snapshot()


@app.get("/caption")
def snapshot():
    remaining = max(0, expires - monotonic())
    return {"text": caption if remaining else "", "remaining": remaining}


@lru_cache(maxsize=1)
def load_asr():
    import torch
    from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor

    processor = Wav2Vec2Processor.from_pretrained(str(models), target_lang="cfm", local_files_only=True)
    model = Wav2Vec2ForCTC.from_pretrained(
        str(models), local_files_only=True, use_safetensors=True,
    )
    model.load_adapter("cfm", local_files_only=True, use_safetensors=True)
    model.eval()
    if torch.backends.mps.is_available() and os.getenv("ASR_DEVICE", "auto") != "cpu":
        try:
            model.to("mps")
        except RuntimeError:
            model.cpu()
    return processor, model


def recognize(data):
    import numpy as np
    import torch

    processor, model = load_asr()
    samples = np.frombuffer(data, dtype="<i2").astype("float32") / 32768
    inputs = processor(samples, sampling_rate=16000, return_tensors="pt")
    with torch.inference_mode():
        try:
            tokens = model(**inputs.to(model.device)).logits.argmax(-1).cpu()
        except (RuntimeError, NotImplementedError):
            if model.device.type != "mps":
                raise
            model.cpu()
            tokens = model(**inputs.to("cpu")).logits.argmax(-1)
    return processor.batch_decode(tokens)[0].strip()


@app.post("/speech")
async def speech(request: Request):
    metrics = request.state.metrics
    if speech_lock.locked():
        metrics["reason"] = "busy"
        raise HTTPException(429, "Recognizer busy. Try again.")
    data = await request.body()
    metrics["audio_ms"] = round(len(data)/32)
    if not 6400 <= len(data) <= 320000 or len(data) % 2:
        raise HTTPException(400, "Use 0.2 to 10 seconds of audio.")
    async with speech_lock:
        try:
            metrics["cold"] = not load_asr.cache_info().currsize
            text = await asyncio.to_thread(recognize, data)
            if load_asr.cache_info().currsize:
                metrics["device"] = load_asr()[1].device.type
            metrics["chars"] = len(text)
            if not text:
                metrics["reason"] = "no_words"
            return {"text": text}
        except Exception as exc:
            metrics["reason"] = type(exc).__name__
            raise HTTPException(503, "Speech model unavailable. Check the MMS download.") from None


provider = os.getenv("TRANSLATION_PROVIDER", "ollama").strip().lower()
translator = translation.build(provider, os.getenv("TRANSLATION_MODEL"))


@app.get("/translation-info")
def translation_info():
    return {"provider": provider, "remote": provider != "ollama", "context_limit": 5}


class TranslationLine(BaseModel):
    text: str = Field(max_length=400)
    context: list[Annotated[str, Field(max_length=400)]] = Field(default_factory=list, max_length=5)
    following: str = Field(default="", max_length=400)


@app.post("/translate")
async def translate(line: TranslationLine, request: Request):
    metrics = request.state.metrics
    metrics["context_lines"] = len(line.context)
    metrics["following"] = bool(line.following)
    metrics["input_chars"] = len(line.text)
    if request.headers.get("x-provider", "ollama") != provider:
        metrics["reason"] = "provider_changed"
        raise HTTPException(409, "Translation provider changed. Reload before retrying.")
    try:
        text = await translation.translate(translator, line.text, line.context, line.following)
        metrics["output_chars"] = len(text)
        return {"text": text}
    except translation.NoTranslation as exc:
        metrics["reason"] = exc.reason
        raise HTTPException(422, str(exc)) from None
    except translation.TranslationError as exc:
        metrics["reason"] = exc.reason
        raise HTTPException(503, str(exc)) from None
