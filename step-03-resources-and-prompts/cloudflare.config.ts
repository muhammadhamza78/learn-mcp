import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
    worker: {
        name: "learn-mcp-step-03",
        compatibilityDate: "2026-12-24",
        entrypoint,
        env: {
            // The learn-mcp-step-03-notes namespace. The ID isn't a secret.
            NOTES: bindings.kv({ id: "6e6f9b20b465411db394a0f01f9f0765" }),
        },
    },
});
