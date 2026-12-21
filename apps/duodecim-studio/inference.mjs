import {remoteChat} from './remote.mjs'
import { createRouter } from "../../mcp_lab/router.mjs";
import { embed } from "../../mcp_lab/embeddings.mjs";

const base = "http://127.0.0.1:8091";
const known = new Map([
    ["duodecim-lfm-350m-wsp-v10.gguf", "v10"],
    ["duodecimmodel-next-hybrid.gguf", "hybrid"]
]);

// Bilingual SMTR vocabulary for suggestions only. No MCP client or execution here.
const tools = ["set_song_info", "create_track", "add_measure", "set_tempo",
    "set_time_signature", "set_tuning", "add_beats", "save_song"].map(name => ({name}));

async function request(path, body) {
    const response = await fetch(base + path, {
        redirect: "error",
        signal: AbortSignal.timeout(body ? 15000 : 2000),
        ...(body && {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify(body)
        })
    });
    if (!response.ok) throw new Error("llama.cpp HTTP " + response.status);
    return response.json();
}

export const localEmbed = text => embed(text, {
    url: base + "/v1/embeddings",
    signal: AbortSignal.timeout(3000),
    redirect: "error"
});

export async function status() {
    // The existing launchers use the same port for two exclusive modes.
    const props = await request("/props").catch(() => null);
    const path = props?.model_path ||
        (await request("/v1/models").catch(() => null))?.data?.[0]?.id;
    const id = typeof path === "string" ? path.split(/[\\/]/).at(-1) : "";
    const model = known.get(id.toLowerCase()) ?? null;
    let embeddings = false;
    if (model) {
        embeddings = typeof props?.embeddings === "boolean" ? props.embeddings :
            await localEmbed("tempo").then(() => true, () => false);
    }
    return {model, embeddings, id};
}

export async function analyze(prompt, model) {
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 1000) {
        throw new Error("Escribí una consigna de hasta 1000 caracteres.");
    }
    if(model==="remote") return remoteChat(prompt);
    const active = await status();
    if (!active.model || model !== active.model) {
        throw new Error("El modelo seleccionado no está activo en el puerto 8091.");
    }

    const start = performance.now();
    const elapsed = () => Math.round(performance.now() - start);
    if (active.embeddings) {
        const router = await createRouter(tools, {embed: localEmbed});
        const route = await router.route(prompt);
        return {
            text: route.accepted ? "Sugerencia de SMTR sin ejecución." :
                "SMTR no encontró una herramienta con suficiente confianza.",
            ms: elapsed(), tool: route.selected, score: route.score
        };
    }

    return completion(active.id, 'Proponé una idea musical breve para guitarra en español. No ejecutes acciones.', prompt);
}

async function completion(id, system, prompt, options = {}) {
    const start = performance.now();
    const result = await request("/v1/chat/completions", {
        model: id,
        messages: [
            {role: "system", content: system},
            {role: "user", content: prompt}
        ],
        max_tokens: 96, temperature: 0.5, stream: false, ...options
    });
    const text = result.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) throw new Error("El modelo no devolvió texto.");
    const tokens = result.usage?.completion_tokens ?? null;
    const tps = result.timings?.predicted_per_second ?? null;
    return {text: text.trim(), inputTokens:result.usage?.prompt_tokens ?? null, ms: Math.round(performance.now() - start), tokens, tps, tool: null, score: null};
}

export async function structured(model, prompt, schema, seed, temperature) {
    if(model==="remote") return remoteChat(prompt,schema);
    const active = await status();
    if (!active.model || model !== active.model || active.embeddings) {
        throw Error("Iniciá el modelo elegido en modo texto antes de generar con IA.");
    }
    const system = "Compose an original guitar motif. Return only the requested JSON.";
    const result = await completion(active.id, system, prompt, {
        max_tokens: 128, seed, temperature,
        response_format: {type: "json_object", schema}
    });
    return {...result, id: active.id, system, prompt, temperature, schema};
}
