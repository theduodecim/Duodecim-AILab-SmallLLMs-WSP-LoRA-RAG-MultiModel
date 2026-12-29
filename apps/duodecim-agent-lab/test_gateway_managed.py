import http.client
import io
import json
from threading import Thread
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from gateway_managed import ALIAS, Gateway, tool_answer
from hybrid_backend import CATALOG, CHAT, EMBEDDINGS, HybridBackend
from native_tools import select_tool
from semantic_context import retrieve_context


TOKEN = "synthetic-test-token-for-loopback-only"
BACKEND_TOKEN = "separate-synthetic-hybrid-credential"
MESSAGES = [{"role": "system", "content": "Respond briefly."}, {"role": "user", "content": "Read the item."}]
TOOL = {"type": "function", "function": {"name": "read_item", "description": "Read an item",
        "parameters": {"type": "object", "properties": {"id": {"type": "string"}}, "required": ["id"]}}}
CALL = {"id": "call_test", "type": "function", "function": {"name": "read_item", "arguments": "{\"id\":\"a\"}"}}


class GatewayTests(unittest.TestCase):
    def setUp(self):
        self.backend = HybridBackend(8093, BACKEND_TOKEN)
        self.gateway = Gateway(0, TOKEN.encode(), self.backend, "internal", None)
        self.worker = Thread(target=self.gateway.serve_forever, daemon=True)
        self.worker.start()

    def tearDown(self):
        self.gateway.shutdown()
        self.gateway.server_close()
        self.worker.join()

    def request(self, path, body=None, *, token=TOKEN, extra=None):
        headers = {"Content-Type": "application/json", **(extra or {})}
        if token is not None:
            headers["Authorization"] = "Bearer " + token
        conn = http.client.HTTPConnection("127.0.0.1", self.gateway.server_port, timeout=3)
        try:
            conn.request("GET" if body is None else "POST", path,
                         None if body is None else json.dumps(body), headers)
            response = conn.getresponse()
            return response.status, response.read()
        finally:
            conn.close()

    def completion(self, **extra):
        return {"model": ALIAS, "messages": MESSAGES, **extra}

    def test_manifest_requires_authentication_and_exact_origin(self):
        status, data = self.request("/v1/models")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(data)["data"][0]["id"], ALIAS)
        self.assertEqual(self.request("/v1/models", token=None)[0], 401)
        self.assertEqual(self.request("/v1/models", token="local")[0], 401)
        self.assertEqual(self.request("/v1/models", extra={"Origin": "http://example.invalid"})[0], 403)
        self.assertEqual(self.request("/v1/models", extra={"Host": "other.invalid"})[0], 403)

    def test_tool_proposal_has_matching_chat_and_stream_envelopes(self):
        with patch("gateway_managed.select_tool", return_value=CALL):
            status, data = self.request("/v1/chat/completions", self.completion(tools=[TOOL]))
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(data)["choices"][0]["message"]["tool_calls"], [CALL])
            status, data = self.request("/v1/chat/completions", self.completion(tools=[TOOL], stream=True))
            self.assertEqual(status, 200)
            self.assertIn(b"call_test", data)
            self.assertIn(b'"finish_reason": "tool_calls"', data)
            self.assertTrue(data.endswith(b"data: [DONE]\n\n"))

    def test_tool_results_go_back_to_hybrid_and_unknown_results_are_rejected(self):
        history = [*MESSAGES, {"role": "assistant", "content": None, "tool_calls": [CALL]},
                   {"role": "tool", "tool_call_id": "call_test", "content": '{"reading":42}'}]
        response = io.BytesIO(b'{"model":"internal","choices":[{"message":{"content":"42"}}]}')
        response.status = 200
        with patch("hybrid_backend.HTTP.open", return_value=response) as forwarded, \
             patch("gateway_managed.select_tool") as selector:
            status, data = self.request("/v1/chat/completions", self.completion(messages=history, tools=[TOOL]))
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(data)["model"], ALIAS)
            request = forwarded.call_args.args[0]
            self.assertEqual(request.get_header("Authorization"), "Bearer " + BACKEND_TOKEN)
            messages = json.loads(request.data)["messages"]
            self.assertEqual([message["role"] for message in messages], ["system", "user"])
            self.assertTrue(messages[-1]["content"].startswith("Read the item."))
            self.assertIn('"reading"', messages[-1]["content"].replace("\\", ""))
            selector.assert_not_called()
        history[-1] = {**history[-1], "tool_call_id": "unknown"}
        self.assertEqual(self.request("/v1/chat/completions", self.completion(messages=history))[0], 400)

    def test_ordinary_conversation_and_inventory_do_not_select_a_tool(self):
        body = self.completion(messages=[{"role": "user", "content": "Explicame por qué llueve."}],
                               tools=[TOOL])
        with patch("gateway_managed.select_tool") as selector, \
             patch("gateway_managed.Handler.forward_chat") as forward:
            from gateway_managed import Handler
            handler = object.__new__(Handler)
            handler.run_completion(body["messages"], [TOOL], "auto", {"stream": False})
            forward.assert_called_once()
            selector.assert_not_called()
        with patch("gateway_managed.select_tool") as selector:
            body["messages"][0]["content"] = "Mostrame las herramientas disponibles, incluido read_item."
            status, data = self.request(CHAT, body)
            self.assertEqual(status, 200)
            self.assertIn("read_item", json.loads(data)["choices"][0]["message"]["content"])
            selector.assert_not_called()

    def test_empty_list_and_tool_failure_have_different_normal_replies(self):
        call = {**CALL, "function": {"name": "list_space_pages", "arguments": "{}"}}
        history = [*MESSAGES, {"role": "assistant", "content": None, "tool_calls": [call]}]
        for result, text in (("[]", "No hay páginas"), ('{"error":"failed"}', "no pudo completar")):
            with patch("gateway_managed.Handler.forward_chat") as forward:
                status, data = self.request(CHAT, self.completion(messages=[
                    *history, {"role": "tool", "tool_call_id": "call_test", "content": result},
                ]))
                self.assertEqual(status, 200)
                self.assertIn(text, json.loads(data)["choices"][0]["message"]["content"])
                forward.assert_not_called()

    def test_verified_page_and_web_results_present_readable_evidence(self):
        page = {"name": "read_space_page", "content": json.dumps({"title": "Manual", "content": "La pieza es roja."})}
        self.assertEqual(tool_answer(page, "Leé el manual."), "Manual\n\nLa pieza es roja.")
        self.assertIsNone(tool_answer(page, "Resumí el manual."))
        evidence = {"name": "read_public_page", "content": json.dumps({"sources": [
            {"title": "Manual público", "text": "Información verificada.", "url": "https://example.org/manual"},
        ]})}
        self.assertIn("https://example.org/manual", tool_answer(evidence, "Leé esta página."))

    def test_unknown_nullable_page_identifiers_are_left_to_the_authorized_client(self):
        class Trial:
            def hybrid(self, *_):
                return '{"id":"invented-page","spaceId":"current"}'

        nullable = {"type": ["string", "null"]}
        tool = {"type": "function", "function": {"name": "read_space_page", "parameters": {
            "type": "object", "properties": {"id": nullable, "spaceId": nullable},
            "required": ["id", "spaceId"],
        }}}
        choice = {"type": "function", "function": {"name": "read_space_page"}}
        call = select_tool(Trial(), [{"role": "user", "content": "Read the current page"}], [tool], choice,
                           context=lambda *_args, **_kw: [], verbose=False, ground_optional_ids=True)
        self.assertEqual(json.loads(call["function"]["arguments"]), {"id": None, "spaceId": None})

    def test_schemas_sizes_and_unknown_tools_are_rejected_before_inference(self):
        missing = {"type": "function", "function": {"name": "unavailable"}}
        ref = {"type": "function", "function": {"name": "read_item",
               "parameters": {"type": "object", "properties": {"id": {"$ref": "#/defs/id"}}}}}
        with patch("gateway_managed.select_tool") as selector:
            for extra in [{"tools": [TOOL], "tool_choice": missing}, {"tools": [ref]}]:
                self.assertEqual(self.request("/v1/chat/completions", self.completion(**extra))[0], 400)
            self.assertEqual(self.request("/v1/chat/completions", self.completion(ignored="x" * 100_000))[0], 413)
            selector.assert_not_called()

    def test_backend_rejection_is_sanitized_at_the_gateway_boundary(self):
        error = HTTPError(self.backend.origin + CHAT, 401, "Unauthorized", {},
                          io.BytesIO(BACKEND_TOKEN.encode()))
        with patch("hybrid_backend.HTTP.open", side_effect=error):
            status, data = self.request(CHAT, self.completion())
        self.assertEqual(status, 502)
        self.assertNotIn(BACKEND_TOKEN.encode(), data)

    def test_streams_upstream_events_and_changes_model_alias(self):
        stream = io.BytesIO(b'data: {"model":"internal","choices":[{"delta":{"content":"a"}}]}\n\n'
                            b'data: {"model":"internal","choices":[{"delta":{"content":"b"}}]}\n\n'
                            b'data: [DONE]\n\n')
        with patch("hybrid_backend.HTTP.open", return_value=stream) as forwarded:
            status, data = self.request("/v1/chat/completions", self.completion(stream=True))
            self.assertEqual(status, 200)
            self.assertEqual(data.count(ALIAS.encode()), 2)
            self.assertNotIn(b"internal", data)
            request = forwarded.call_args.args[0]
            self.assertEqual(request.get_header("Authorization"), "Bearer " + BACKEND_TOKEN)

    def test_a_page_id_cannot_supply_an_optional_space_id(self):
        class Trial:
            def hybrid(self, *_):
                return '{"id":"page-a","spaceId":"page-a"}'

        tool = {"type": "function", "function": {"name": "read_page", "parameters": {
            "type": "object", "properties": {"id": {"type": "string"}, "spaceId": {"type": "string"}},
            "required": ["id"], "additionalProperties": False,
        }}}
        choice = {"type": "function", "function": {"name": "read_page"}}
        call = select_tool(Trial(), [{"role": "user", "content": "Read page-a"}],
                           [tool], choice, context=lambda *_args, **_kw: [],
                           verbose=False, ground_optional_ids=True)
        self.assertEqual(json.loads(call["function"]["arguments"]), {"id": "page-a"})

    def test_context_can_reuse_lexical_retrieval_without_an_embedding_service(self):
        history = [{"role": "tool", "content": '[{"id":"a","title":"Solar manual"},{"id":"b","title":"Other"}]'}]
        with patch("semantic_context.embed") as embedding:
            self.assertEqual(json.loads(retrieve_context(
                "read Solar manual", history, semantic=False, verbose=False
            )[0])["id"], "a")
            embedding.assert_not_called()


class BackendTests(unittest.TestCase):
    def setUp(self):
        self.backend = HybridBackend(8093, BACKEND_TOKEN)

    @staticmethod
    def json_response(value):
        response = io.BytesIO(json.dumps(value).encode())
        response.status = 200
        return response

    def test_ready_requires_both_routes_to_refuse_anonymous_access(self):
        catalog = {"data": [{"id": "DuodecimModel-Next-Hybrid.gguf"}]}
        vector = {"data": [{"embedding": [0] * 1024}]}

        def serve(request, timeout):
            if request.get_header("Authorization") is None:
                raise HTTPError(request.full_url, 401, "Unauthorized", {}, io.BytesIO())
            self.assertEqual(request.get_header("Authorization"), "Bearer " + BACKEND_TOKEN)
            return self.json_response(catalog if request.full_url.endswith(CATALOG) else vector)

        with patch("hybrid_backend.HTTP.open", side_effect=serve) as transport:
            self.assertEqual(self.backend.ready(), catalog["data"][0]["id"])
            self.assertEqual([call.args[0].full_url for call in transport.call_args_list],
                             ["http://127.0.0.1:8093" + route
                              for route in (CHAT, EMBEDDINGS, CATALOG, EMBEDDINGS)])

    def test_semantic_context_uses_the_same_authenticated_backend_and_cache(self):
        gateway = Gateway(0, TOKEN.encode(), self.backend, "internal", None, semantic=True)
        self.addCleanup(gateway.server_close)
        records = [{"role": "tool", "content": '[{"id":"a","title":"Solar manual"}]'}]
        with patch("hybrid_backend.HTTP.open",
                   side_effect=lambda *args, **kw: self.json_response({"data": [{"embedding": [1, 0]}]})) as transport:
            first = gateway.context("Read the Solar manual", records)
            second = gateway.context("Read the Solar manual", records)
            self.assertEqual(first, second)
            self.assertEqual(transport.call_count, 2)
            for entry in transport.call_args_list:
                request = entry.args[0]
                self.assertEqual(request.full_url, "http://127.0.0.1:8093" + EMBEDDINGS)
                self.assertEqual(request.get_header("Authorization"), "Bearer " + BACKEND_TOKEN)

    def test_rejects_public_backend_and_unexpected_destinations(self):
        with patch("hybrid_backend.HTTP.open", return_value=self.json_response({})) as transport:
            with self.assertRaisesRegex(ValueError, "did not require authentication"):
                self.backend.ready()
            with self.assertRaises(ValueError):
                self.backend.open("https://example.invalid")
            transport.assert_called_once()
        with self.assertRaises(ValueError):
            HybridBackend(8093, "local")

    def test_backend_reports_invalid_credentials_to_its_caller(self):
        response = HTTPError(self.backend.origin + CHAT, 401, "Unauthorized", {}, io.BytesIO())
        with patch("hybrid_backend.HTTP.open", side_effect=response):
            with self.assertRaises(HTTPError) as failed:
                self.backend.request(CHAT, {})
            self.assertEqual(failed.exception.code, 401)


if __name__ == "__main__":
    unittest.main()
