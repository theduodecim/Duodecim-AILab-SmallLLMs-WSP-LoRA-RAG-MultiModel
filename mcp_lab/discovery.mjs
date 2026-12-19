import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdir, writeFile } from "node:fs/promises";

const client = new Client({
    name: "duodecim-mcp-lab",
    version: "0.1.0"
});

const transport = new StdioClientTransport({
    command: "node",
    args: ["dist/index.js"],
    cwd: process.env.MCP_SERVER_DIR || "I:/Work/mcp_tux_guitar"
});

try {
    await client.connect(transport);

    const tools = [];
    let cursor;

    do {
        const result = await client.listTools(
            cursor ? {cursor} : {}
        );
        tools.push(...result.tools);
        cursor = result.nextCursor;
    } while (cursor);

    await mkdir("mcp_lab/datasets", {recursive: true});

    await writeFile(
        "mcp_lab/datasets/tools.json",
        JSON.stringify(tools, null, 2)
    );

    console.table(tools.map(t => ({
        name: t.name,
        description: t.description
    })));

    console.log("Tools discovered:", tools.length);
} finally {
    await client.close();
}
