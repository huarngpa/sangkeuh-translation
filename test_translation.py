import json
import os
import unittest
import tempfile
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

import httpx

import translation as tr
from test_app import client, headers


class ProviderTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        prevent_writes = patch("diagnostics.event")
        prevent_writes.start()
        self.addCleanup(prevent_writes.stop)

    async def test_contract(self):
        cases = [
            ("openai", {"status": "completed", "output": [{"type": "reasoning"},
                {"type": "message", "content": [{"type": "output_text", "text": "Hello"}]}]}),
            ("gemini", {"candidates": [{"finishReason": "STOP", "content": {"parts": [
                {"thought": True, "text": "internal"}, {"text": "Hello"}]}}]}),
            ("ollama", {"response": "Hello"}),
        ]
        with patch.dict(os.environ, OPENAI_API_KEY="test", GEMINI_API_KEY="test"):
            for name, response in cases:
                adapter = tr.build(name)
                adapter.post = AsyncMock(return_value=response)
                self.assertEqual(await tr.translate(adapter, "source"), "Hello")

    async def test_openai_reasoning(self):
        adapter = tr.build("openai")
        adapter.post = AsyncMock(return_value={"status": "incomplete"})
        with patch.dict(os.environ, OPENAI_API_KEY="test", OPENAI_REASONING="low"), self.assertRaises(tr.NoTranslation):
            await tr.translate(adapter, "source")
        payload = adapter.post.await_args.args[1]
        self.assertEqual(payload["reasoning"]["effort"], "low")
        self.assertEqual(payload["max_output_tokens"], 2048)
        self.assertFalse(payload["store"])

    async def test_bedrock(self):
        adapter = tr.build("bedrock", "example")
        runtime = Mock()
        runtime.converse.return_value = {"stopReason": "end_turn", "output": {
            "message": {"content": [{"reasoningContent": {}}, {"text": "Hello"}]}}}
        adapter.client = lambda: runtime
        self.assertEqual(await tr.translate(adapter, "source"), "Hello")
        self.assertEqual(runtime.converse.call_args.kwargs["modelId"], "example")
        runtime.converse.return_value["stopReason"] = "max_tokens"
        with self.assertRaises(tr.NoTranslation):
            await tr.translate(adapter, "source")

    def test_private_key_file(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, OPENAI_API_KEY=""):
            path = Path(folder) / "key"
            path.write_text("test-value\n")
            with patch.object(tr, "OPENAI_KEY_FILE", path):
                path.chmod(0o600)
                self.assertEqual(tr.key("OPENAI_API_KEY"), "test-value")
                path.chmod(0o644)
                with self.assertRaises(tr.TranslationError):
                    tr.key("OPENAI_API_KEY")

    @patch.object(tr, "OPENAI_KEY_FILE", Path("/nonexistent/sangkeuh-test-key"))
    async def test_missing_key_no_network(self):
        with patch.dict(os.environ, OPENAI_API_KEY=""), patch.object(tr.OpenAI, "post") as post:
            with self.assertRaises(tr.TranslationError):
                await tr.translate(tr.build("openai"), "source")
            post.assert_not_called()

    async def test_english_passthrough_requires_explicit_marker(self):
        adapter = Mock(translate=AsyncMock(return_value="ENGLISH_ONLY"))
        text = "Turn on microphone two."
        self.assertEqual(await tr.translate(adapter, text, ["prior"]), text)

    async def test_reject_unusable(self):
        for draft in ["", "UNKNOWN", "source", "I don't know.", "a"*401]:
            with self.assertRaises(tr.NoTranslation):
                await tr.translate(Mock(translate=AsyncMock(return_value=draft)), "source")

    def test_no_silent_switch(self):
        with patch("app.provider", "bedrock"), patch("app.translator") as adapter:
            response = client.post("/translate", headers=headers, json={"text": "source"})
            self.assertEqual(response.status_code, 409)
            adapter.translate.assert_not_called()

    def test_api_failure_is_private(self):
        with patch("app.provider", "ollama"), patch("app.translator") as adapter:
            adapter.translate = AsyncMock(side_effect=httpx.ConnectError("sensitive data"))
            response = client.post("/translate", headers=headers, json={"text": "source"})
            self.assertEqual(response.status_code, 503)
            self.assertNotIn("sensitive", response.text)
            adapter.translate.assert_awaited_once()

    def test_bounded_context(self):
        with patch("app.provider", "ollama"), patch("app.translator") as adapter:
            adapter.translate = AsyncMock(return_value="English")
            body = {"text":"new", "context":["one","two","three","four","five"]}
            response = client.post("/translate", headers=headers, json=body)
            self.assertEqual(response.json(), {"text":"English"})
            self.assertEqual(json.loads(adapter.translate.await_args.args[0]),
                             {"previous_falam":body["context"], "current_falam":"new"})
            body["following"] = "later"
            client.post("/translate", headers=headers, json=body)
            self.assertEqual(json.loads(adapter.translate.await_args.args[0])["following_falam"], "later")
            adapter.translate.reset_mock()
            body["context"].append("six")
            self.assertEqual(client.post("/translate", headers=headers, json=body).status_code, 422)
            adapter.translate.assert_not_awaited()

    def test_remote_contract(self):
        with patch("app.provider", "bedrock"), patch("app.translator") as adapter:
            adapter.translate = AsyncMock(return_value="English")
            info = client.get("/translation-info").json()
            self.assertEqual(info, {"provider": "bedrock", "remote": True, "context_limit": 5})
            response = client.post("/translate", headers={**headers, "X-Provider": "bedrock"},
                                   json={"text": "source"})
            self.assertEqual(response.json(), {"text": "English"})
