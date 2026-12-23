import json
import uuid
from jsonschema import validate
from semantic_context import retrieve_context


def select_tool(trial, messages, tools, tool_choice=None):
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
            for item in retrieve_context(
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
        raw = trial.hybrid(
            "native_tool_arguments",
            "Extract arguments from the user request. "
            "Preserve exact titles, content and identifiers. "
            "Never invent identifiers. "
            "Use JSON null for unknown nullable fields. "
            "Never use the strings 'null' or 'default' as IDs. "
            "Return only a JSON object.",
            json.dumps(
                {
                    "request": prompt,
                    "properties": properties,
                    "context": retrieve_context(
                        prompt,
                        messages[:-1],
                        top_k=3,
                    ),
                },
                ensure_ascii=False,
            ),
            parameters,
        )

        arguments = json.loads(raw)

        for key, definition in properties.items():
            nullable = "null" in definition.get(
                "type", []
            ) or any(
                item.get("type") == "null"
                for item in definition.get("anyOf", [])
            )

            value = arguments.get(key)

            if key.lower().endswith("id") and isinstance(value, str):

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