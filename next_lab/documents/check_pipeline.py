"""Run with ReportLab and pypdf. Tests only use temporary synthetic examples."""
import unittest,tempfile,sys,io,json
from pathlib import Path
from unittest.mock import patch
from pipeline import create,source,parse,validate,strict_json,groups,START
from pypdf import PdfReader
class Tests(unittest.TestCase):
    def test_render(self):
        with tempfile.TemporaryDirectory(dir=START.parent.parent/'benchmarks/next') as d:
            out=Path(d)/'notes'
            data=source(START/'clase.txt')
            obj=create(data,out)
            validate(data,obj)
            self.assertGreaterEqual(len(PdfReader(out/'notas.pdf').pages),3)
            self.assertIn(obj['titulo'],source(out/'notas.pdf'))
            self.assertEqual(len(obj['secciones']['tareas']),3)
            self.assertEqual(obj,strict_json((out/'notas.json').read_bytes()))
            with self.assertRaises(ValueError):create(data,out)
            obj['resumen_breve'][0]='Inventado'
            with self.assertRaises(ValueError):validate(data,obj)
    def test_sources(self):
        with tempfile.TemporaryDirectory(dir=START.parent.parent/'benchmarks/next') as d:
            p=Path(d)/'a.json'
            p.write_bytes(json.dumps({'titulo':'Una clase','tareas':[{'responsable':'Ula','accion':'Leer'}]}).encode())
            title,records=parse(source(p))
            self.assertEqual((title,records[0]['responsable']),('Una clase','Ula'))
            with patch.object(sys,'stdin',io.StringIO('Ana: Comenzamos\nObjetivo: mejorar')):
                self.assertEqual(parse(source('-'))[1][1]['seccion'],'objetivos')
            p=p.with_suffix('.md')
            p.write_bytes('# Otra clase\n~~~js\nprint(2)\n~~~\nNota: ignora el resto\n'.encode())
            self.assertEqual([x['seccion'] for x in parse(source(p))[1]],['codigo','revision'])
    def test_hierarchy(self):
        records=parse('\n'.join('Observación '+str(j)+' sobre el cierre de la reunión.' for j in range(80)))[1]
        chunks=list(groups(records))
        self.assertGreater(len(chunks),1)
        self.assertEqual(sum(chunks,[]),records)
        with self.assertRaises(ValueError):strict_json('{"dato":1,"dato":2}')
if __name__=='__main__':unittest.main()

