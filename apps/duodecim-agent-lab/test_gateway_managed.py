import http.client
import io
import json
from threading import Thread
import unittest
from unittest.mock import patch

from gateway_managed import ALIAS, Gateway
from native_tools import select_tool
from semantic_context import retrieve_context


TOKEN = "synthetic-test-token-for-loopback-only"
MESSAGES = [{"role": "system", "content": "Respond briefly."}, {"role": "user", "content": "Read the item."}]
TOOL = {"type": "function", "function": {"name": "read_item", "description": "Read an item",
        "parameters": {"type": "object", "properties": {"id": {"type": "string"}}, "required": ["id"]}}}
CALL = {"id": "call_test", "type": "function", "function": {"name": "read_item", "arguments": "{\"id\":\"a\"}"}}


class GatewayTests(unittest.TestCase):
    def setUp(self):
        self.gateway = Gateway(0, TOKEN.encode(), "http://127.0.0.1:1", "internal", None)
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
        with patch("gateway_managed.HTTP.open", return_value=response) as forwarded, \
             patch("gateway_managed.select_tool") as selector:
            status, data = self.request("/v1/chat/completions", self.completion(messages=history, tools=[TOOL]))
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(data)["model"], ALIAS)
            messages = json.loads(forwarded.call_args.args[0].data)["messages"]
            self.assertIn('"reading"', messages[-1]["content"].replace("\\", ""))
            selector.assert_not_called()
        history[-1] = {**history[-1], "tool_call_id": "unknown"}
        self.assertEqual(self.request("/v1/chat/completions", self.completion(messages=history))[0], 400)

    def test_schemas_sizes_and_unknown_tools_are_rejected_before_inference(self):
        missing = {"type": "function", "function": {"name": "unavailable"}}
        ref = {"type": "function", "function": {"name": "read_item",
               "parameters": {"type": "object", "properties": {"id": {"$ref": "#/defs/id"}}}}}
        with patch("gateway_managed.select_tool") as selector:
            for extra in [{"tools": [TOOL], "tool_choice": missing}, {"tools": [ref]}]:
                self.assertEqual(self.request("/v1/chat/completions", self.completion(**extra))[0], 400)
            self.assertEqual(self.request("/v1/chat/completions", self.completion(ignored="x" * 100_000))[0], 413)
            selector.assert_not_called()

    def test_streams_upstream_events_and_changes_model_alias(self):
        stream = io.BytesIO(b'data: {"model":"internal","choices":[{"delta":{"content":"a"}}]}\n\n'
                            b'data: {"model":"internal","choices":[{"delta":{"content":"b"}}]}\n\n'
                            b'data: [DONE]\n\n')
        with patch("gateway_managed.HTTP.open", return_value=stream):
            status, data = self.request("/v1/chat/completions", self.completion(stream=True))
            self.assertEqual(status, 200)
            self.assertEqual(data.count(ALIAS.encode()), 2)
            self.assertNotIn(b"internal", data)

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


if __name__ == "__main__":
    unittest.main()
