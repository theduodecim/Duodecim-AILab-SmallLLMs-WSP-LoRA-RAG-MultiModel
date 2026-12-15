"""Post-hoc error counts. Never used by decision() or training."""
from evaluate_local import RESULTS, read, save, lab
from corpus import DATA
import re,json
def inspect(v):
    truth={r['id']:r['messages'][1]['content'] for r in
           (json.loads(x) for x in (DATA/'valid.jsonl').read_text(encoding='utf8').splitlines())}
    diag=dict(named_field_in_sentence=[],json_matches_after_unfencing=[],affirmative_repeated=[])
    for row in read(RESULTS/f'internal-{v}.json')['rows']:
        i=row['id'];s=row['raw'].strip();target=truth[i]
        if row['correct']:continue
        if row['family']=='ambiguedad':
            if re.fullmatch(r'El (?:nombre del )?campo(?: que falta)? es "'+re.escape(target)+r'"\.',s.replace('**','')):
                diag['named_field_in_sentence'].append(i)
        if row['family']=='llaves':
            m=re.fullmatch(r'\x60{3}json\s+(.+?)\s*\x60{3}',s,re.S)
            if m:
                try:
                    if lab.equal(lab.strict_json(m[1]),json.loads(target)):diag['json_matches_after_unfencing'].append(i)
                except ValueError:pass
        if row['family']=='negacion' and s==target.replace(' no usa ',' usa '):
            diag['affirmative_repeated'].append(i)
    return diag
if __name__=='__main__':
    result={v:inspect(v) for v in ['control','v10']}
    save(RESULTS/'diagnostics.json',result)
    print(result)
