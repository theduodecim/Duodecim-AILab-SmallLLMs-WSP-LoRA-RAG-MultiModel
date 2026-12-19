import { readFile, readdir, writeFile } from "node:fs/promises";

const dir = "mcp_lab/results";
const files = (await readdir(dir)).sort();

async function load(prefix) {
    const file = files.filter(
        f => f.startsWith(prefix) && f.endsWith(".json")
    ).at(-1);

    if (!file) throw new Error("Missing dataset: " + prefix);

    const data = JSON.parse(
        await readFile(`${dir}/${file}`, "utf8")
    );

    return data.results.H_semantic_lexical_fixed.rows;
}

const train = await load("benchmark-queries-").catch(
    () => load("benchmark-2026-")
);

const test = await load("benchmark-validation-");

function evaluate(rows, threshold, margin) {
    let correct = 0;
    let wrong = 0;
    let rejected = 0;
    let falseAccept = 0;
    let trueReject = 0;

    for (const r of rows) {
        const accept = r.score >= threshold &&
                       r.margin >= margin;

        if (!accept) {
            if (r.expected) rejected++;
            else trueReject++;
        } else if (!r.expected) {
            falseAccept++;
        } else if (r.predicted === r.expected) {
            correct++;
        } else {
            wrong++;
        }
    }

    const accepted = correct + wrong + falseAccept;

    return {
        threshold,
        margin,
        correct,
        wrong,
        rejected,
        falseAccept,
        trueReject,
        coverage: accepted / rows.length,
        precision: accepted ? correct / accepted : 0
    };
}

const trials = [];

for (let s = 40; s <= 95; s += 5) {
    for (let m = 0; m <= 20; m += 2) {
        trials.push(evaluate(train, s/100, m/100));
    }
}

trials.sort((a,b) =>
    (b.correct - 2*b.wrong - 3*b.falseAccept) -
    (a.correct - 2*a.wrong - 3*a.falseAccept)
);

const best = trials[0];
const validation = evaluate(
    test, best.threshold, best.margin
);

console.log("CALIBRATION");
console.table([best]);

console.log("VALIDATION");
console.table([validation]);

await writeFile(
    `${dir}/rejection-fixed-results.json`,
    JSON.stringify({best, validation, trials}, null, 2)
);

