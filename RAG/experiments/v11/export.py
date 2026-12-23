"""Offline export of generated events only. Never opens source tabs or changes Studio."""
from pathlib import Path
import json, os, re, sys, itertools, hashlib
private = Path(__file__).resolve().parents[2] / "private"
sys.path.insert(0, str(private / "validation"))
import guitarpro as gp
from guitarpro import models as m

run = os.getenv("RAG_RUN", "v11b")
assert re.fullmatch(r"v11[-a-z0-9]*", run)
base = private / run
folder = base / "listen"
tuning = [64, 59, 55, 50, 45, 40]
flags = {"v": "vibrato", "p": "palmMute", "l": "letRing", "a": "accentuatedNote"}

def fingers(pitches, last):
    choices = [[(i+1, pitch-root) for i,root in enumerate(tuning) if 0 <= pitch-root <= 24] for pitch in pitches]
    def score(combo):
        frets = [f for _,f in combo]
        return 4*(max(frets)-min(frets)) + sum(frets)*0.4 + abs(last-frets[0])
    return min((c for c in itertools.product(*choices) if len(set(i for i,_ in c))==len(c)), key=score)

def make(title, bars, bpm):
    song = m.Song(title=title, tempo=bpm)
    track = song.tracks[0]
    track.name = "Guitar"
    track.channel.instrument = 29
    last = 0
    for i, events in enumerate(bars):
        if i:
            song.newMeasure()
        measure = track.measures[i]
        measure.header.number = i+1
        measure.header.start = 960+i*3840
        voice = measure.voices[0]
        for e in events:
            beat = m.Beat(voice)
            beat.start = measure.header.start + e["time"]*480
            beat.duration.value = 8//e["duration"]
            beat.status = m.BeatStatus.normal if e["pitches"] else m.BeatStatus.rest
            voice.beats.append(beat)
            if not e["pitches"]:
                continue
            fx = e["fx"]
            if fx == "t":
                beat.effect.slapEffect = m.SlapEffect.tapping
            for string,fret in fingers(e["pitches"], last):
                n = m.Note(beat, string=string, value=fret, type=m.NoteType.normal)
                last = fret
                if fx in flags:
                    setattr(n.effect, flags[fx], True)
                if fx == "r":
                    n.effect.tremoloPicking = m.TremoloPickingEffect(m.Duration(value=16))
                beat.notes.append(n)
    return song

def readback(song):
    track = song.tracks[0]
    assert [s.value for s in track.strings] == tuning
    result, tabs = [], []
    for bar in track.measures:
        assert bar.header.timeSignature.numerator==4 and bar.header.timeSignature.denominator.value==4
        events, frets = [], []
        for b in bar.voices[0].beats:
            pitches = sorted(n.realValue for n in b.notes)
            fx = ""
            if len(pitches)==2:
                fx = "q" if pitches[1]-pitches[0]==7 else "d"
            elif b.effect.slapEffect == m.SlapEffect.tapping:
                fx = "t"
            elif b.notes:
                effect = b.notes[0].effect
                fx = next((k for k,v in flags.items() if getattr(effect,v)), "")
                if effect.tremoloPicking:
                    fx = "r"
            events.append(dict(time=(b.start-bar.header.start)/480,duration=b.duration.time/480,pitches=pitches,fx=fx))
            frets.append([[n.string,n.value] for n in b.notes])
        result.append(events)
        tabs.append(frets)
    return result,tabs

def render(path):
    name = path.name.split("-")[0]
    assert re.fullmatch(r"\d\d[ABCDEFGHX]", name)
    bars = json.loads(path.read_text())["bars"]
    bpm = json.loads((base/f"ref-{name[:2]}.json").read_text())["s"]["bpm"]
    target = folder/(name+".gp5")
    if not target.exists():
        song = make(name,bars,bpm)
        gp.write(song,str(target),version=(5,1,0))
    song = gp.parse(str(target))
    assert song.tempo == bpm
    actual,tabs = readback(song)
    changes = []
    total = 0
    for i,(row,other) in enumerate(itertools.zip_longest(bars,actual,fillvalue=[])):
        for j,(x,y) in enumerate(itertools.zip_longest(row,other)):
            total += 1
            if x!=y:
                changes.append(dict(bar=i+1,event=j+1,before=x,after=y))
    return dict(file=target.name,sha256=hashlib.sha256(target.read_bytes()).hexdigest(),
                actual=actual,tabs=tabs,bpm=bpm,changes=changes,fidelity=1-len(changes)/total)

if __name__ == "__main__":
    if "--confirm" not in sys.argv:
        raise SystemExit("Pass --confirm for experimental GP5 export")
    folder.mkdir(exist_ok=True)
    for path in sorted(base.glob("??[ABCDEFGHX]-music.json")):
        name = path.name.split("-")[0]
        try:
            data = render(path)
            print(name, data["fidelity"])
        except Exception as e:
            print(name,type(e).__name__,str(e)[:90])
            data = {"error":type(e).__name__}
        (base/(name+"-gp5.json")).write_text(json.dumps(data))
