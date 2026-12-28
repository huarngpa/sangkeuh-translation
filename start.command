#!/bin/sh
set -eu
cd "$(dirname "$0")"
echo "Open http://127.0.0.1:8765/ in Chrome. Press Control-C here to stop."
exec .venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8765 --no-access-log
