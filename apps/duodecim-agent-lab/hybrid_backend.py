"""Private HTTP client for one authenticated loopback Hybrid instance."""

import json
from pathlib import Path
import re
from urllib.error import HTTPError
from urllib.request import Request

from experiment import HTTP, MODEL


CATALOG = "/v1/models"
CHAT = "/v1/chat/completions"
EMBEDDINGS = "/v1/embeddings"
MAX_RESPONSE = 512 * 1024


def valid_token(value):
    return isinstance(value, str) and bool(re.fullmatch(r"[A-Za-z0-9_-]{32,128}", value))


class HybridBackend:
    def __init__(self, port, token):
        if type(port) is not int or not 1024 <= port <= 65535 or not valid_token(token):
            raise ValueError("Invalid Hybrid port or private credential")
        self.origin = f"http://127.0.0.1:{port}"
        self._token = token

    def _open(self, path, payload, authenticated):
        if path not in (CATALOG, CHAT, EMBEDDINGS):
            raise ValueError("Unexpected local backend route")
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        headers = {"Accept": "application/json"}
        if data is not None:
            headers["Content-Type"] = "application/json"
        if authenticated:
            headers["Authorization"] = "Bearer " + self._token
        return HTTP.open(Request(self.origin + path, data, headers), timeout=15)

    def open(self, path, payload=None):
        return self._open(path, payload, True)

    def request(self, path, payload=None):
        with self.open(path, payload) as response:
            data = response.read(MAX_RESPONSE + 1)
            if len(data) > MAX_RESPONSE:
                raise ValueError("Local backend response limit exceeded")
            return response.status, json.loads(data)

    def require_protected_routes(self):
        probes = (
            (CHAT, {"model": MODEL, "messages": [{"role": "user", "content": "OK"}],
                    "max_tokens": 1}),
            (EMBEDDINGS, {"input": "Local authentication check"}),
        )
        for path, body in probes:
            try:
                with self._open(path, body, False):
                    pass
            except HTTPError as error:
                status = error.code
                error.close()
                if status == 401:
                    continue
            raise ValueError("Hybrid inference endpoint did not require authentication")

    def ready(self):
        self.require_protected_routes()
        _, catalog = self.request(CATALOG)
        models = [entry["id"] for entry in catalog["data"] if Path(entry["id"]).name == MODEL]
        if len(models) != 1:
            raise ValueError("Unexpected Hybrid catalog")
        _, response = self.request(EMBEDDINGS, {"input": "Hybrid readiness"})
        vector = response["data"][0]["embedding"]
        if not isinstance(vector, list) or len(vector) != 1024:
            raise ValueError("Hybrid embeddings are unavailable")
        return models[0]
