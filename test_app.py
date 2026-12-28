import unittest
from unittest.mock import patch, ANY

from fastapi.testclient import TestClient

from app import app

client = TestClient(app)
headers = {"origin": "http://testserver", "x-studio": "1"}


class StudioTests(unittest.TestCase):
    def setUp(self):
        prevent_writes = patch("diagnostics.event")
        prevent_writes.start()
        self.addCleanup(prevent_writes.stop)

    def test_publish_clear_expire(self):
        with patch("app.monotonic", return_value=10) as clock:
            def send(text):
                return client.post("/caption", headers=headers, json={"text": text}).json()["text"]

            self.assertEqual(send("Hello"), "Hello")
            self.assertEqual(client.get("/caption").json()["text"], "Hello")
            self.assertEqual(send(""), "")
            self.assertEqual(client.get("/caption").json()["text"], "")
            send("Again")
            clock.return_value = 21
            self.assertEqual(client.get("/caption").json()["text"], "")

    def test_reject_foreign_origin(self):
        res = client.post("/caption", headers={**headers, "origin": "https://example.org"}, json={"text":"Hi"})
        self.assertEqual(res.status_code, 403)

    def test_comparison_reuses_models_and_releases_unused_engine(self):
        import speech
        import sys
        from unittest.mock import Mock
        with patch.dict(sys.modules, torch=Mock()), patch.object(speech, "_loaded", {}), \
                patch.object(speech, "_load", side_effect=lambda name: object()) as loader:
            primary = speech.load_asr("omni", True)
            speech.load_asr("mms", True)
            self.assertEqual(len(speech._loaded), 2)
            self.assertIs(speech.load_asr("omni"), primary)
            self.assertEqual(list(speech._loaded), ["omni"])
            self.assertEqual(loader.call_count, 2)

    def test_audio_bounds(self):
        for size in (0, 6401, 320002):
            self.assertEqual(client.post("/speech", headers=headers, content=bytes(size)).status_code, 400)

    def test_select_local_recognizer(self):
        data = bytes(16000)
        with patch("app.recognize", return_value="text") as run:
            client.post("/speech", headers=headers, content=data)
            run.assert_called_once_with(data, "omni", False, ANY)
            client.post("/speech", headers={**headers, "X-Recognizer":"mms"}, content=data)
            run.assert_called_with(data, "mms", False, ANY)
            result = client.post("/speech", headers={**headers, "X-Recognizer":"remote"}, content=data)
            self.assertEqual(result.status_code, 400)
            self.assertEqual(run.call_count, 2)

    def test_recognition_stays_private(self):
        client.post("/caption", headers=headers, json={"text":""})
        with patch("app.recognize", return_value="private"):
            res = client.post("/speech", headers=headers, content=bytes(32000))
            self.assertEqual(res.json()["text"], "private")
            self.assertEqual(client.get("/caption").json()["text"], "")
