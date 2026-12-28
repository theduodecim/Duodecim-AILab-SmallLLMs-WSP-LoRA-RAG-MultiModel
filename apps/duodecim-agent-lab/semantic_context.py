import json
import math
import re
from functools import lru_cache

from experiment import request


EMBEDDING_URL = "http://127.0.0.1:8093/v1/embeddings"


def cached_embeddings(send):
    @lru_cache(maxsize=256)
    def vectorize(text):
        _, response = send({"input": text})
        vector = response["data"][0]["embedding"]
        if not isinstance(vector, list) or not vector or len(vector) > 4096 or not all(
            type(value) in (int, float) and math.isfinite(value) for value in vector
        ):
            raise ValueError("Invalid embedding vector")
        return tuple(vector)

    return vectorize


embed = cached_embeddings(lambda body: request(EMBEDDING_URL, body))


def cosine(a, b):
    if len(a) != len(b):
        raise ValueError("Embedding dimensions differ")
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    return dot / (norm_a * norm_b) if norm_a and norm_b else 0.0


def tokens(text):
    return set(re.findall(r"\w+", text.casefold()))


def retrieve_context(query, messages, top_k=3, *, semantic=True, verbose=True,
                     max_candidates=None, embedding=None):
    candidates = {}

    for message in messages:
        if message.get("role") not in ("assistant", "tool"):
            continue
        content = message.get("content")
        if not content:
            continue
        if isinstance(content, str):
            content = content.removeprefix("Resultado de la herramienta:").strip()
            try:
                data = json.loads(content)
            except (ValueError, TypeError):
                continue
        else:
            data = content

        records = data if isinstance(data, list) else [data]
        for record in records:
            if not isinstance(record, dict) or "error" in record:
                continue
            space, record_id = record.get("spaceId"), record.get("id")
            if not isinstance(record_id, str) or not record_id or (space is not None and not isinstance(space, str)):
                continue
            key = (space, record_id)
            candidates[key] = record

    if not candidates:
        if verbose:
            print("[RAG] No structured records found", flush=True)
        return []

    vectorize = embedding if embedding is not None else embed
    query_vector = vectorize(query) if semantic else None
    query_tokens = tokens(query)
    records = list(candidates.values())
    if max_candidates is not None:
        records = records[-max_candidates:]
    ranked = []

    for record in records:
        name = str(record.get("title") or record.get("name") or "")
        text = json.dumps(record, ensure_ascii=False)
        name_tokens = tokens(name)
        lexical = len(query_tokens & name_tokens) / max(len(name_tokens), 1)
        similarity = cosine(query_vector, vectorize(name or text)) if query_vector else 0.0
        exact = bool(name and name.casefold() in query.casefold())
        score = 0.7 * lexical + 0.3 * similarity + (1.0 if exact else 0.0)
        ranked.append((score, text))

    ranked.sort(key=lambda item: item[0], reverse=True)
    selected = ranked[:top_k]
    if verbose:
        for score, text in selected:
            print(f"[RAG] score={score:.4f} {text[:300]}", flush=True)
    return [text for _, text in selected]
