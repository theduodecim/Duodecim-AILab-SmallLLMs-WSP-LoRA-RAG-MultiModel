"""Offline self-tests. No inference or execution of student programs."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from suites import HERE,cases,grade
import hashlib,json,unittest
from collections import Counter

def canonical(c):
    y=c["expected"]
    kind=c["kind"]
    if kind=="json":return json.dumps(y,ensure_ascii=False)
    if kind=="record":return "\n".join(f"{k}: {v}" for k,v in y.items())
    if kind=="lines":return "\n".join(y)
    if kind=="bullets":return "\n".join("- "+x for x in y)
    if kind=="table":
        head=c["headers"]
        return "\n".join("| "+" | ".join(row)+" |" for row in [head,["---"]*len(head),*y])
    return str(y)

class Contract(unittest.TestCase):
    def test_all(self):
        allcases=[]
        for split in ("dev","final"):
            bank=cases(split)
            self.assertEqual(len(bank),32)
            self.assertEqual(Counter(x["category"] for x in bank),{k:4 for k in
                "logic math code instruction language structure documents summary".split()})
            for i,c in enumerate(bank,1):
                self.assertEqual(c["id"],("NGD" if split=="dev" else "NGF")+f"{i:02d}")
                g=grade(c,canonical(c))
                self.assertTrue(g["strict"] and g["format"] and g["semantic"])
                self.assertEqual(g["coverage"],1)
                self.assertFalse(g["conflict"])
                self.assertFalse(g["omitted"] or g["extra"] or g["wrong"])
                for inp in ("",None," ", "{}","<script>","x"*35000):
                    b=grade(c,inp)
                    self.assertFalse(b['strict'])
                    self.assertEqual(b["correct_atoms"]+b["omitted"]+b["wrong"],b["atoms"])
                    json.dumps(b,allow_nan=False)
            allcases+=bank
        for k in ('id','prompt','family'):
            self.assertEqual(len({x[k] for x in allcases}),64)
    def test_json(self):
        case=dict(kind='json',expected={'a':True,'b':0})
        self.assertTrue(grade(case,'{"b": 0, "a":true}')["strict"])
        self.assertEqual(grade(case,'{"a":1,"b":false}')['coverage'],0)
        self.assertTrue(grade(case,'{"a":false,"b":0}')['conflict'])
        self.assertEqual(grade(case,'{"a":true}')["omitted"],1)
        self.assertFalse(grade(case,'{"a":true,"b":0,"c":3}')['strict'])
        for inp in ('{"a":false,"a":true,"b":0}','{"a":true,"b":NaN}','['*5000+']'*5000):
            self.assertTrue(grade(case,inp)['unparsed'])
        wrapper=chr(96)*3
        g=grade(case,wrapper+'json\n{"a":true,"b":0}\n'+wrapper)
        self.assertTrue(g['semantic'] and not g['format'] and not g['strict'])
    def test_order(self):
        g=grade(dict(kind='record',expected={'x':'a','y':'b'}),'y: b\nx: a')
        self.assertTrue(g['semantic'] and not g['format'])
        self.assertFalse(grade(dict(kind='record',expected={'t':'z'}),'t: z\nt: z')['strict'])
        self.assertFalse(grade(dict(kind='lines',expected=['x','z']),'z\nx')['semantic'])
        table=dict(kind='table',expected=[['b','c']],headers=['1','2'])
        self.assertTrue(grade(table,'|1|2|\n|:---|---:|\n|b|c|')['strict'])
        self.assertFalse(grade(table,'|1|2|\n|---|---|\n|b|c|\ntexto')['strict'])
    def test_no_leniency(self):
        c={'kind':'integer','expected':-4}
        self.assertTrue(grade(c,'-4')['strict'])
        self.assertFalse(grade(c,'14 y luego -4')['semantic'])
        self.assertFalse(grade(c,'**-4**')['strict'])
        self.assertTrue(grade(c,'**-4**')['semantic'])
        self.assertFalse(grade(c,'-04')['strict'])
        with self.assertRaises(ValueError):cases('holdout')
    def test_lock(self):
        obj=json.loads((HERE/'freeze.json').read_bytes())
        for k,h in obj['files'].items():
            self.assertEqual(hashlib.sha256((HERE/k).read_bytes()).hexdigest(),h)
if __name__=='__main__':unittest.main()
