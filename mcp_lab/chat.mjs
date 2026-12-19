import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createInterface } from "node:readline/promises";
import { createRouter } from "./router.mjs";
import Ajv from "ajv";
import { existsSync } from "node:fs";
import { extractArguments } from "./arguments.mjs";
const ajv = new Ajv({allErrors: true});

const client = new Client({
    name: "duodecim-tuxguitar",
    version: "0.1.0"
});

const transport = new StdioClientTransport({
    command: "node",
    args: ["dist/index.js"],
    cwd: process.env.MCP_SERVER_DIR || "I:/Work/mcp_tux_guitar"
});

const rl = createInterface({
    input: process.stdin,
    output: process.stdout
});

const allowed = new Set([
    "tuxguitar_ping",
    "get_song",
    "list_tracks", "set_song_info", "add_measure", "set_tempo", "create_track", "add_beats", "save_song"
]);

try {
    await client.connect(transport);

    const tools = [];
    let cursor;

    do {
        const result = await client.listTools(
            cursor ? { cursor } : {}
        );
        tools.push(...result.tools);
        cursor = result.nextCursor;
    } while (cursor);

    const router = await createRouter(tools);

    console.log("\nDuodecimModel - TuxGuitar Assistant");
    console.log("Tools discovered:", tools.length);
    console.log("Mode: controlled execution");
    console.log("Type exit to quit.\n");

    while (true) {
        const query = (await rl.question("You > ")).trim();

        if (query.toLowerCase() === "exit") break;
        if (!query) continue;

        try {
            const route = await router.route(query);

            console.log("[Router]", route.candidate);
            console.log("[Score]", route.score.toFixed(4));
            console.log("[Margin]", route.margin.toFixed(4));
            console.log("[Latency]", route.totalMs.toFixed(2), "ms");

            if (!route.accepted) {
                console.log("[Rejected] Low confidence.\n");
                continue;
            }

            if (!allowed.has(route.selected)) {
                console.log("[Blocked] Tool not enabled.\n");
                continue;
            }

            const tool = tools.find(t => t.name === route.selected);

            const args = extractArguments(route.selected, query);

            if (!tool || args === null) {
                console.log("[Blocked] Missing arguments.");
                continue;
            }

            const validate = ajv.compile(tool.inputSchema);

            if (!validate(args)) {
                console.log("[Invalid]", validate.errors);
                continue;
            }

            console.log("[Arguments]", JSON.stringify(args));
            console.log("[Validator] OK");

            if (!["tuxguitar_ping", "get_song", "list_tracks"].includes(route.selected)) {
                const confirm = await rl.question("Execute change? (y/n): ");
                if (confirm.toLowerCase() !== "y") continue;
            }

            if (route.selected === "save_song" && existsSync(args.path)) {
                console.log("[Blocked] File already exists.");
                continue;
            }

            const result = await client.callTool({
                name: route.selected,
                arguments: args
            });

            console.log(result.isError ? "[MCP Error]" : "[MCP Result]");
            console.log(JSON.stringify(result.content, null, 2));
        } catch (error) {
            console.error("[Error]", error.message);
        }
    }
} finally {
    rl.close();
    await client.close();
}


