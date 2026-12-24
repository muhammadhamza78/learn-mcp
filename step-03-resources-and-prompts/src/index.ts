import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "./server.ts";

// Built once when the Worker starts. It holds no request data: it calls
// createServer again for every request.
const handler = createMcpHandler(createServer);

export default {
	fetch(request, env, ctx): Promise<Response> {
		return handler(request, env, ctx);
	},
} satisfies ExportedHandler;
