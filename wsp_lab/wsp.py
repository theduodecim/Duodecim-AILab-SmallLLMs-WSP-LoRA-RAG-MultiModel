"""Inspect the pinned LFM2.5 GGUF and edit only explicitly selected weights."""
import argparse
import hashlib
import json
import math
import struct
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "models/LFM2.5-350M-Q4_K_M.gguf"
SHA = "7e6f72643caafc9a68256686638c4d7916f2cec76d1df478d4c3ddcd95a6aed4"


def parse(f):
    def read(fmt):
        return struct.unpack("<" + fmt, f.read(struct.calcsize("<" + fmt)))[0]

    def string():
        return f.read(read("Q")).decode("utf-8")

    def value(t):
        if t == 8:
            return string()
        if t == 9:
            subtype, n = read("I"), read("Q")
            return [value(subtype) for _ in range(n)]
        return read("BbHhIif?xxQqd"[t])

    if f.read(4) != b"GGUF" or read("I") != 3:
        raise ValueError("Expected GGUF v3")
    count, pairs = read("Q"), read("Q")
    meta = {string(): value(read("I")) for _ in range(pairs)}
    tensors = {}
    for _ in range(count):
        name = string()
        shape = tuple(read("Q") for _ in range(read("I")))
        tensors[name] = (shape, read("I"), read("Q"))
    alignment = meta.get("general.alignment", 32)
    start = (f.tell() + alignment - 1) // alignment * alignment
    return meta, {k: (s, t, start + off) for k, (s, t, off) in tensors.items()}


def inspect(meta, tensors):
    for key, value in meta.items():
        print(key, len(value) if isinstance(value, list) else str(value)[:140])
    tokens = meta["tokenizer.ggml.tokens"]
    print("Fences", [(i, x) for i, x in enumerate(tokens) if x.startswith(chr(96)*3)])
    print("Parameters", sum(math.prod(s) for s, _, _ in tensors.values()))
    print("Types", Counter(t for _, t, _ in tensors.values()))
    for k, v in tensors.items():
        if not k.startswith("blk.") or k.startswith("blk.0.") or "attn_q" in k:
            print(k, v)


def q6_nonzero(block):
    # Q6_K packs 256 signed values as low nibbles plus two high bits,
    # then 16 signed group scales and one FP16 super-block multiplier.
    count = 0
    for i in range(256):
        half, j = divmod(i, 128)
        lane, col = divmod(j, 32)
        low = block[64 * half + 32 * (lane % 2) + col] >> (4 * (lane // 2))
        high = block[128 + 32 * half + col] >> (2 * lane)
        q = ((low & 15) | ((high & 3) << 4)) - 32
        count += int(q != 0 and block[192 + i // 16] != 0)
    return count


def build(meta, tensors, version):
    name = "token_embd.weight"
    shape, dtype, start = tensors[name]
    if (shape, dtype) != ((1024, 65536), 14) or "output.weight" in tensors:
        raise ValueError("Expected tied Q6_K table")
    token = chr(96) * 3
    row = meta["tokenizer.ggml.tokens"].index(token)
    target = SOURCE.with_name(f"Duodecim-LFM-350M-WSP-{version}.gguf")
    data = bytearray(SOURCE.stat().st_size)
    with SOURCE.open("rb") as f:
        f.readinto(data)
    if hashlib.sha256(data).hexdigest() != SHA:
        raise ValueError("Unexpected original SHA-256")
    edits = []
    if version == "v1":
        details = dict(tensor=name, row=row, token=token, scale_factor=0.80)
        for i in range(4):
            offset = start + (row * 4 + i) * 210
            block = data[offset:offset + 210]
            before = struct.unpack_from("<e", block, 208)[0]
            struct.pack_into("<e", data, offset + 208, before * 0.80)
            after = struct.unpack_from("<e", data, offset + 208)[0]
            if not 0 < abs(after) < abs(before):
                raise ValueError("Unexpected scale")
            edits.append(dict(offset=offset + 208, before=before, after=after,
                              changed=q6_nonzero(block)))
    else:
        details = dict(scale_factor=0.90, dtype="F32")
        for layer in (10, 12, 14):
            key = f"blk.{layer}.attn_q_norm.weight"
            shape, dtype, offset = tensors[key]
            if (shape, dtype) != ((64,), 0):
                raise ValueError("Expected a 64-dimensional float query norm")
            original = struct.unpack_from("<64f", data, offset)
            struct.pack_into("<64f", data, offset, *(x * 0.90 for x in original))
            new = struct.unpack_from("<64f", data, offset)
            edits.append(dict(tensor=key, offset=offset,
                              changed=sum(x != y for x, y in zip(original, new)),
                              rms_before=math.sqrt(sum(x*x for x in original)/64),
                              rms_after=math.sqrt(sum(x*x for x in new)/64)))
    digest = hashlib.sha256(data).hexdigest()
    if not target.exists():
        with target.open("xb") as f:
            f.write(data)
    if hashlib.sha256(target.read_bytes()).hexdigest() != digest:
        raise ValueError("Existing output differs, refusing overwrite")
    with SOURCE.open("rb") as f:
        for edit in edits:
            off = edit["offset"]
            width = 2 if version == "v1" else 256
            f.seek(off)
            data[off:off + width] = f.read(width)
    if hashlib.sha256(data).hexdigest() != SHA:
        raise ValueError("Round trip failed")
    report = dict(original=SHA, model=target.name, sha256=digest, bytes=len(data),
                  **details, edits=edits,
                  changed_weights=sum(e["changed"] for e in edits))
    print(json.dumps(report, indent=2))
    Path(__file__).with_name(f"wsp-{version}.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["inspect", "v1", "v2"])
    action = parser.parse_args().action
    with SOURCE.open("rb") as f:
        meta, tensors = parse(f)
    if action == "inspect":
        inspect(meta, tensors)
    else:
        build(meta, tensors, action)
