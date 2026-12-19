import { readFile, writeFile } from "node:fs/promises";
import { createRouter } from "./router.mjs";

const load = async path => JSON.parse(
    (await readFile(path, "utf8")).replace(/^\uFEFF/, "")
);

const tools = await load("mcp_lab/datasets/tools.json");
const queries = await load("mcp_lab/datasets/queries.json");

const router = await createRouter(tools);

console.log("Warming up...");

for (const [query] of queries.slice(0, 5)) {
    await router.route(query);
}

const rows = [];

for (let round = 0; round < 5; round++) {
    for (const [query, expected] of queries) {
        rows.push({
            query,
            expected,
            ...await router.route(query)
        });
    }
}

function stats(key) {
    const v = rows.map(r => r[key]).sort((a,b) => a-b);

    return {
        min: v[0],
        mean: v.reduce((a,b) => a+b, 0) / v.length,
        p50: v[Math.ceil(v.length * .50)-1],
        p95: v[Math.ceil(v.length * .95)-1],
        p99: v[Math.ceil(v.length * .99)-1],
        max: v.at(-1)
    };
}

const result = {
    strategy: "F_semantic_lexical_legacy",
    requests: rows.length,
    threshold: 0.65,
    margin: 0.02,
    embedding: stats("embeddingMs"),
    ranking: stats("rankingMs"),
    total: stats("totalMs"),
    requestsPerSecond: 1000 / stats("totalMs").mean,
    rows
};

console.table({
    embedding: result.embedding,
    ranking: result.ranking,
    total: result.total
});

console.log("Requests/sec:", result.requestsPerSecond);

const output = "mcp_lab/results/performance-hybrid-" +
    new Date().toISOString().replace(/[:.]/g, "-") + ".json";

await writeFile(output, JSON.stringify(result, null, 2));

console.log("Saved:", output);
