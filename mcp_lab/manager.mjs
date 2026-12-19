import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { readFile } from "node:fs/promises";

export async function createManager() {
    const config = JSON.parse(
        (await readFile(
            new URL("./servers.json", import.meta.url),
            "utf8"
        )).replace(/^\uFEFF/, "")
    );

    const clients = new Map();
    const tools = [];

    async function close() {
        await Promise.allSettled(
            [...clients.values()].map(client => client.close())
        );
    }

    try {
        for (const [server, options] of Object.entries(config.servers)) {
            const client = new Client({
                name: "duodecim-universal",
                version: "0.3.0"
            });

            clients.set(server, client);

            await client.connect(new StdioClientTransport(options));

            let cursor;

            do {
                const result = await client.listTools(
                    cursor ? {cursor} : {}
                );

                for (const tool of result.tools) {
                    tools.push({
                        ...tool,
                        originalName: tool.name,
                        name: `${server}__${tool.name}`,
                        server
                    });
                }

                cursor = result.nextCursor;
            } while (cursor);

            console.log("[Connected]", server);
        }

        return {
    tools,
    close,
    async execute(name, args) {
        const tool = tools.find(t => t.name === name);

        if (!tool) throw new Error("Unknown tool: " + name);

        return clients.get(tool.server).callTool({
            name: tool.originalName,
            arguments: args
        });
    }
};
    } catch (error) {
        await close();
        throw error;
    }
}

