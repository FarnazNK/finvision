#!/usr/bin/env bash
set -euo pipefail
python -m pip install 'llama-cpp-python==0.3.16' --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu
mkdir -p "$HOME/.cache/finvision-factory"
curl --fail --location --retry 3 --max-time 600 \
  https://huggingface.co/Qwen/Qwen2.5-Coder-3B-Instruct-GGUF/resolve/main/qwen2.5-coder-3b-instruct-q4_k_m.gguf \
  -o "$HOME/.cache/finvision-factory/model.gguf"
