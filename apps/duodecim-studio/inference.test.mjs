import { test } from "node:test";
import assert from "node:assert/strict";
import { status, analyze } from "./inference.mjs";

const v10 = "Duodecim-LFM-350M-WSP-v10.gguf";
const hybrid = "DuodecimModel-Next-Hybrid.gguf";

function serve(t, handler) {
    return t.mock.method(globalThis, "fetch", async (url, options) => {
        assert.equal(new URL(url).origin, "http://127.0.0.1:8091");
        assert.equal(options.redirect, "error");
        assert.ok(options.signal instanceof AbortSignal);
        return handler(new URL(url).pathname, options.body && JSON.parse(options.body));
    });
}

test("offline and blank prompt cannot trigger generation", async t => {
    const fetch = serve(t, () => { throw new Error("offline"); });
    await assert.rejects(analyze(" ", "v10"), /consigna/);
    assert.equal(fetch.mock.callCount(), 0);
    assert.deepEqual(await status(), {model: null, embeddings: false, id: ""});
    await assert.rejects(analyze("riff", "v10"), /8091/);
});

test("unknown filenames and mismatched selection receive no user prompt", async t => {
    let model_path = "other-" + v10;
    const fetch = serve(t, () => Response.json({model_path, embeddings: false}));
    await assert.rejects(analyze("riff", "v10"), /8091/);
    model_path = hybrid;
    await assert.rejects(analyze("riff", "v10"), /8091/);
    assert.equal(fetch.mock.callCount(), 2);
});

test("V10 generation does not interpret model text as tool calls", async t => {
    serve(t, (path, body) => {
        if (path === "/props") return Response.json({model_path: "models\\" + v10});
        if (path === "/v1/embeddings") return new Response(null, {status: 501});
        assert.equal(path, "/v1/chat/completions");
        assert.equal(body.model, v10);
        assert.equal(body.messages.at(-1).content, "riff");
        return Response.json({choices: [{message: {content: " save_song "}}]});
    });
    const result = await analyze("riff", "v10");
    assert.equal(result.text, "save_song");
    assert.ok(result.ms >= 0);
    assert.equal(result.tool, null);
    assert.equal(result.score, null);
});

test("embeddings mode uses the SMTR router and rejects ambiguous queries", async t => {
    serve(t, (path, body) => {
        if (path === "/props") return new Response(null, {status: 404});
        if (path === "/v1/models") return Response.json({data: [{id: "models/" + hybrid}]});
        assert.equal(path, "/v1/embeddings");
        const embedding = Array(1024).fill(0);
        embedding[body.input.includes("tempo") ? 1 : 0] = 1;
        return Response.json({data: [{embedding}]});
    });
    assert.deepEqual(await status(), {id: hybrid, model: "hybrid", embeddings: true});
    const result = await analyze("tempo", "hybrid");
    assert.equal(result.tool, "set_tempo");
    assert.ok(result.score > 1); // Combined score, not a probability.
    assert.equal((await analyze("xyz", "hybrid")).tool, null);
});
