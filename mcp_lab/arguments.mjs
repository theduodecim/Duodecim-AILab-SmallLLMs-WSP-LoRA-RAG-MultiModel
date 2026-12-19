export function extractArguments(tool, query) {
    switch (tool) {
        case "tuxguitar_ping":
        case "get_song":
        case "list_tracks":
            return {};

        case "set_song_info": {
            const title = query.match(/(?:titulo|título|title)\s*[:=]\s*"([^"]+)"/i);
            const artist = query.match(/(?:artista|artist)\s*[:=]\s*"([^"]+)"/i);

            if (!title && !artist) return null;

            return {
                ...(title ? {title: title[1]} : {}),
                ...(artist ? {artist: artist[1]} : {})
            };
        }

        case "add_measure": {
            const signature = query.match(/(\d+)\s*\/\s*(\d+)/);
            const tempo = query.match(/(\d+)\s*bpm/i);

            if (!signature) return null;

            return {
                time_signature: [
                    Number(signature[1]),
                    Number(signature[2])
                ],
                ...(tempo ? {tempo: Number(tempo[1])} : {})
            };
        }

        case "set_tempo": {
            const measure = query.match(/(?:compas|compás|measure)\s+(\d+)/i);
            const tempo = query.match(/(\d+)\s*bpm/i);

            if (!measure || !tempo || Number(measure[1]) < 1) {
                return null;
            }

            return {
                measure_index: Number(measure[1]) - 1,
                bpm: Number(tempo[1])
            };
        }

        case "create_track": {
            const name = query.match(/"([^"]+)"/);
            const tuning = query.match(/7\s*(?:cuerdas|strings)/i);

            if (!name || !tuning) return null;

            return {
                name: name[1],
                tuning: [64, 59, 55, 50, 45, 40, 35]
            };
        }

        case "add_beats": {
            const track = query.match(/track-\d+/i);
            const measure = query.match(/(?:compas|compás|measure)\s+(\d+)/i);
            const frets = query.match(/trastes\s*:\s*([\d, ]+)$/i);

            if (!track || !measure || !frets) return null;

            const values = frets[1].split(",").map(x => x.trim());

            if (values.length !== 8 ||
                values.some(x => !/^\d+$/.test(x)) ||
                Number(measure[1]) < 1) return null;

            return {
                track_id: track[0],
                measure_index: Number(measure[1]) - 1,
                beats: values.map(fret => ({
                    duration: "eighth",
                    notes: [{
                        string: 7,
                        fret: Number(fret),
                        palmMute: true
                    }]
                }))
            };
        }

        case "save_song": {
            const file = query.match(/"([a-zA-Z0-9_-]+\.gp5)"/i);
            if (!file) return null;

            return {
                path: process.cwd() + "/mcp_lab/exports/" + file[1]
            };
        }

        default:
            return null;
    }
}


