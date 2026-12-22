import app.tuxguitar.io.base.*;
import app.tuxguitar.io.gtp.*;
import app.tuxguitar.song.factory.TGFactory;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.nio.charset.StandardCharsets;

class MusicalReader {
    static TGSongReader reader(String ext, int first) {
        var settings = new GTPSettings();
        return switch(ext) {
            case "gp3" -> new GP3InputStream(settings);
            case "gp4" -> new GP4InputStream(settings);
            case "gp5" -> new GP5InputStream(settings);
            case "gtp" -> new GP2InputStream(settings);
            case "gpx" -> new app.tuxguitar.io.gpx.v6.GPXInputStream();
            case "gp" -> new app.tuxguitar.io.gpx.v7.GPXInputStream();
            case "mid","midi" -> new app.tuxguitar.io.midi.MidiSongReader(new app.tuxguitar.util.TGContext());
            case "tg" -> first == 80 ? new app.tuxguitar.io.tg.TGSongReaderImpl()
                                     : new app.tuxguitar.io.tg.v15.TGSongReaderImpl();
            default -> throw new IllegalArgumentException();
        };
    }
    static String clean(String s) { return s == null ? "" : s.replaceAll("\\p{Cntrl}", " "); }
    static void read(Path path, PrintWriter out) throws Exception {
        var handle = new TGSongReaderHandle();
        handle.setFactory(new TGFactory());
        handle.setContext(new TGSongStreamContext());
        try(var input = new BufferedInputStream(Files.newInputStream(path))) {
            input.mark(2);
            int first = input.read();
            input.reset();
            handle.setInputStream(input);
            reader(path.toString().replaceAll(".*\\.", "").toLowerCase(Locale.ROOT), first).read(handle);
        }
        var song = handle.getSong();
        out.println("S\t"+clean(song.getName())+"\t"+clean(song.getArtist())+"\t"+song.countMeasureHeaders());
        for(int i=0;i<song.countTracks();i++) {
            var t=song.getTrack(i);
            int program=-1;
            for(int j=0;j<song.countChannels();j++)
                if(song.getChannel(j).getChannelId()==t.getChannelId()) program=song.getChannel(j).getProgram();
            out.println("T\t"+clean(t.getName())+"\t"+(t.isPercussion()?128:program)+"\t"+t.getOffset()+"\t"+t.getStrings().stream().map(s->s.getValue()).toList());
            for(int j=0;j<t.countMeasures();j++) {
                var m=t.getMeasure(j);
                var ts=m.getTimeSignature();
                out.println("M\t"+m.getTempo().getQuarterValue()+"\t"+ts.getNumerator()+"/"+ts.getDenominator().getValue()+"\t"+m.isRepeatOpen()+"\t"+m.getRepeatClose()+"\t"+(m.getMarker()!=null));
                for(var b:m.getBeats()) for(int v=0;v<b.countVoices();v++) {
                    var voice=b.getVoice(v);
                    if(voice.isEmpty()) continue;
                    var line=new StringBuilder("B\t"+(b.getStart()-m.getStart())+"\t"+voice.getDuration().getTime()+"\t"+v+"\t"+b.getPickStroke().getDirection()+"\t"+(b.getChord()==null?"":clean(b.getChord().getName())));
                    for(var n:voice.getNotes()) {
                        var e=n.getEffect();
                        line.append("\t"+n.getString()+":"+n.getValue()+":"+
                            (e.isPalmMute()?"p":"")+(e.isHammer()?"h":"")+(e.isSlide()?"s":"")+
                            (e.isTapping()?"t":"")+(e.isBend()?"b":"")+(e.isVibrato()?"v":"")+
                            (e.isLetRing()?"l":"")+(e.isTremoloPicking()?"r":"")+(n.isTiedNote()?"i":"")+(e.isDeadNote()?"d":""));
                    }
                    out.println(line);
                }
            }
        }
    }
    public static void main(String[] args) throws Exception {
        var input=new BufferedReader(new InputStreamReader(System.in,StandardCharsets.UTF_8));
        var out=new PrintWriter(System.out,false,StandardCharsets.UTF_8);
        System.setOut(System.err);
        for(String file;(file=input.readLine())!=null;) {
            try { read(Path.of(file),out); out.println("OK"); }
            catch(Exception | LinkageError ex) { out.println("ERR "+ex.getClass().getSimpleName()); }
            out.flush();
        }
        System.exit(0);
    }
}
