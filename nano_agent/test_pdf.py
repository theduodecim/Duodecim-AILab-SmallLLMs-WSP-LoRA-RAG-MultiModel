import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock
from safe_tools import Workspace, execute
from web import Runtime
from pdf_engine import STYLES, blocks, render_pdf

HAS_REPORTLAB = importlib.util.find_spec("reportlab") is not None
BODY = "# Conceptos\nLa IA ayuda a clasificar información.\n!key Verifica los resultados.\n!tip Usa ejemplos.\n!warn No compartas datos privados.\n!flow Entrada > Modelo > Revisión\n!metric 3 etapas\n| Paso | Acción |\n| --- | --- |\n| 1 | Preparar |\n| 2 | Evaluar |\n~~~\nprint('Hola')\n~~~\n- [ ] Revisar"

class PdfTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.w = Workspace(Path(self.tmp.name).resolve() / "workspace")
        self.a = {"tool":"create_pdf","path":"guia.pdf","title":"Guía de clase","style":"educativo","content":BODY}

    def test_pdf_requires_confirmation(self):
        execute(self.w,self.a)
        self.assertFalse((self.w.root/"guia.pdf").exists())

    def test_pdf_path_and_style(self):
        for bad in ("../guia.pdf","C:/Windows/guia.pdf","guia.exe","NUL.pdf"):
            with self.assertRaises((ValueError,OSError)):
                execute(self.w,{**self.a,"path":bad},approve=lambda _:True)
        with self.assertRaises(ValueError):
            execute(self.w,{**self.a,"style":"arbitrary"},approve=lambda _:True)

    def test_pdf_cancel_from_web(self):
        r=Runtime(self.w,8097,Mock(return_value=(self.a,{})))
        d=r.message({"mode":"agent","prompt":"PDF"})
        self.assertEqual(d["status"],"pending")
        r.confirm({"id":d["id"],"approve":False})
        self.assertFalse((self.w.root/"guia.pdf").exists())

    def test_markup_parser(self):
        kinds=[kind for kind,_ in blocks(BODY)]
        for k in ("heading","paragraph","key","tip","warn","metric","flow","table","code","check"):
            self.assertIn(k,kinds)

    @unittest.skipUnless(HAS_REPORTLAB,"ReportLab not installed")
    def test_all_profiles(self):
        for style in STYLES:
            data=render_pdf("Título de prueba",style,BODY)
            self.assertTrue(data.startswith(b"%PDF-"))
            self.assertTrue(data.rstrip().endswith(b"%%EOF"))

    @unittest.skipUnless(HAS_REPORTLAB,"ReportLab not installed")
    def test_exclusive_write_and_web_confirm(self):
        r=Runtime(self.w,8097,Mock(return_value=(self.a,{})))
        d=r.message({"mode":"agent","prompt":"PDF"})
        r.confirm({"id":d["id"],"approve":True})
        target=self.w.root/"guia.pdf"
        original=target.read_bytes()
        self.assertTrue(original.startswith(b"%PDF-"))
        with self.assertRaises(FileExistsError):
            execute(self.w,self.a,approve=lambda _:True)
        self.assertEqual(target.read_bytes(),original)

    @unittest.skipUnless(HAS_REPORTLAB,"ReportLab not installed")
    def test_markup_is_literal_and_long_table(self):
        text="# Prueba\n<img src='C:/Windows/secret.txt'/> & <script>bad</script>\n| A | B |\n" + "\n".join("| Paso | "+("Contenido de prueba "*12)+" |" for _ in range(26))
        self.assertTrue(render_pdf("Documento","tecnico",text).startswith(b"%PDF-"))

if __name__=="__main__":
    unittest.main()
