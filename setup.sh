#!/bin/sh
set -eu
cd "$(dirname "$0")"
uv venv --allow-existing --python 3.12
uv pip install -r requirements.txt
mkdir -p .models
for file in config.json preprocessor_config.json tokenizer_config.json special_tokens_map.json vocab.json adapter.cfm.safetensors model.safetensors; do
  if [ ! -s ".models/$file" ]; then
    curl -fL --retry 2 "https://huggingface.co/facebook/mms-1b-all/resolve/main/$file" -o ".models/$file.part"
    mv ".models/$file.part" ".models/$file"
  fi
done
ollama show llama3.2 >/dev/null 2>&1 || ollama pull llama3.2
