import { createManager } from "./manager.mjs";

const manager = await createManager();

try {
    console.table(manager.tools.map(t => ({
        server: t.server,
        tool: t.name
    })));

    console.log("Total tools:", manager.tools.length);
} finally {
    await manager.close();
}
