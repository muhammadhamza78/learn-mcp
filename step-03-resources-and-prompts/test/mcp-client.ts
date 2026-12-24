import { exports } from "cloudflare:workers";
import { z } from "zod";

const PROTOCOL_VERSION = "2026-07-28";

// Anything JSON can hold. An undefined value is left out when the request is sent.
type JsonValue =
	| string
	| number
	| boolean
	| null
	| undefined
	| Array<JsonValue>
	| { [key: string]: JsonValue };
export type JsonObject = Record<string, JsonValue>;

// Checks the parts of a reply the tests use. Loose objects keep any other fields.
const replySchema = z.looseObject({
	id: z.number(),
	result: z
		.looseObject({
			isError: z.boolean().optional(),
			content: z.array(z.looseObject({ type: z.string(), text: z.string() })).optional(),
			structuredContent: z.record(z.string(), z.json()).optional(),
			tools: z.array(z.looseObject({ name: z.string() })).optional(),
			resources: z.array(z.looseObject({ uri: z.string() })).optional(),
			resourceTemplates: z.array(z.looseObject({ uriTemplate: z.string() })).optional(),
			contents: z.array(z.looseObject({ uri: z.string(), text: z.string() })).optional(),
			prompts: z.array(z.looseObject({ name: z.string() })).optional(),
			messages: z
				.array(
					z.looseObject({
						role: z.string(),
						content: z.looseObject({ type: z.string(), text: z.string() }),
					}),
				)
				.optional(),
			nextCursor: z.string().optional(),
		})
		.optional(),
	error: z.looseObject({ code: z.number(), message: z.string() }).optional(),
});

export type McpReply = z.infer<typeof replySchema>;

// Builds one MCP request, the way a client such as Claude would. There is no
// session: every request says which protocol version it speaks.
export function buildRequest(
	id: number,
	method: string,
	params: JsonObject = {},
): Request<unknown, IncomingRequestCfProperties> {
	const headers = new Headers({
		"Content-Type": "application/json",
		Accept: "application/json, text/event-stream",
		Host: "localhost",
		"MCP-Protocol-Version": PROTOCOL_VERSION,
		"Mcp-Method": method,
	});
	// The header repeats what the request is about: a tool's name or a resource's URI.
	const target = method === "resources/read" ? params["uri"] : params["name"];
	if (typeof target === "string") {
		headers.set("Mcp-Name", target);
	}

	return new Request<unknown, IncomingRequestCfProperties>("http://localhost/mcp", {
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
}

export async function readReply(response: Response): Promise<McpReply> {
	// The server may answer as plain JSON or as an event stream ("data: {...}").
	const body = await response.text();
	const lastEvent = body
		.split("\n")
		.filter((line) => line.startsWith("data:"))
		.at(-1);
	return replySchema.parse(JSON.parse(lastEvent ? lastEvent.slice("data:".length) : body));
}

// Sends one MCP request to the Worker and waits for its reply.
export async function mcpRequest(
	id: number,
	method: string,
	params: JsonObject = {},
): Promise<McpReply> {
	return readReply(await exports.default.fetch(buildRequest(id, method, params)));
}

export function callTool(id: number, name: string, args: JsonObject): Promise<McpReply> {
	return mcpRequest(id, "tools/call", { name, arguments: args });
}
