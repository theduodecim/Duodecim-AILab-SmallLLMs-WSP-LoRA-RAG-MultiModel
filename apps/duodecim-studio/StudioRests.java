import app.tuxguitar.io.base.TGSongReaderHandle;
import app.tuxguitar.io.base.TGSongWriterHandle;
import app.tuxguitar.io.gtp.GP5InputStream;
import app.tuxguitar.io.gtp.GP5OutputStream;
import app.tuxguitar.io.gtp.GTPSettings;
import app.tuxguitar.song.factory.TGFactory;
import app.tuxguitar.song.models.TGSong;
import app.tuxguitar.song.models.TGNote;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.Comparator;

// The MCP bridge skips empty beats. Rebuild their positions with TuxGuitar's
// own rest voices, then describe the actual GP5 for comparison in Node.
class StudioRests {
    private static final TGFactory factory = new TGFactory();

    private static TGSong read(Path path) throws Exception {
        var reader = new TGSongReaderHandle();
        reader.setFactory(factory);
        try (var data = Files.newInputStream(path)) {
            reader.setInputStream(data);
            new GP5InputStream(new GTPSettings()).read(reader);
            return reader.getSong();
        }
    }

    private static void restore(TGSong song, String[] layout) {
        var track = song.getTrack(0);
        for (int i = 0; i < track.countMeasures(); i++) {
            var bar = track.getMeasure(i);
            var sounding = new ArrayList<>(bar.getBeats());
            sounding.removeIf(beat -> beat.getVoice(0).getNotes().isEmpty());
            var it = sounding.iterator();
            bar.getBeats().clear();
            long start = bar.getPreciseStart();
            // Positive values are note durations, negative values denote rests.
            for (String item : layout[i].split(",")) {
                String[] fields = item.split("/");
                int value = Integer.parseInt(fields[0]);
                var beat = value > 0 ? it.next() : factory.newBeat();
                if (value < 0) {
                    var voice = beat.getVoice(0);
                    voice.setEmpty(false);
                    voice.getDuration().setValue(-value);
                }
                for (int j = 1; j < fields.length; j++) {
                    var entry = fields[j].split(":");
                    int string = Integer.parseInt(entry[0]);
                    var note = beat.getVoice(0).getNotes().stream()
                        .filter(n -> n.getString() == string).findFirst().orElseThrow();
                    var fx = note.getEffect();
                    fx.setVibrato(entry[1].contains("v"));
                    fx.setTapping(entry[1].contains("k"));
                    fx.setAccentuatedNote(entry[1].contains("x"));
                }
                beat.setPreciseStart(start);
                bar.addBeat(beat);
                start += beat.getVoice(0).getDuration().getPreciseTime();
            }
            if (it.hasNext()) throw new IllegalArgumentException("Unexpected trailing notes");
        }
    }

    private static void describe(TGSong song) {
        var track = song.getTrack(0);
        for (var string : track.getStrings()) System.out.print(string.getValue() + " ");
        System.out.println();
        for (int i = 0; i < track.countMeasures(); i++) {
            var bar = track.getMeasure(i);
            var meter = bar.getTimeSignature();
            System.out.println(meter.getNumerator()+"/"+meter.getDenominator().getValue()+" "+bar.getTempo().getQuarterValue());
            for (var beat : bar.getBeats()) {
                var voice = beat.getVoice(0);
                System.out.print(voice.getDuration().getValue());
                var notes = new ArrayList<>(voice.getNotes());
                notes.sort(Comparator.comparingInt(TGNote::getString));
                for (var note : notes) {
                    var fx = note.getEffect();
                    System.out.print(" "+note.getString()+":"+note.getValue()
                        +(fx.isPalmMute()?"p":"")+(fx.isHammer()?"h":"")+(fx.isSlide()?"s":"")
                        +(fx.isStaccato()?"a":"")+(fx.isGhostNote()?"g":"")+(fx.isDeadNote()?"d":"")
                        +(fx.isTremoloPicking()?"t":"")+(fx.isLetRing()?"l":"")
                        +(fx.isVibrato()?"v":"")+(fx.isTapping()?"k":"")+(fx.isAccentuatedNote()?"x":""));
                }
                System.out.println();
            }
        }
    }

    public static void main(String[] args) throws Exception {
        var song = read(Path.of(args[0]));
        if (args.length == 3) {
            restore(song, args[2].split(";"));
            var output = Path.of(args[1]);
            try (var data = Files.newOutputStream(output, StandardOpenOption.CREATE_NEW)) {
                var writer = new TGSongWriterHandle();
                writer.setFactory(factory);
                writer.setSong(song);
                writer.setOutputStream(data);
                new GP5OutputStream(new GTPSettings()).write(writer);
            }
            song = read(output);
        }
        describe(song);
    }
}
