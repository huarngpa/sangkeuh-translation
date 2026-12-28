"""Local speech adapters. Both accept identical mono 16 kHz PCM16 samples."""
import os
import gc
from pathlib import Path

MODELS = Path(".models")
ENGINES = ("omni", "mms")


# Accessed only under the server's speech lock.
_loaded = {}


def load_asr(engine, comparing=False):
    import torch

    if not comparing and any(name != engine for name in _loaded):
        for name in tuple(_loaded):
            if name != engine:
                del _loaded[name]
        gc.collect()
        if torch.backends.mps.is_available():
            torch.mps.empty_cache()
    if engine not in _loaded:
        _loaded[engine] = _load(engine)
    return _loaded[engine]


def _load(engine):
    import torch
    from transformers import AutoProcessor, OmniASRForConditionalGeneration, Wav2Vec2ForCTC, Wav2Vec2Processor

    gpu = torch.backends.mps.is_available() and os.getenv("ASR_DEVICE", "auto") != "cpu"
    options = dict(local_files_only=True, use_safetensors=True)
    if engine == "omni":
        path = MODELS / "omni"
        processor = AutoProcessor.from_pretrained(path, local_files_only=True)
        model = OmniASRForConditionalGeneration.from_pretrained(
            path, dtype=torch.float16 if gpu else torch.float32, **options)
    elif engine == "mms":
        processor = Wav2Vec2Processor.from_pretrained(str(MODELS), target_lang="cfm", local_files_only=True)
        model = Wav2Vec2ForCTC.from_pretrained(
            str(MODELS), dtype=torch.float16 if gpu else torch.float32, **options)
        model.load_adapter("cfm", **options)
    else:
        raise ValueError("Unknown local speech model")
    model.eval()
    if gpu:
        try:
            model.to("mps")
        except RuntimeError:
            model.cpu().float()
    return processor, model


def decode(engine, processor, model, samples):
    if engine == "omni":
        batch = processor.apply_transcription_request(audio=samples, language="cfm_Latn")
        batch.to(model.device, dtype=model.dtype)
        ids = model.generate(**batch, do_sample=False, max_new_tokens=192)
        prediction = ids[:, batch["input_ids"].shape[1]:].cpu()
        return processor.decode(prediction, skip_special_tokens=True)[0].strip()
    batch = processor(samples, sampling_rate=16000, return_tensors="pt")
    prediction = model(**batch.to(model.device, dtype=model.dtype)).logits.argmax(-1).cpu()
    return processor.batch_decode(prediction)[0].strip()


def recognize(data, engine, comparing=False, metrics=None):
    import numpy as np
    import torch

    cold = engine not in _loaded
    processor, model = load_asr(engine, comparing)
    if metrics is not None:
        metrics.update(cold=cold, device=model.device.type, comparing=comparing)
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
