import { createManager } from "./manager.mjs";
import { createRouter } from "./router.mjs";
import { createInterface } from "node:readline/promises";
import { resolve } from "node:path";
import Ajv from "ajv";
import Ajv2020 from "ajv/dist/2020.js";

const manager = await createManager();
const ajv = new Ajv({allErrors: true});
const ajv2020 = new Ajv2020({allErrors: true});

const allowed = new Map([
    ["filesystem__read_text_file", null],
    ["tuxguitar__tuxguitar_ping", {}],
    ["tuxguitar__get_song", {}],
    ["tuxguitar__list_tracks", {}],
    ["filesystem__list_allowed_directories", {}],
    ["filesystem__list_directory", {
        path: resolve("mcp_lab/sandbox")
    }]
]);

const rl = createInterface({
    input: process.stdin,
    output: process.stdout
});

try {
    const router = await createRouter(manager.tools.filter(t => allowed.has(t.name)));

    console.log("\nDuodecimModel - Universal MCP Assistant");
    console.log("Tools:", manager.tools.length);
    console.log("Mode: read-only\n");

    while (true) {
        const query = (await rl.question("You > ")).trim();

        if (query === "exit") break;
        if (!query) continue;

        try {
            const route = await router.route(query);

            console.log("[Router]", route.candidate);
            console.log("[Score]", route.score.toFixed(4));
            console.log("[Margin]", route.margin.toFixed(4));

            if (!route.accepted) {
                console.log("[Rejected] Low confidence.");
                continue;
            }

            if (!allowed.has(route.selected)) {
                console.log("[Blocked] Tool not enabled.");
                continue;
            }

            const tool = manager.tools.find(
                t => t.name === route.selected
            );

            let args = allowed.get(route.selected);

            if (route.selected === "filesystem__read_text_file") {
                const file = query.match(/"([a-zA-Z0-9_-]+\.txt)"/i);

                if (!file) {
                    console.log("[Blocked] Specify a quoted .txt filename.");
                    continue;
                }

                args = {
                    path: resolve("mcp_lab/sandbox", file[1])
                };
            }

            console.log("[Arguments]", JSON.stringify(args));
            const validator = tool.inputSchema.$schema?.includes("2020-12")
                ? ajv2020
                : ajv;

            const validate = validator.compile(tool.inputSchema);

            if (!validate(args)) {
                console.log("[Invalid]", validate.errors);
                continue;
            }

            console.log("[Server]", tool.server);
            console.log("[Tool]", tool.originalName);
            console.log("[Validator] OK");

            const result = await manager.execute(
                route.selected, args
            );

            console.log(JSON.stringify(result, null, 2));
        } catch (error) {
            console.error("[Error]", error.message);
        }
    }
} catch (error) {
    if (error.code !== "ABORT_ERR") throw error;
} finally {
    rl.close();
    await manager.close();
}



