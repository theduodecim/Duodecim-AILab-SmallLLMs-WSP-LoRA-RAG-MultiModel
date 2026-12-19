import { performance } from "node:perf_hooks";
import { readFile, writeFile } from "node:fs/promises";
import { embed, cosine } from "./embeddings.mjs";

const load = async path =>
    JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));

const tools = await load("mcp_lab/datasets/tools.json");
const queries = await load("mcp_lab/datasets/queries.json");

function stats(values) {
    const sorted = [...values].sort((a,b) => a-b);
    const percentile = p =>
        sorted[Math.ceil(p * sorted.length) - 1];

    return {
        min: sorted[0],
        mean: sorted.reduce((a,b) => a+b, 0) / sorted.length,
        p50: percentile(0.50),
        p95: percentile(0.95),
        p99: percentile(0.99),
        max: sorted.at(-1)
    };
}

console.log("SMTR-09 Performance Benchmark");

const firstStart = performance.now();
await embed(queries[0][0]);
const firstRequest = performance.now() - firstStart;

console.log("Precomputing tool embeddings...");

const indexStart = performance.now();
const index = [];

for (const tool of tools) {
    index.push({
        name: tool.name,
        vector: await embed(
            tool.name.replaceAll("_", " ") + " " +
            tool.description
        )
    });
}

const indexingMs = performance.now() - indexStart;

console.log("Warming up...");

for (let i = 0; i < 5; i++) {
    await embed(queries[i][0]);
}

const rows = [];

console.log("Running 150 sequential requests...");

for (let round = 0; round < 5; round++) {
    for (const [query] of queries) {
        const start = performance.now();
        const vector = await embed(query);
        const embedded = performance.now();

        const ranking = index.map(t => ({
            tool: t.name,
            score: cosine(vector, t.vector)
        })).sort((a,b) => b.score-a.score);

        const end = performance.now();

        rows.push({
            query,
            embeddingMs: embedded-start,
            rankingMs: end-embedded,
            totalMs: end-start,
            candidate: ranking[0].tool
        });
    }
}

const result = {
    timestamp: new Date().toISOString(),
    requests: rows.length,
    tools: index.length,
    firstRequestMs: firstRequest,
    indexingMs,
    embedding: stats(rows.map(r => r.embeddingMs)),
    ranking: stats(rows.map(r => r.rankingMs)),
    total: stats(rows.map(r => r.totalMs)),
    requestsPerSecond: 1000 / stats(
        rows.map(r => r.totalMs)
    ).mean,
    rows
};

console.table({
    embedding: result.embedding,
    ranking: result.ranking,
    total: result.total
});

console.log("First request:", firstRequest.toFixed(2), "ms");
console.log("Indexing:", indexingMs.toFixed(2), "ms");
console.log("Requests/sec:", result.requestsPerSecond.toFixed(2));

const output = "mcp_lab/results/performance-" +
    new Date().toISOString().replace(/[:.]/g, "-") + ".json";

await writeFile(output, JSON.stringify(result, null, 2));

console.log("Results saved:", output);
