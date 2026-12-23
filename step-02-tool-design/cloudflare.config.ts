import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
    worker: {
        name: "learn-mcp-step-02",
        compatibilityDate: "2026-12-23",
        entrypoint,
        env: {
            // The learn-mcp-step-02-notes namespace. The ID isn't a secret.
            NOTES: bindings.kv({ id: "468f26f175b84d3e80e0e944009389aa" }),
        },
    },
});
