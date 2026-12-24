import { createMcpHandler } from "agents/mcp/server";
import type { StatelessMcpHandler } from "agents/mcp/server";
import { createServer } from "./server.ts";

// Built once when the Worker starts. It holds no request data: it calls
// createServer again for every request. It does hold the open
// subscriptions/listen streams, so only its own `notify` can reach them, and
// only those in the same running copy of the Worker. A client that misses a
// notification can list the resources again.
const handler: StatelessMcpHandler = createMcpHandler(() =>
	createServer(() => {
		handler.notify.resourcesChanged();
	}),
);

export default {
	fetch(request, env, ctx): Promise<Response> {
		return handler(request, env, ctx);
	},
} satisfies ExportedHandler;
