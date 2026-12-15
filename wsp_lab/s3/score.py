"""Closed tasks only. Never infer open-ended factual correctness from word overlap."""
from runtime import *
import unicodedata
from collections import Counter

def clean(s):
    return unicodedata.normalize("NFC",str(s).strip())

def unwrap(s):
    fence=chr(96)*3
    m=re.fullmatch(fence+r"(?:json|markdown|txt|text)?\s*([\s\S]*?)\s*"+fence,s,re.I)
    return m[1].strip() if m else s

def grade(c,response):
    raw=clean(response["raw"])
    s=unwrap(raw)
    fmt=c["fmt"]
    want=c["expected"]
    syntax=False
    invalid=False
    if fmt=="json":
        try:
            got=lab.strict_json(s)
            invalid=not isinstance(got,dict)
        except ValueError:
            got={};invalid=True
        if invalid:got={}
        syntax=not invalid and raw==s
        matched=[key for key,v in want.items() if key in got and lab.equal(v,got[key])]
        errors=[key for key in want if key in got and key not in matched]
        omitted=[k for k in want if k not in got]
        extra=sorted(set(got)-set(want))
        n=len(matched)
        req=n
    else:
        if fmt=="text":
            syntax=bool(re.fullmatch(r"[\wáéíóúñü-]+",raw,re.I))
            got=[s] if s else []
            # A unique explicit conclusion is recoverable even when the format fails.
            boxed=re.findall(r"\\boxed\{(-?\d+)\}",s)
            bold=re.fullmatch(r'(?:La (?:palabra|respuesta) es )?\*\*"?([\w-]+)"?\*\*\.?',s)
            if len(boxed)==1 and want[0].lstrip("-").isdigit():got=boxed
            elif bold:got=[bold[1]]
        elif fmt=="csv":
            syntax=bool(re.fullmatch(r"[\w-]+(?:\s*,[ \t]*[\w-]+)+",raw)) and "\n" not in raw
            got=[clean(x) for x in s.split(",") if x.strip()]
        elif fmt in ("lines","md"):
            chunks=[x.strip() for x in s.splitlines() if x.strip()]
            syntax=bool(chunks) and raw==s and all(bool(re.match(r"^[-*+] ",x))==(fmt=="md") for x in chunks)
            if fmt=="md": syntax=syntax and all(x.startswith("- ") for x in chunks)
            got=[re.sub(r"^[-*+] ","",x) for x in chunks]
        else: raise ValueError(fmt)
        # Multiset matches measure factual preservation. Ordered matches also test instructions.
        matched=list((Counter(want)&Counter(got)).elements())
        missing=list((Counter(want)-Counter(got)).elements())
        unexpected=list((Counter(got)-Counter(want)).elements())
        n=len(matched)
        req=sum(x==y for x,y in zip(got,want))
        # A contradictory value requires an identifiable slot, never just extraneous prose.
        if fmt=="text":
            errors=unexpected if (syntax or len(boxed)==1 or bold) and missing else []
        elif fmt=="csv":
            errors=unexpected[:len(missing)] if syntax else []
        else:
            errors=[x for x in unexpected if any(x.split(" | ")[0]==m.split(" | ")[0] for m in missing)]
        omitted=[x for x in missing if not errors] if fmt=="text" else missing
        extra=list((Counter(unexpected)-Counter(errors)).elements())
    total=len(want)
    semantic=(n==total and req==total and not extra and not errors)
    full=semantic and req==total and syntax and response["finish"]=="stop"
    return dict(id=c["id"],group=c["group"],facts=n,atoms=total,requirements=req,
                coverage=req/total,factual=n/total,semantic=semantic,strict=full,format=syntax,
                conflict=bool(errors),wrong=errors,missing=omitted,unverified=extra,parse_error=invalid)

def avg(xs):
    return round(statistics.mean(xs),6) if xs else None

def summary(rows):
    return dict(n=len(rows),strict=sum(x["strict"] for x in rows),semantic=sum(x["semantic"] for x in rows),
        factual=avg([x["factual"] for x in rows]),coverage=avg([x["coverage"] for x in rows]),
        format=sum(x["format"] for x in rows),conflict=sum(x["conflict"] for x in rows),
        omitted=sum(bool(x["missing"]) for x in rows),unverified=sum(bool(x["unverified"]) for x in rows),
        sd=round(statistics.stdev(x["coverage"] for x in rows),5) if len(rows)>1 else 0)

def compare(a,b):
    delta=[x["coverage"]-y["coverage"] for x,y in zip(a,b)]
    return dict(pp=round(100*avg(delta),4),sd_pp=round(100*statistics.stdev(delta),3),
        won=[x["id"] for x,y in zip(a,b) if x["strict"] and not y["strict"]],
        lost=[x["id"] for x,y in zip(a,b) if not x["strict"] and y["strict"]],
        improved=[x["id"] for x,y in zip(a,b) if x["coverage"]>y["coverage"]],
        worsened=[x["id"] for x,y in zip(a,b) if x["coverage"]<y["coverage"]])

def summarize(v,suite="dev"):
    data=read(H/f"{suite}-{v}.json")
    tests=read(H/f"{suite}.json")
    assert data["config"]["suite"]==digest(tests)
    assert [r["id"] for r in data["rows"]]==[c["id"] for c in tests]
    graded=[grade(c,r) for c,r in zip(tests,data["rows"])]
    longs=[r for r,x in zip(data["rows"],graded) if x["strict"] and r["generated"]>=256]
    result=dict(**summary(graded),by_group={k:summary([x for x in graded if x["group"]==k])
                for k in dict.fromkeys(x["group"] for x in graded)},graded=graded,
                capped=[r["id"] for r in data["rows"] if r["finish"]=="length"],
                sustained={r["id"]:round(r["timing"]["predicted_per_second"],2) for r in longs},
                prompt_tps=avg([r["timing"]["prompt_per_second"] for r in data["rows"]]),
                wall_ms=round(statistics.median(r["wall_ms"] for r in data["rows"]),2),vram=data["vram_mib"])
    if suite=="dev":
        hist=data["historical"]["summary"]
        result.update(history=hist["correct"],categories={k:r["correct"] for k,r in hist["categories"].items()},
                      tg=round(data["speed"][1]["avg_ts"],2),tg_sd=round(data["speed"][1]["stddev_ts"],2))
    return result

def eligible(e,ref):
    return (e["history"]>=43 and all(e["categories"][k]>=n for k,n in
        dict(math=1,logic=21,instruction=10,text=11).items()) and e["tg"]>=200 and
        e["coverage"]>=ref["coverage"]+.10-1e-6 and e["factual"]>ref["factual"] and
        e["semantic"]>=ref["semantic"] and e["conflict"]<=ref["conflict"] and
        bool(e["sustained"]) and min(e["sustained"].values())>=200)

def ranking(e):
    return (e["coverage"],e["semantic"],-e["conflict"],e["history"],e["strict"],e["tg"])

if __name__=="__main__":
    for v in sys.argv[1:]:
        e=summarize(v)
        print(v,{k:x for k,x in e.items() if k not in ("by_group","graded")})
        print({k:(x["strict"],x["coverage"]) for k,x in e["by_group"].items()})

