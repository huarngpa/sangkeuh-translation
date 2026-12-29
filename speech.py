"""One local Omnilingual checkpoint shared by the two decoding settings."""
import os
from functools import lru_cache
from pathlib import Path

MODELS = Path(".models")
ENGINES = ("omni", "auto")


@lru_cache(maxsize=1)
def load_asr():
    import torch
    from transformers import AutoProcessor, OmniASRForConditionalGeneration

    path = MODELS / "omni"
    gpu = torch.backends.mps.is_available() and os.getenv("ASR_DEVICE", "auto") != "cpu"
    processor = AutoProcessor.from_pretrained(path, local_files_only=True)
    model = OmniASRForConditionalGeneration.from_pretrained(
        path, dtype=torch.float16 if gpu else torch.float32, local_files_only=True,
        use_safetensors=True).eval()
    if gpu:
        try:
            model.to("mps")
        except RuntimeError:
            model.cpu().float()
    return processor, model


def decode(engine, processor, model, samples):
    language = "cfm_Latn" if engine == "omni" else None
    batch = processor.apply_transcription_request(audio=samples, language=language)
    batch.to(model.device, dtype=model.dtype)
    ids = model.generate(**batch, do_sample=False, max_new_tokens=192)
    prediction = ids[:, batch["input_ids"].shape[1]:].cpu()
    return processor.decode(prediction, skip_special_tokens=True)[0].strip()


def recognize(data, engine, metrics=None):
    import numpy as np
    import torch

    if engine not in ENGINES:
        raise ValueError("Unknown recognition setting")
    cold = not load_asr.cache_info().currsize
    processor, model = load_asr()
    if metrics is not None:
        metrics.update(cold=cold, device=model.device.type)
    samples = np.frombuffer(data, dtype="<i2").astype("float32") / 32768
    with torch.inference_mode():
        try:
            return decode(engine, processor, model, samples)
        except (RuntimeError, NotImplementedError):
            if model.device.type != "mps":
                raise
            model.cpu().float()
            if metrics is not None:
                metrics["device"] = "cpu"
            return decode(engine, processor, model, samples)
