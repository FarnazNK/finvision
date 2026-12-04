"""Local CPU inference via llama.cpp Python bindings; no inference API."""
import json
from pathlib import Path
from threading import Lock

MODEL_PATH = Path.home() / ".cache" / "finvision-factory" / "model.gguf"
_LOCK = Lock()
_MODEL = None


def infer(system, payload, budget, json_output=True):
    global _MODEL
    with _LOCK:
        if _MODEL is None:
            from llama_cpp import Llama
            if not MODEL_PATH.is_file():
                raise RuntimeError("Local model not installed; run factory setup")
            _MODEL = Llama(model_path=str(MODEL_PATH), n_ctx=16384,
                           n_threads=4, n_batch=256, verbose=False)
        options = {"response_format": {"type": "json_object"}} if json_output else {}
        result = _MODEL.create_chat_completion(
            messages=[{"role": "system", "content": system},
                      {"role": "user", "content": json.dumps(payload)}],
            max_tokens=budget, temperature=0.1, **options)
        choice = result["choices"][0]
        if choice["finish_reason"] != "stop":
            raise RuntimeError("Local model response incomplete")
        usage = result.get("usage", {})
        return choice["message"]["content"], {
            "input_tokens": usage.get("prompt_tokens", 0),
            "output_tokens": usage.get("completion_tokens", 0)}
