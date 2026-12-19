import { readFile, writeFile } from "node:fs/promises";
import { createRouter } from "./router.mjs";

async function load(path) {
    return JSON.parse(
        (await readFile(path, "utf8")).replace(/^\uFEFF/, "")
    );
}

const tools = await load("mcp_lab/datasets/tools.json");
const queries = await load("mcp_lab/datasets/queries.json");
const router = await createRouter(tools);

const summary = [];

function percentile(values, p) {
    const sorted = [...values].sort((a,b) => a-b);
    return sorted[Math.ceil(sorted.length * p) - 1];
}

for (const [query] of queries.slice(0,5)) {
    await router.route(query);
}

for (const concurrency of [1,2,4,8,16]) {
    const rows = [];
    let cursor = 0;
    const start = performance.now();

    await Promise.all(
        Array.from({length: concurrency}, async () => {
            while (cursor < 150) {
                const i = cursor++;
                const [query, expected] = queries[i % queries.length];

                try {
                    rows.push({
                        i, query, expected,
                        ...await router.route(query)
                    });
                } catch (error) {
                    rows.push({i, query, expected, error: error.message});
                }
            }
        })
    );

    const elapsed = performance.now() - start;
    const valid = rows.filter(r => !r.error);
    const latency = valid.map(r => r.totalMs);
    const supported = valid.filter(r => r.expected);

    const result = {
        concurrency,
        requests: rows.length,
        errors: rows.length - valid.length,
        requestsPerSecond: valid.length / (elapsed / 1000),
        meanMs: latency.length ? latency.reduce((a,b)=>a+b,0)/latency.length : null,
        p95Ms: percentile(latency,0.95) ?? null,
        p99Ms: percentile(latency,0.99) ?? null,
        top1: supported.length
            ? supported.filter(r => r.candidate === r.expected).length / supported.length
            : null
    };

    summary.push({...result, rows});
    console.log(result);
}

const timestamp = new Date().toISOString().replace(/[:.]/g,"-");
const output = `mcp_lab/results/concurrency-${timestamp}.json`;

await writeFile(output, JSON.stringify({
    strategy: "F_semantic_lexical_legacy",
    serverSlots: Number(process.env.SMTR_SLOTS || 1),
    serverBatch: Number(process.env.SMTR_BATCH || 512),
    summary
},null,2));

console.table(summary.map(({rows,...r}) => r));
console.log("Saved:", output);


