#!/bin/sh
set -eu
cd "$(dirname "$0")"
uv venv --allow-existing --python 3.12
uv pip install -r requirements.txt
mkdir -p .models/omni
revision=5f8ae505a4872fdea051017b8d15ba35adefe353
for file in config.json generation_config.json processor_config.json tokenizer_config.json tokenizer.json chat_template.jinja model.safetensors; do
  if [ ! -s ".models/omni/$file" ]; then
    curl -fL --retry 2 "https://huggingface.co/hf-audio/omniasr-llm-300m-v2/resolve/$revision/$file" -o ".models/omni/$file.part"
    mv ".models/omni/$file.part" ".models/omni/$file"
  fi
done
if [ "${1:-}" = "--ollama" ]; then
  ollama show llama3.2 >/dev/null 2>&1 || ollama pull llama3.2
fi
