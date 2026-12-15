"""One-way aggregate contamination check on an already frozen corpus.
No split content, candidate IDs, answers or nearest neighbours returned to the generator/trainer.
"""
from native import LAB,ROOT,sha,dump,read
from collections import Counter
import re, json, unicodedata

def normalized(s):
    return ' '.join(re.findall(r'\w+',unicodedata.normalize('NFKC',s).casefold()))
def shingles(xs,k):
    return {tuple(xs[i:i+k]) for i in range(len(xs)+1-k)}
def fingerprints(s):
    words=normalized(s).split()
    concepts=[]
    for word in words:
        if any(x.isdigit() for x in word):concepts.append('NUM');continue
        if len(word)<3 or word in 'el la las los una unos unas para del con como que tus sus este esta solo solamente sin por'.split(): continue
        root=word[:5]
        for label,parts in {
          'ADD':('sum','agreg','añad','junt'), 'SUB':('quit','rest','sac','descu'),
          'JSON':('json','objet'), 'DESC':('descen','inver','revés'),
          'FILTER':('excl','omit','ignor','descart'), 'NUMBER':('numer','númer','cifr'),
          'ORDER':('orden','clasif','acomod'), 'NAME':('nombr','perso'),
          'ONLY':('única','exclu','nada'), 'SAY':('respond','devol','escrib','indic','entreg'),
          'ROW':('rengl','líne','fila'), 'LIST':('viñet','markd','lista')}.items():
            if word.startswith(parts):root=label;break
        concepts.append(root)
    return normalized(s),shingles(words,6),set(concepts),shingles(concepts,3)

def audit():
    d=LAB/'data'
    lock=read(d/'manifest.json')
    records=[]
    for k,part in lock['splits'].items():
        f=d/f'{k}.jsonl'
        assert sha(f)==part['sha256']
        records.extend(json.loads(x)['messages'] for x in f.read_text(encoding='utf-8').splitlines())
    prints=[fingerprints(t[0]['content']) for t in records]
    long_labels={normalized(t[1]['content']) for t in records if len(normalized(t[1]['content']).split())>=5}
    wsp=ROOT/'wsp_lab'
    # Blind screening only, outside inference, selection and generation.
    suites=[wsp/'dev.json',wsp/'holdout.json',wsp/'validation.json',wsp/'s3/dev.json',
            wsp/'s3/final.json',LAB/'probes.json']
    count=Counter()
    maxima=[0.,0.]
    for f in suites:
        for row in read(f):
            target=fingerprints(row['prompt'])
            expected=row.get('expected')
            count['with_label']+=expected is not None
            ans=expected if isinstance(expected,str) else json.dumps(expected,ensure_ascii=False)
            count['long_target_match']+=normalized(ans) in long_labels
            for query in prints:
                count['pairs']+=1
                count['exact']+=query[0]==target[0]
                count['common_six_words']+=bool(query[1]&target[1])
                for i in (2,3):
                    a,b=query[i],target[i]
                    sim=len(a&b)/max(1,len(a|b))
                    maxima[i-2]=max(sim,maxima[i-2])
                    count['concept_flags' if i==2 else 'sequence_flags']+=sim>=.60
    report=dict(frozen_manifest=sha(d/'manifest.json'),examples=len(records),reference_sets=len(suites),
                counts=dict(count),max_concept_jaccard=round(maxima[0],4),max_trigram_jaccard=round(maxima[1],4),
                method='NFKC, casefold, 6-grams, stems and Spanish operation synonyms. Jaccard threshold 0.60. No paraphrase guarantee.')
    print(report)
    dump(LAB/'results/screen.json',report)
    if any(v for k,v in count.items() if k not in ('pairs','with_label')):raise RuntimeError('Review overlap before training')
if __name__=='__main__':
    if not __debug__:raise RuntimeError('Assertions required')
    audit()
