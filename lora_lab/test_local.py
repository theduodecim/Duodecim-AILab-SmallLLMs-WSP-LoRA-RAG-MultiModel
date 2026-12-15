"""Offline regression tests. No training or benchmarks, no imported training packages."""
import json,unittest,re
from train_local import encode,smoke_rows
from report import rows, decision, LAB
from native import read
from corpus import generate
from check_data import verify_item
from html.parser import HTMLParser
class FakeTokenizer:
    # Exercise control flow only. This does not validate Transformers compatibility.
    eos_token='<|im_end|>'
    def apply_chat_template(self,m,tokenize,add_generation_prompt):
        p='start'+m[0]['content']+'\nassistant\n'
        return p if add_generation_prompt else p+m[1]['content']+self.eos_token+'\n'
    def encode(self,text,add_special_tokens):
        return list(map(ord,text.replace(self.eos_token,chr(7))))

class TestLab(unittest.TestCase):
    def test_mask(self):
        for pair in smoke_rows():
            ids,labels=encode(FakeTokenizer(),pair)
            n=labels.count(-100)
            self.assertEqual(ids[n:],labels[n:])
            self.assertEqual(labels[n:],list(map(ord,pair['messages'][1]['content']))+[7])
        pair=smoke_rows()[0]
        pair['messages'][1]['content']='x'*800
        with self.assertRaises(AssertionError):encode(FakeTokenizer(),pair)
    def test_data(self):
        sets=generate()
        self.assertEqual([len(x) for x in sets.values()],[384,48])
        for split in sets.values():
            for row in split:verify_item(row)
    def test_panel(self):
        class Tags(HTMLParser):
            links=[]
            def handle_starttag(self,t,attrs):
                if t=='a':self.links.append(dict(attrs)['href'])
        d=read(LAB/'comparison.json')
        self.assertEqual(d['models'],rows())
        text=(LAB/'index.html').read_text(encoding='utf-8')
        tags=Tags();tags.feed(text)
        for url in tags.links:self.assertTrue((LAB/url).is_file(),url)
        self.assertNotIn('@@',text)
        self.assertEqual(text.count('class="bar '),6*len(d['models']))
        self.assertEqual(d['reference'],'v10')
        if 'v1' not in d['models']: self.assertIsNone(d['selection'])
    def test_integrity(self):
        a=read(LAB/'results/integrity.json')
        self.assertEqual(len(a['hashes']),22)
        for k in ('control','v10'):
            self.assertEqual(a['replication'][k]['same_s3_scores'],36)
            self.assertEqual(a['replication'][k]['same_historical_scores'],100)
if __name__=='__main__':unittest.main()
