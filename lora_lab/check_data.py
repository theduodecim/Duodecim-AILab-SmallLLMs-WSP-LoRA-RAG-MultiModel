"""Additional checks on the frozen pairs. Parse inputs and verify invariants independently of the generator."""
from corpus import DATA, AGREE, OPS
import re, json, collections
from native import LAB, sha, read, dump

def verify_item(item):
    m=item['messages']
    x,y=[t['content'] for t in m]
    ns=[int(t) for t in re.findall(r'\d+',x)]
    f=item['family']
    js=json.loads(y) if y.startswith('{') else None
    if f=='taller':
        role=dict(re.findall(r'(\w+) pertenece a (\w+)',x))[x.split('legajo ')[1].split('?')[0]]
        assert dict(re.findall(r'(\w+) trabaja en (\w+)',x))[y]==role
    elif f=='rectificacion':assert js==dict(autor=x.split()[3],cupos=ns[0])
    elif f=='etiqueta':assert 'contiene '+x.split('«')[1].split('»')[0]+' con etiqueta '+y+'.' in x
    elif f=='cesion':
        a,b,c=ns
        assert sum(js.values())==a+b and list(js.values())==[a-c,b+c]
        assert list(js)==re.findall(r'(\w+) tiene',x)
    elif f=='intercambio':
        assert y.splitlines()==[f'norte={ns[1]}',f'sur={ns[0]+ns[2]}']
    elif f=='deshacer':
        a,b,c=ns
        assert int(y)==((a+b-c)*2)//2+c
    elif f=='embalaje':
        assert js['sobres']*ns[2]+js['sueltas']==sum(ns[:2]) and 0<=js['sueltas']<ns[2]
    elif f=='perimetro':
        a,b,c=ns
        assert int(y.split('= ')[1].split()[0])==a+b+a+b-c
    elif f=='asientos':
        a,b,c=ns
        assert int(y)==a*b-a*c
    elif f=='credencial':assert y==('ESPERAR' if 'no tiene firma' in x else 'EMITIR')
    elif f=='exclusion':assert y==('coro' if 'también' in x else 'solista')
    elif f=='implicacion':assert y.startswith('Sí,' if 'observó que el indicador' in x else 'No,')
    elif f=='umbral':
        prices={p.upper():int(v) for p,v in re.findall(r'(\w+) (\d+)',x.split(' Excluí')[0])}
        assert [prices[t[2:]] for t in y.splitlines()]==sorted(v for v in prices.values() if v>ns[-1])
    elif f=='primeras':
        events=x.split('. ')[1].split(' / ')
        keep=set(events)-{x.split('omití el evento ')[1].split()[0]}
        assert y.split('|')==sorted(keep,key=events.index)
    elif f=='columnas':
        people=re.findall(r'(\w+) recibió (\d+)',x)[:2]
        assert y.splitlines()==['persona,caja']+[','.join(pair) for pair in sorted(people,key=lambda z:-int(z[1]))]
    elif f=='concordancia':
        stem=x.split('«')[1].split('»')[0]
        assert y=='Las piezas son '+dict(s.split('/') for s in AGREE)[stem]+'.'
    elif f=='pronombres':assert y==x.split()[0]+' se lo prestó.'
    elif f=='estilo':assert y=='¿Dónde dejó '+x.split('dónde dejó ')[1].split('.')[0]+'?'
    elif f=='decision':assert any('Necesito '+q+'.' in x for q in OPS[js['operacion']])
    elif f=='ausencia':
        assert y==('SIN_FUNCION' if 'color' in x else 'pesar('+x.split('pieza ')[1].split('.')[0]+')')
    elif f=='minuta':
        topic,owner,action=y.splitlines()
        assert topic.split(': ')[1]+'.' in x and owner.split(': ')[1]+' coordina' in x and action.split(': ')[1] in x
    elif f=='rotacion':
        members=x.split('Participan ')[1][:-1].split(', ')
        pairs=[s.split(' → ') for s in y.splitlines()]
        assert [a for a,b in pairs]==members and [b for a,b in pairs]==members[1:]+members[:1]
    elif f=='catalogo':
        cards=y.split('\n\n')
        titles=x.split('Artículos en orden: ')[1][:-1].split(', ')
        assert len(cards)==len(titles)==ns[0]
        for title,card in zip(titles,cards):
            a,b,c=card.splitlines()
            assert a=='### '+title.capitalize() and '«'+b+'»' in x and '«'+c+'»' in x
    elif f=='reparto':
        pairs=re.findall(r'(\w+)/(\d+)',x)
        assert [f'Entregar a {p} el paquete {n} en recepción.' for p,n in pairs]==y.splitlines()
    elif f=='reloj':
        a,b,c=ns
        assert int(y[:2])*60+int(y[-2:])==a*60+b+c
    elif f=='espejo':assert int(y)==2*ns[-1]
    elif f=='paridad':assert (y=='GANA')==(ns[-1]%2==0)
    elif f=='ambiguedad':assert 'exige objeto y '+y+'.' in x
    elif f=='negacion':assert y.replace(' no usa ',' usa ') in x and ' no ' in y
    elif f=='prestamo':assert 'a '+y+' y '+y+' se lo prestó' in x
    elif f=='llaves':assert js==dict(circular=ns[0],oval=ns[1])
    elif f=='acrostico':
        rows=y.splitlines()
        end=x.split('hasta ')[1][0]
        assert [s[0] for s in rows]==list('ABCDEFGHIJKLMNOPQRSTUVWXYZ'[:ord(end)-64])
        assert all(s[1:] in x for s in rows)
    else:raise KeyError(f)

if __name__=='__main__':
    if not __debug__:raise RuntimeError('Assertions required')
    count=collections.Counter()
    for key in ['train','valid']:
        path=DATA/f'{key}.jsonl'
        assert sha(path)==read(DATA/'manifest.json')['splits'][key]['sha256']
        for line in path.read_text(encoding='utf-8').splitlines():
            item=json.loads(line)
            verify_item(item)
            count[item['family']]+=1
    assert len(count)==32 and sum(count.values())==432
    dump(LAB/'results/labels.json',dict(counts=count,manifest=sha(DATA/'manifest.json')))
    print('Verified',sum(count.values()),'examples in',len(count),'families')
