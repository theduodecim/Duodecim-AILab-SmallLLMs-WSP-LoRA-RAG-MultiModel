"""NG-1. Closed tasks, local deterministic checks. Never execute model output."""
from pathlib import Path
import hashlib
import json
import re
import unicodedata

HERE=Path(__file__).resolve().parent
VERSION="NG-1"

def cases(split):
    if split not in ("dev","final"):
        raise ValueError("Expected dev or final")
    path=HERE/(split+".json")
    raw=path.read_bytes()
    lock=HERE/"freeze.json"
    if lock.exists():
        files=json.loads(lock.read_bytes())["files"]
        for file in (path, HERE/"__init__.py"):
            if hashlib.sha256(file.read_bytes()).hexdigest()!=files[file.name]:
                raise ValueError(f"Suite drift: {file.name}")
    return json.loads(raw)

def unique(pairs):
    out={}
    for key,value in pairs:
        if key in out:raise ValueError("Duplicate field")
        out[key]=value
    return out

def reject(_):
    raise ValueError("Nonstandard JSON value")

def normalize(text):
    return unicodedata.normalize("NFC",text.strip())

def same(x,y):
    return type(x) is type(y) and x==y

def cells(line):
    return [x.strip() for x in line.strip("|").split("|")]

def grade(case,text):
    """strict assesses content, order and surface. Check API finish_reason separately."""
    kind=case["kind"]
    gold=case["expected"]
    if isinstance(gold,dict):
        wanted=gold
    elif kind=="table":
        wanted={(r,c):v for r,row in enumerate(gold) for c,v in enumerate(row)}
    elif isinstance(gold,list):
        wanted=dict(enumerate(gold))
    else:
        wanted={0:gold}
    got={}
    shape=False
    residue=0
    reason=""
    wrapped=False
    if not isinstance(text,str) or len(text)>32768:
        text=""
        reason="oversize_or_invalid"
    raw=normalize(text)
    fence=re.fullmatch(r"\x60{3}(?:json|markdown|md|txt|text)?[ \t]*\n(.*)\n\x60{3}",raw,re.S|re.I)
    if fence:
        raw=normalize(fence[1]);wrapped=True
    lines=[x.strip() for x in raw.splitlines()]
    if raw:
        if kind in ("word","enum","integer"):
            match=re.fullmatch(r"(?:\*\*(.+?)\*\*|\x60([^\x60]+)\x60|\\boxed\{([^{}]+)\})",raw)
            if match:
                raw=next(x for x in match.groups() if x is not None)
                wrapped=True
            if kind=="integer":
                if re.fullmatch(r"-?(?:0|[1-9][0-9]{0,30})",raw):
                    got[0]=int(raw);shape=True
            elif kind=="word":
                if re.fullmatch(r"[\w-]+",raw):
                    got[0]=raw;shape=True
            elif raw in case["choices"]:
                got[0]=raw;shape=True
            if not got:reason="unparsed_scalar"
        elif kind=="json":
            try:
                obj=json.loads(raw,object_pairs_hook=unique,parse_constant=reject,parse_float=reject)
                if isinstance(obj,dict):
                    got=obj
                    shape=set(got)==set(wanted)
                else:reason="not_object"
            except (ValueError,RecursionError,OverflowError):reason="malformed_or_duplicate"
        elif kind=="record":
            parts=[line.partition(":") for line in lines]
            shape=all(sep and value.startswith(" ") and value.strip() for _,sep,value in parts)
            labels=[]
            for label,sep,value in parts:
                label=label.strip()
                if not sep or not value.strip():
                    residue+=1
                    continue
                labels.append(label)
                if label in got:
                    got[label]=None
                    residue+=1
                else:got[label]=value.strip()
            shape=shape and labels==list(wanted)
        elif kind in ("bullets","lines"):
            shape=len(lines)==len(wanted) and all(lines)
            for i,line in enumerate(lines):
                mark=re.match(r"^[-+*] +",line)
                if (kind=="bullets" and not line.startswith("- ")) or (kind=="lines" and mark):shape=False
                if line:got[i]=line[mark.end():] if mark else line
        elif kind=="table":
            head=case["headers"]
            width=len(head)
            if len(lines)>=2:
                header=cells(lines[0])
                separator=cells(lines[1])
                divider=len(separator)==width and all(re.fullmatch(r":?-{3,}:?",t) for t in separator)
                shape=(header==head and divider and len(lines)==len(gold)+2 and
                       all(x.startswith("|") and x.endswith("|") and "||" not in x for x in lines))
                for i,line in enumerate(lines[2:]):
                    row=cells(line)
                    if len(row)!=width:shape=False
                    for j,val in enumerate(row):
                        if val:got[i,j]=val
                if not divider:residue+=1
            else:reason="missing_table"
        else:
            raise ValueError("Unknown task format")
    elif not reason:reason="empty"
    correct=sum(k in got and same(got[k],v) for k,v in wanted.items())
    missing=sum(k not in got for k in wanted)
    wrong=len(wanted)-missing-correct
    extra=sum(k not in wanted for k in got)+residue
    semantic=correct==len(wanted) and extra==0
    fmt=bool(shape) and not wrapped
    return dict(strict=semantic and fmt,coverage=correct/len(wanted),format=fmt,
                conflict=bool(wrong),correct_atoms=correct,atoms=len(wanted),omitted=missing,
                wrong=wrong,extra=extra,semantic=semantic,wrapped=wrapped,
                unparsed=bool(reason),error=reason or None)
