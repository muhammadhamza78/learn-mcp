import { exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { callTool, mcpRequest } from "./mcp-client.ts";

it("answers only at /mcp", async () => {
	const response = await exports.default.fetch("http://localhost/");
	expect(response.status).toBe(404);
});

it("lists both tools", async () => {
	const reply = await mcpRequest(1, "tools/list");
	expect(reply.result?.tools?.map((tool) => tool.name).sort()).toEqual(["get_time", "greet"]);
});

it("returns the time in the requested timezone", async () => {
	const reply = await callTool(1, "get_time", { timezone: "Asia/Karachi" });
	expect(reply.result?.isError).toBeFalsy();
	expect(reply.result?.structuredContent).toMatchObject({ timezone: "Asia/Karachi" });
});

it("explains how to fix an unknown timezone", async () => {
	const reply = await callTool(1, "get_time", { timezone: "Lahore" });
	expect(reply.result?.isError).toBe(true);
	expect(reply.result?.content?.[0]?.text).toContain("IANA name");
});
