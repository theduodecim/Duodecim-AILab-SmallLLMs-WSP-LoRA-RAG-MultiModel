import json
import math
import re
import urllib.request
from functools import lru_cache

EMBEDDING_URL = "http://127.0.0.1:8093/v1/embeddings"


@lru_cache(maxsize=256)
def embed(text):
    body = json.dumps(
        {"input": text},
        ensure_ascii=False
    ).encode("utf-8")

    request = urllib.request.Request(
        EMBEDDING_URL,
        data=body,
        headers={"Content-Type": "application/json"}
    )

    with urllib.request.urlopen(request, timeout=15) as response:
        return tuple(json.load(response)["data"][0]["embedding"])


def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))

    return dot / (norm_a * norm_b) if norm_a and norm_b else 0.0


def tokens(text):
    return set(re.findall(r"\w+", text.casefold()))


def retrieve_context(query, messages, top_k=3):
    candidates = {}

    for message in messages:
        if message.get("role") not in ("assistant", "tool"):
            continue

        content = message.get("content")

        if not content:
            continue

        if isinstance(content, str):
            content = content.removeprefix(
                "Resultado de la herramienta:"
            ).strip()

            try:
                data = json.loads(content)
            except (ValueError, TypeError):
                continue
        else:
            data = content

        records = data if isinstance(data, list) else [data]

        for record in records:
            if not isinstance(record, dict):
                continue

            if "error" in record or not record.get("id"):
                continue

            key = (record.get("spaceId"), record["id"])
            candidates[key] = record

    if not candidates:
        print("[RAG] No structured records found", flush=True)
        return []

    query_vector = embed(query)
    query_tokens = tokens(query)
    ranked = []

    for record in candidates.values():
        name = str(record.get("title") or record.get("name") or "")
        text = json.dumps(record, ensure_ascii=False)

        name_tokens = tokens(name)

        lexical = len(query_tokens & name_tokens) / max(
            len(name_tokens), 1
        )

        semantic = cosine(query_vector, embed(name or text))

        exact = bool(name and name.casefold() in query.casefold())

        score = (
            0.7 * lexical
            + 0.3 * semantic
            + (1.0 if exact else 0.0)
        )

        ranked.append((score, text))

    ranked.sort(key=lambda item: item[0], reverse=True)

    selected = ranked[:top_k]

    for score, text in selected:
        print(f"[RAG] score={score:.4f} {text[:300]}", flush=True)

    return [text for _, text in selected]