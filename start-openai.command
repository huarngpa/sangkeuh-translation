#!/bin/sh
set -eu
cd "$(dirname "$0")"
echo "Open http://127.0.0.1:8766/ in Chrome. Audio stays local. Falam text goes to OpenAI and incurs API charges."
export TRANSLATION_PROVIDER=openai
export TRANSLATION_MODEL=gpt-5.4
exec .venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8766 --no-access-log
