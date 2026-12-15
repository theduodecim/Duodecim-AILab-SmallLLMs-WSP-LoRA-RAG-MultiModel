import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock
import threading
import urllib.request
from urllib.error import HTTPError
from http.server import HTTPServer

from web import Runtime, make_handler
from safe_tools import Workspace

class WebTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.w = Workspace(Path(self.tmp.name).resolve() / "workspace")
        self.agent = Mock(return_value=({"tool":"create_file","path":"hello.txt","content":"Hola"}, {"tps":260}))
        self.chat = Mock(return_value=("Hola", {"tps":250}))
        self.r = Runtime(self.w, 8097, self.agent, self.chat)

    def test_confirm_exact_once(self):
        d = self.r.message({"mode":"agent","prompt":"crear"})
        self.assertEqual(d["status"],"pending")
        self.assertFalse((self.w.root/"hello.txt").exists())
        with self.assertRaises(ValueError):
            self.r.confirm({"id":"fake","approve":True})
        self.r.confirm({"id":d["id"],"approve":True})
        self.assertEqual(self.w.read_file("hello.txt"),"Hola")
        with self.assertRaises(ValueError):
            self.r.confirm({"id":d["id"],"approve":True})
        self.agent.assert_called_once()

    def test_cancel(self):
        d = self.r.message({"mode":"agent","prompt":"crear"})
        self.r.confirm({"id":d["id"],"approve":False})
        self.assertFalse((self.w.root/"hello.txt").exists())

    def test_chat_no_tools(self):
        d = self.r.message({"mode":"chat","prompt":"crear"})
        self.assertEqual(d["result"],"Hola")
        self.agent.assert_not_called()
        self.chat.assert_called_once()
        self.assertIsNone(self.r.pending)

    def test_invalid_action_and_calc(self):
        self.agent.return_value = ({"tool":"create_file","path":"../a.txt","content":"x"}, {})
        with self.assertRaises(ValueError):
            self.r.message({"mode":"agent","prompt":"crear"})
        self.assertIsNone(self.r.pending)
        self.agent.reset_mock()
        self.assertEqual(self.r.message({"mode":"agent","prompt":"1+1"})["result"],"2")
        self.agent.assert_not_called()

    def test_expiry_and_pending(self):
        d = self.r.message({"mode":"agent","prompt":"crear"})
        with self.assertRaises(ValueError):
            self.r.message({"mode":"agent","prompt":"otro"})
        self.r.pending["expires"] = 0
        with self.assertRaises(ValueError):
            self.r.confirm({"id":d["id"],"approve":True})

    def test_http_origin_token_and_confirm(self):
        # Set actual ephemeral port before creating handler.
        server = HTTPServer(("127.0.0.1", 0), make_handler(self.r, 0, "secret"))
        self.addCleanup(server.server_close)
        port = server.server_port
        server.RequestHandlerClass = make_handler(self.r, port, "secret")
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(worker.join, 2)
        self.addCleanup(server.shutdown)
        base = f"http://127.0.0.1:{port}"
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        def post(path, data, origin=base, token="secret"):
            req = urllib.request.Request(base+path, data=json.dumps(data).encode(),
                 headers={"Origin":origin,"X-Nano-CSRF":token,"Content-Type":"application/json"})
            with opener.open(req, timeout=5) as res:
                return json.load(res)
        for origin, token in [("http://evil.test","secret"),(base,"wrong")]:
            with self.assertRaises(HTTPError) as e:
                post("/api/message",{"mode":"agent","prompt":"crear"},origin,token)
            self.assertEqual(e.exception.code,403)
        self.agent.assert_not_called()
        d = post("/api/message",{"mode":"agent","prompt":"crear"})
        self.assertFalse((self.w.root/"hello.txt").exists())
        self.assertEqual(post("/api/confirm",{"id":d["id"],"approve":True})["status"],"executed")
        self.assertEqual(self.w.read_file("hello.txt"),"Hola")

if __name__ == "__main__":
    unittest.main()
