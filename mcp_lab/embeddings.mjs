const endpoint = process.env.EMBEDDINGS_URL ||
    "http://127.0.0.1:8091/v1/embeddings";

export async function embed(text, {url = endpoint, signal, redirect} = {}) {
    const response = await fetch(url, {
        signal, redirect,
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({input: text})
    });

    if (!response.ok) {
        throw new Error(await response.text());
    }

    const data = await response.json();
    const vector = data.data[0].embedding;

    if (vector.length !== 1024 || !vector.every(Number.isFinite)) {
        throw new Error("Invalid embedding vector");
    }

    return vector;
}

export function cosine(a, b) {
    if (a.length !== b.length) {
        throw new Error("Vector dimension mismatch");
    }

    const dot = a.reduce((s,v,i) => s + v*b[i], 0);
    const na = Math.sqrt(a.reduce((s,v) => s + v*v, 0));
    const nb = Math.sqrt(b.reduce((s,v) => s + v*v, 0));

    if (!na || !nb) throw new Error("Zero vector");

    return dot / (na * nb);
}
