import json
import re
import uuid
from jsonschema import validate
from semantic_context import retrieve_context


def select_tool(trial, messages, tools, tool_choice=None, *, context=retrieve_context,
                verbose=True, ground_optional_ids=False):
    available = {
        item["function"]["name"]: item["function"]
        for item in tools
        if item.get("type") == "function"
    }

    if not available or tool_choice == "none":
        return None

    if not messages or messages[-1].get("role") == "tool":
        return None

    prompt = next(
        (m["content"] for m in reversed(messages) if m.get("role") == "user"),
        "",
    )

    if not isinstance(prompt, str):
        return None

    options = {"chat": "Answer without using tools."}

    for name, function in available.items():
        options[name] = function.get("description", name)

    if tool_choice == "required":
        options.pop("chat", None)

    if isinstance(tool_choice, dict):
        decision = tool_choice.get("function", {}).get("name")

        if decision not in available:
            raise ValueError("Unknown required tool")
    else:
        decision = trial.decide(
            "native_tool_selection",
            "Select the tool matching the requested action. "
            "Distinguish creating, reading, editing and listing.",
            prompt,
            options,
        )

    if verbose:
        print(f"[NATIVE][LAYA] {decision}", flush=True)

    if decision == "chat":
        return None

    function = available[decision]

    parameters = function.get(
        "parameters",
        {"type": "object", "properties": {}},
    )

    properties = parameters.get("properties", {})

    # Structured RAG for page editing
    if decision == "edit_space_page":
        records = [
            json.loads(item)
            for item in context(
                prompt,
                messages[:-1],
                top_k=3,
            )
        ]

        matches = [
            record
            for record in records
            if record.get("title")
            and record["title"].casefold() in prompt.casefold()
            and record.get("revision")
            and record.get("id")
            and record.get("spaceId")
        ]

        if len(matches) != 1:
            raise ValueError("Page not uniquely identified")

        page = matches[0]

        if verbose:
            print(
                f"[RAG][RESOLVED] {page['title']} "
                f"id={page['id']} "
                f"revision={page['revision']}",
                flush=True,
            )

        changes = json.loads(
            trial.hybrid(
                "edit_content",
                "Extract only the new replacement content "
                "requested by the user. "
                "Preserve it exactly. "
                "Do not copy the old content. "
                "Return only a JSON object.",
                prompt,
                {
                    "type": "object",
                    "properties": {
                        "content": {"type": "string"}
                    },
                    "required": ["content"],
                    "additionalProperties": False,
                },
            )
        )

        content = changes["content"]

        if not content or content not in prompt:
            raise ValueError("Unverified replacement content")

        arguments = {
            "id": page["id"],
            "spaceId": page["spaceId"],
            "expectedRevision": page["revision"],
            "title": page["title"],
            "parentId": page.get("parentId"),
            "content": content,
        }

    # Tools without arguments
    elif not properties:
        arguments = {}

    # Generic native tool argument generation
    else:
        # External search arguments describe only the current request; never attach workspace evidence.
        records = [] if decision in ("search_web", "read_public_page") else context(
            prompt, messages[:-1], top_k=3,
        )
        raw = trial.hybrid(
            "native_tool_arguments",
            "Extract arguments from the user request. "
            "Preserve exact titles, content and identifiers. "
            "Never invent identifiers or web URLs. "
            "Use JSON null for unknown nullable fields. "
            "Never use placeholders as IDs. For a page title, preserve the requested title exactly. "
            "For page reads with no title or identifier in the request or context, use JSON null. "
            "Return only a JSON object.",
            json.dumps(
                {
                    "request": prompt,
                    "properties": properties,
                    "context": records,
                },
                ensure_ascii=False,
            ),
            parameters,
        )

        arguments = json.loads(raw)
        if ground_optional_ids and decision == "search_web":
            queries = arguments.get("search_queries")
            if isinstance(queries, list) and all(isinstance(query, str) for query in queries):
                cleaned = [re.sub(r"^\W+", "", query).strip() for query in queries]
                arguments["search_queries"] = [query for query in cleaned if query] or [prompt[:200]]
        if ground_optional_ids and decision == "read_public_page":
            url = arguments.get("url")
            if not isinstance(url, str) or not url.startswith(("https://", "http://")) or url not in prompt:
                raise ValueError("A public page must be explicitly identified in the request")

        for key, definition in properties.items():
            nullable = "null" in definition.get(
                "type", []
            ) or any(
                item.get("type") == "null"
                for item in definition.get("anyOf", [])
            )

            value = arguments.get(key)

            if ground_optional_ids and nullable and key == "title" and decision == "read_space_page":
                if not isinstance(value, str) or not value.strip() or value.casefold() not in prompt.casefold():
                    arguments[key] = None

            if (ground_optional_ids and nullable and key.lower().endswith("id")
                    and isinstance(value, str)):
                explicit = re.search(rf"(?<![\w-]){re.escape(value)}(?![\w-])", prompt, re.IGNORECASE)
                grounded = any(json.loads(record).get(key) == value for record in records)
                if key != "id":
                    explicit = re.search(
                        rf'(?<!\w)(?i:{re.escape(key)})["\s:=]+["\s]*{re.escape(value)}(?![\w-])',
                        prompt,
                    )
                if not re.fullmatch(r"[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)+", value) or not (explicit or grounded):
                    arguments[key] = None
                continue

            if key.lower().endswith("id") and isinstance(value, str):
                # A value grounded for one field is not evidence for another
                # (for example, a page ID is not its optional Space ID).
                if ground_optional_ids and key not in parameters.get("required", ()):
                    explicit = re.search(
                        rf'(?<!\w)(?i:{re.escape(key)})["\s:=]+["\s]*{re.escape(value)}(?![\w-])',
                        prompt,
                    )
                    if not explicit and not any(json.loads(record).get(key) == value for record in records):
                        arguments.pop(key)
                        continue

                if value.strip().lower() in ("null", "default", ""):
                    if nullable:
                        arguments[key] = None
                    else:
                        raise ValueError(
                            f"Invalid identifier: {key}={value}"
                        )

                elif value not in prompt and not any(
                    value in str(m.get("content", ""))
                    for m in messages
                    if m.get("role") in (
                        "user",
                        "assistant",
                        "tool",
                    )
                ):
                    raise ValueError(
                        f"Unverified identifier: {key}={value}"
                    )

    # Validate all tool arguments
    validate(instance=arguments, schema=parameters)

    if verbose:
        print(
            f"[NATIVE][HYBRID] {decision}: "
            f"{json.dumps(arguments, ensure_ascii=False)}",
            flush=True,
        )

    return {
        "id": "call_" + uuid.uuid4().hex,
        "type": "function",
        "function": {
            "name": decision,
            "arguments": json.dumps(
                arguments,
                ensure_ascii=False,
            ),
        },
    }


def completion_message(tool_call):
    return {
        "role": "assistant",
        "content": None,
        "tool_calls": [tool_call],
    }


def stream_deltas(tool_call):
    return [
        ({"role": "assistant"}, None),
        ({"tool_calls": [{"index": 0, **tool_call}]}, None),
        ({}, "tool_calls"),
    ]