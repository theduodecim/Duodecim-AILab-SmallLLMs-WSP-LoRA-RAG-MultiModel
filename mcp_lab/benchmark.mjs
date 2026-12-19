import { readFile, writeFile, mkdir } from "node:fs/promises";
import { embed, cosine } from "./embeddings.mjs";

async function load(path) {
    return JSON.parse(
        (await readFile(path, "utf8")).replace(/^\uFEFF/, "")
    );
}

const tools = await load("mcp_lab/datasets/tools.json");
const dataset = process.argv[2] || "queries";
const queries = await load(`mcp_lab/datasets/${dataset}.json`);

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
        (descriptions[t.name] || t.description || "")
};

strategies.D_multivector = t => [
    t.name.replaceAll("_", " "),
    ...(descriptions[t.name] || t.description || "")
        .split(".")
        .map(x => x.trim())
        .filter(Boolean)
];


function tokenize(text, fixed = false) {
    const stop = new Set([
        "a", "the", "to", "of", "with", "and",
        "de", "la", "el", "un", "una", "con",
        "los", "las", "y", "en"
    ]);

    return [...new Set(
        text.toLowerCase()
            .normalize("NFD")
            .replace(fixed ? /[\u0300-\u036f]/g : /[\\u0300-\\u036f]/g, "")
            .split(/[^a-z0-9]+/)
            .filter(x => x.length > 1 && !stop.has(x))
    )];
}

function lexical(query, document, fixed = false) {
    const q = tokenize(query, fixed);
    const d = new Set(tokenize(document, fixed));

    if (!q.length) return 0;

    return q.filter(x => d.has(x)).length / q.length;
}

strategies.F_semantic_lexical = strategies.C_bilingual;

strategies.G_lexical_only = strategies.C_bilingual;

strategies.H_semantic_lexical_fixed = strategies.C_bilingual;

strategies.I_lexical_fixed = strategies.C_bilingual;

const queryVectors = [];

console.log("Embedding test queries...");

for (const [query, expected] of queries) {
    queryVectors.push({
        query, expected,
        vector: await embed(query)
    });
}

const results = {};

for (const [strategy, represent] of Object.entries(strategies)) {
    console.log("\nTesting:", strategy);

    const index = [];

    for (const tool of tools) {
        index.push({
            name: tool.name,
            text: tool.name.replaceAll("_", " ") + " " +
                (descriptions[tool.name] || tool.description || ""),
            vectors: (strategy === "G_lexical_only" || strategy === "I_lexical_fixed")
                ? []
                : await Promise.all(
                [represent(tool)].flat().map(embed)
            )
        });
    }

    const rows = queryVectors.map(q => {
        const ranking = index.map(t => ({
            tool: t.name,
            score: (strategy === "G_lexical_only" || strategy === "I_lexical_fixed")
                ? lexical(q.query, t.text, strategy === "I_lexical_fixed")
                : Math.max(...t.vectors.map(v => cosine(q.vector, v))) +
                ((strategy === "F_semantic_lexical" || strategy === "H_semantic_lexical_fixed")
                    ? 0.35 * lexical(q.query, t.text, strategy === "H_semantic_lexical_fixed")
                    : 0)
        })).sort((a,b) => b.score - a.score);

        return {
            query: q.query,
            expected: q.expected,
            predicted: ranking[0].tool,
            score: ranking[0].score,
            margin: ranking[0].score - ranking[1].score,
            rank: q.expected
                ? ranking.findIndex(t => t.tool === q.expected) + 1
                : null,
            ranking
        };
    });

    const valid = rows.filter(r => r.expected);
    const invalid = rows.filter(r => !r.expected);

    const top1 = valid.filter(r => r.rank === 1).length;
    const top3 = valid.filter(r => r.rank > 0 && r.rank <= 3).length;

    results[strategy] = {
        top1: top1 / valid.length,
        top3: top3 / valid.length,
        validQueries: valid.length,
        invalidQueries: invalid.length,
        rows
    };

    console.table(rows.map(r => ({
        query: r.query,
        expected: r.expected || "NONE",
        predicted: r.predicted,
        rank: r.rank,
        score: r.score.toFixed(4)
    })));
}

console.log("\nBENCHMARK SUMMARY");

console.table(Object.entries(results).map(([name,r]) => ({
    strategy: name,
    top1: (r.top1 * 100).toFixed(2) + "%",
    top3: (r.top3 * 100).toFixed(2) + "%"
})));

await mkdir("mcp_lab/results", {recursive:true});

const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
const output = `mcp_lab/results/benchmark-${dataset}-${timestamp}.json`;

await writeFile(output, JSON.stringify({
    timestamp,
    model: "DuodecimModel-Next-Hybrid",
    pooling: "mean",
    dimensions: 1024,
    results
}, null, 2));

console.log("Results saved:", output);


