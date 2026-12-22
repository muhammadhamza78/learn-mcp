import { exports } from "cloudflare:workers";

const PROTOCOL_VERSION = "2026-07-28";

export interface McpReply {
	id: number;
	result?: {
		isError?: boolean;
		content?: { type: string; text: string }[];
		structuredContent?: Record<string, unknown>;
		tools?: { name: string }[];
	};
	error?: { code: number; message: string };
}

// Sends one MCP request to the Worker, the way a client such as Claude would.
// There is no session: every request says which protocol version it speaks.
export async function mcpRequest(
	id: number,
	method: string,
	params: Record<string, unknown> = {},
): Promise<McpReply> {
	const headers = new Headers({
		"Content-Type": "application/json",
		Accept: "application/json, text/event-stream",
		Host: "localhost",
		"MCP-Protocol-Version": PROTOCOL_VERSION,
		"Mcp-Method": method,
	});
	if (typeof params["name"] === "string") headers.set("Mcp-Name", params["name"]);

	const response = await exports.default.fetch("http://localhost/mcp", {
		method: "POST",
		headers,
		body: JSON.stringify({
			jsonrpc: "2.0",
			id,
			method,
			params: {
				...params,
				_meta: {
					"io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
					"io.modelcontextprotocol/clientInfo": { name: "vitest", version: "1.0.0" },
					"io.modelcontextprotocol/clientCapabilities": {},
				},
			},
		}),
	});

	// The server may answer as plain JSON or as an event stream ("data: {...}").
	const body = await response.text();
	const lastEvent = body
		.split("\n")
		.filter((line) => line.startsWith("data:"))
		.at(-1);
	return JSON.parse(lastEvent ? lastEvent.slice("data:".length) : body) as McpReply;
}

export function callTool(
	id: number,
	name: string,
	args: Record<string, unknown>,
): Promise<McpReply> {
	return mcpRequest(id, "tools/call", { name, arguments: args });
}
