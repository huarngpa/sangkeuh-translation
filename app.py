import asyncio
from functools import lru_cache
from pathlib import Path
from time import monotonic

import os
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
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Frame-Options"] = "DENY"
    return response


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
    from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor

    processor = Wav2Vec2Processor.from_pretrained(str(models), target_lang="cfm", local_files_only=True)
    model = Wav2Vec2ForCTC.from_pretrained(
        str(models), target_lang="cfm", ignore_mismatched_sizes=True,
        local_files_only=True, use_safetensors=True,
    ).eval()
    return processor, model


def recognize(data):
    import numpy as np
    import torch

    processor, model = load_asr()
    samples = np.frombuffer(data, dtype="<i2").astype("float32") / 32768
    inputs = processor(samples, sampling_rate=16000, return_tensors="pt")
    with torch.inference_mode():
        tokens = model(**inputs).logits.argmax(-1)
    return processor.batch_decode(tokens)[0].strip()


@app.post("/speech")
async def speech(request: Request):
    if speech_lock.locked():
        raise HTTPException(429, "Recognizer busy. Try again.")
    data = await request.body()
    if not 6400 <= len(data) <= 320000 or len(data) % 2:
        raise HTTPException(400, "Use 0.2 to 10 seconds of audio.")
    async with speech_lock:
        try:
            return {"text": await asyncio.to_thread(recognize, data)}
        except Exception:
            raise HTTPException(503, "Speech model unavailable. Check the MMS download.") from None


provider = os.getenv("TRANSLATION_PROVIDER", "ollama").strip().lower()
translator = translation.build(provider, os.getenv("TRANSLATION_MODEL"))


@app.get("/translation-info")
def translation_info():
    return {"provider": provider, "remote": provider != "ollama"}


@app.post("/translate")
async def translate(line: Line, request: Request):
    if request.headers.get("x-provider", "ollama") != provider:
        raise HTTPException(409, "Translation provider changed. Reload before retrying.")
    try:
        return {"text": await translation.translate(translator, line.text)}
    except translation.NoTranslation as exc:
        raise HTTPException(422, str(exc)) from None
    except translation.TranslationError as exc:
        raise HTTPException(503, str(exc)) from None
