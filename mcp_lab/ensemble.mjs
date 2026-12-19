import { readFile, readdir, writeFile } from "node:fs/promises";

const dir = "mcp_lab/results";

const files = (await readdir(dir))
    .filter(f => f.startsWith("benchmark-") && f.endsWith(".json"))
    .sort();

const source = files.at(-1);

if (!source) throw new Error("No benchmark found");

const data = JSON.parse(
    await readFile(`${dir}/${source}`, "utf8")
);

const C = data.results.C_bilingual.rows;
const D = data.results.D_multivector.rows;

const experiments = [];

for (let i = 0; i <= 10; i++) {
    const weight = i / 10;

    const rows = C.map((c, j) => {
        const d = D[j];

        if (c.query !== d.query) {
            throw new Error("Query mismatch");
        }

        const ranking = c.ranking.map((t, rankC) => {
            const rankD = d.ranking.findIndex(
                x => x.tool === t.tool
            );

            return {
                tool: t.tool,
                score: weight / (rankC + 1) +
                    (1 - weight) / (rankD + 1)
            };
        }).sort((a,b) => b.score - a.score);

        return {
            query: c.query,
            expected: c.expected,
            predicted: ranking[0].tool,
            rank: c.expected
                ? ranking.findIndex(t => t.tool === c.expected) + 1
                : null,
            ranking
        };
    });

    const valid = rows.filter(r => r.expected);

    experiments.push({
        weightC: weight,
        weightD: 1 - weight,
        top1: valid.filter(r => r.rank === 1).length / valid.length,
        top3: valid.filter(r => r.rank <= 3).length / valid.length,
        rows
    });
}

experiments.sort((a,b) =>
    b.top1 - a.top1 || b.top3 - a.top3
);

console.table(experiments.map(e => ({
    bilingual: (e.weightC * 100).toFixed(0) + "%",
    multivector: (e.weightD * 100).toFixed(0) + "%",
    top1: (e.top1 * 100).toFixed(2) + "%",
    top3: (e.top3 * 100).toFixed(2) + "%"
})));

const best = experiments[0];

console.log("Best exploratory configuration:");

console.table(best.rows.map(r => ({
    query: r.query,
    expected: r.expected || "NONE",
    predicted: r.predicted,
    rank: r.rank
})));

await writeFile(
    `${dir}/ensemble-${source}`,
    JSON.stringify({source, experiments}, null, 2)
);
