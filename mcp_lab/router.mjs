import { embed as defaultEmbed, cosine } from "./embeddings.mjs";

const descriptions = {
    new_song: "Start a blank song. Iniciar una cancion vacia.",
    set_song_info: "Edit title or artist. Editar titulo o artista.",
    get_song: "Read current song state. Leer estado de la cancion.",
    save_song: "Export music to Guitar Pro file. Exportar partitura.",
    create_track: "Add a guitar or bass track. Crear pista instrumental.",
    list_tracks: "Enumerate existing tracks. Listar pistas existentes.",
    set_tuning: "Modify string tuning. Modificar afinacion de cuerdas.",
    add_measure: "Append a musical bar. Anadir un compas musical.",
    set_tempo: "Modify beats per minute BPM. Modificar tempo.",
    set_time_signature: "Modify meter and rhythm signature. Cambiar metrica.",
    add_beats: "Insert rhythmic notes and effects. Insertar notas y efectos.",
    clear_measure: "Delete beats from a bar. Eliminar notas de un compas.",
    tuxguitar_ping: "Check Java bridge availability. Verificar conexion Java."
};

const strategies = {
    A_name: t => t.name.replaceAll("_", " "),
    B_original: t => t.name.replaceAll("_", " ") + " " + t.description,
    C_bilingual: t => t.name.replaceAll("_", " ") + " " +
        (descriptions[t.originalName ?? t.name] || t.description || "")
};

strategies.D_multivector = t => [
    t.name.replaceAll("_", " "),
    ...(descriptions[t.originalName ?? t.name] || t.description || "")
        .split(".")
        .map(x => x.trim())
        .filter(Boolean)
];


function tokenize(text) {
    const stop = new Set([
        "a", "the", "to", "of", "with", "and",
        "de", "la", "el", "un", "una", "con",
        "los", "las", "y", "en"
    ]);

    return [...new Set(
        text.toLowerCase()
            .normalize("NFD")
            .replace(/[\\u0300-\\u036f]/g, "")
            .split(/[^a-z0-9]+/)
            .filter(x => x.length > 1 && !stop.has(x))
    )];
}

function lexical(query, document) {
    const q = tokenize(query);
    const d = new Set(tokenize(document));

    if (!q.length) return 0;

    return q.filter(x => d.has(x)).length / q.length;
}

strategies.F_semantic_lexical = strategies.C_bilingual;

strategies.G_lexical_only = strategies.C_bilingual;



export async function createRouter(tools, options = {}) {
    const embed = options.embed ?? defaultEmbed;
    const threshold = options.threshold ?? 0.65;
    const minMargin = options.margin ?? 0.02;

    const index = [];

    for (const tool of tools) {
        const text = strategies.C_bilingual(tool);

        index.push({
            name: tool.name,
            text,
            vector: await embed(text)
        });
    }

    return {
        async route(query) {
            const start = performance.now();
            const vector = await embed(query);
            const embedded = performance.now();

            const ranking = index.map(t => ({
                tool: t.name,
                score: cosine(vector, t.vector) +
                    0.35 * lexical(query, t.text)
            })).sort((a,b) => b.score - a.score);

            const best = ranking[0];
            const margin = best.score - ranking[1].score;

            const accepted =
                best.score >= threshold &&
                margin >= minMargin;

            const end = performance.now();

            return {
                candidate: best.tool,
                selected: accepted ? best.tool : null,
                accepted,
                score: best.score,
                margin,
                ranking,
                embeddingMs: embedded - start,
                rankingMs: end - embedded,
                totalMs: end - start
            };
        }
    };
}

