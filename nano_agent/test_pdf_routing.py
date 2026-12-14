import json
import unittest
from unittest.mock import patch
from agent import pdf_intent, call_model, PDF_CONTENT_SCHEMA, SCHEMA

class RoutingTests(unittest.TestCase):
    def test_real_prompt(self):
        self.assertEqual(pdf_intent("Crea un archivo PDF llamado prueba.pdf, con estilo educativo, título Introducción a la IA"),("prueba.pdf","educativo"))
        self.assertEqual(pdf_intent("Prepara un resumen en PDF para la clase.\nContenido: IA.\nEntrega como resumen_clase.pdf."),("resumen_clase.pdf","educativo"))
        self.assertEqual(pdf_intent("Genera un PDF técnico llamado manual.pdf"),("manual.pdf","tecnico"))

    def test_non_creation(self):
        for prompt in ("¿Cómo creo un PDF?", "No crees un PDF", "Explica PDF", "Lee prueba.pdf", "Crea hello.txt"):
            self.assertIsNone(pdf_intent(prompt))

    def test_unsafe_names(self):
        for name in ("../prueba.pdf", "C:/Windows/prueba.pdf", "/tmp/prueba.pdf", r"C:\prueba.pdf"):
            with self.assertRaises(ValueError):
                pdf_intent("Crea un PDF llamado "+name)
        with self.assertRaises(ValueError):
            pdf_intent("Crea un PDF llamado uno.pdf y dos.pdf")

    @patch("agent.OPENER.open")
    def test_one_inference_only(self, op):
        response = op.return_value.__enter__.return_value
        response.read.return_value = json.dumps({"choices":[{"finish_reason":"stop","message":{"content":json.dumps({"title":"IA","content":"# Concepto\n!key La IA usa modelos."})}}]}).encode()
        action,m = call_model(8097,"Crea un PDF llamado prueba.pdf")
        self.assertEqual(action,{"tool":"create_pdf","path":"prueba.pdf","style":"educativo","title":"IA","content":"# Concepto\n!key La IA usa modelos."})
        self.assertEqual(m["routing"],"pdf_explicit")
        self.assertEqual(json.loads(op.call_args.args[0].data)["response_format"]["schema"],PDF_CONTENT_SCHEMA)
        op.assert_called_once()

    @patch("agent.OPENER.open")
    def test_raw_mode(self,op):
        response=op.return_value.__enter__.return_value
        response.read.return_value=json.dumps({"choices":[{"finish_reason":"stop","message":{"content":'{"tool":"reply","content":"texto"}'}}]}).encode()
        action,m=call_model(8097,"Crea un PDF llamado prueba.pdf",route=False)
        self.assertEqual(action["tool"],"reply")
        self.assertEqual(m["routing"],"model")
        self.assertEqual(json.loads(op.call_args.args[0].data)["response_format"]["schema"],SCHEMA)

    @patch("agent.OPENER.open")
    def test_model_cannot_change_path(self,op):
        response=op.return_value.__enter__.return_value
        response.read.return_value=json.dumps({"choices":[{"finish_reason":"stop","message":{"content":'{"title":"IA","content":"text","path":"../x.pdf"}'}}]}).encode()
        with self.assertRaises(ValueError):
            call_model(8097,"Crea un PDF llamado prueba.pdf")
        op.assert_called_once()
