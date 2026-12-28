import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

import diagnostics
from test_app import client, headers


class DiagnosticTests(unittest.TestCase):
    def test_trace_and_redaction(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(diagnostics, "ROOT", Path(folder)), \
                patch("app.provider", "ollama"), patch("app.translator") as adapter:
            tag = "0123456789abcdef"
            h = {**headers, "X-Trace": tag}
            event = dict(event="pause", captured_ms=1000, elapsed_ms=1100, peak_db=-17)
            self.assertEqual(client.post("/diagnostics", headers=h, json=event).status_code, 204)
            self.assertEqual(client.post("/diagnostics", headers=h, json={**event, "text":"private"}).status_code, 422)
            with patch("app.recognize", return_value="private"):
                client.post("/speech", headers=h, content=bytes(32000))
            adapter.translate = AsyncMock(return_value="secret")
            client.post("/translate", headers=h, json={"text":"private"})
            raw = (Path(folder) / "ollama.jsonl").read_text()
            rows = [json.loads(line) for line in raw.splitlines()]
            self.assertEqual([r["stage"] for r in rows], ["browser", "speech", "translate"])
            self.assertEqual({r["trace"] for r in rows}, {tag})
            self.assertEqual(rows[1]["audio_ms"], 1000)
            self.assertNotIn("private", raw)
            self.assertNotIn("secret", raw)
            diagnostics.writer("ollama", Path(folder)).handlers[0].close()
