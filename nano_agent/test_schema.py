"""Regression tests for the per-tool schema and model error diagnostics."""
import json
import unittest
from unittest.mock import patch, MagicMock
from agent import SCHEMA, call_model
from safe_tools import FIELDS, validate

class SchemaTests(unittest.TestCase):
    def test_schema_matches_dispatch(self):
        self.assertEqual(len(SCHEMA["oneOf"]), len(FIELDS))
        for branch in SCHEMA["oneOf"]:
            tool = branch["properties"]["tool"]["const"]
            expected = {"tool"} | FIELDS[tool]
            self.assertEqual(set(branch["required"]), expected)
            self.assertEqual(set(branch["properties"]), expected)
            self.assertFalse(branch["additionalProperties"])
            validate({"tool": tool, **{key: ("educativo" if key == "style" else "demo") for key in FIELDS[tool]}})

    @patch("agent.OPENER.open")
    def test_single_request_and_schema(self, op):
        response = MagicMock()
        op.return_value.__enter__.return_value = response
        action = {"tool":"create_file", "path":"hello.txt", "content":"Hola Mundo"}
        response.read.return_value = json.dumps({"choices":[{"finish_reason":"stop",
            "message":{"content":json.dumps(action)}}]}).encode()
        actual, _ = call_model(8097, "Crea hello.txt con Hola Mundo")
        self.assertEqual(actual, action)
        op.assert_called_once()
        payload = json.loads(op.call_args.args[0].data)
        self.assertEqual(payload["response_format"]["schema"], SCHEMA)

    @patch("agent.OPENER.open")
    def test_invalid_extra_argument_is_rejected(self, op):
        response = op.return_value.__enter__.return_value
        response.read.return_value = json.dumps({"choices":[{"finish_reason":"stop",
            "message":{"content":'{"tool":"create_file","path":"hello.txt","content":"Hola","expression":"1+1"}'}}]}).encode()
        with self.assertRaisesRegex(ValueError, "JSON del modelo"):
            call_model(8097, "crear")
        op.assert_called_once()

if __name__ == "__main__":
    unittest.main()
