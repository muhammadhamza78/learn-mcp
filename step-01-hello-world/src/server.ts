import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

// Called once per request, so no two callers ever share a server object.
export function createServer(): McpServer {
	const server = new McpServer({ name: "learn-mcp-step-01", version: "1.0.0" });

	server.registerTool(
		"greet",
		{
			title: "Greet someone",
			description:
				"Returns a short, friendly greeting for one person. Use it when the user asks to greet or say hello to someone by name.",
			inputSchema: z.object({
				name: z.string().trim().min(1).max(100).describe("The person's name, for example Ayesha"),
			}),
			outputSchema: z.object({ greeting: z.string() }),
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ name }) => {
			const greeting = `Hello, ${name}! Welcome to the MCP server.`;
			return {
				content: [{ type: "text", text: greeting }],
				structuredContent: { greeting },
			};
		},
	);

	server.registerTool(
		"get_time",
		{
			title: "Get the current time",
			description:
				"Returns the current date and time. Use it when the user asks what time or date it is, in UTC or in a given place. For a place, pass its IANA timezone.",
			inputSchema: z.object({
				timezone: z
					.string()
					.min(1)
					.max(64)
					.optional()
					.describe("IANA timezone name, for example Asia/Karachi. Defaults to UTC."),
			}),
			outputSchema: z.object({
				timezone: z.string(),
				localTime: z.string(),
				utc: z.string().describe("The same moment in ISO 8601 format, in UTC"),
			}),
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ timezone = "UTC" }) => {
			const now = new Date();
			let localTime: string;
			try {
				localTime = new Intl.DateTimeFormat("en-GB", {
					dateStyle: "full",
					timeStyle: "long",
					timeZone: timezone,
				}).format(now);
			} catch {
				// Intl throws on an unknown timezone. Say how to fix it, so the model can retry.
				return {
					isError: true,
					content: [
						{
							type: "text",
							text: `"${timezone}" is not a known timezone. Use an IANA name such as Asia/Karachi or Europe/London.`,
						},
					],
				};
			}
			return {
				content: [{ type: "text", text: `The time in ${timezone} is ${localTime}.` }],
				structuredContent: { timezone, localTime, utc: now.toISOString() },
			};
		},
	);

	return server;
}
