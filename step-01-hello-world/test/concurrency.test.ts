import { expect, it } from "vite-plus/test";
import { callTool } from "./mcp-client.ts";

it("gives each of 20 concurrent greet calls its own name", async () => {
	const names = Array.from({ length: 20 }, (_, i) => `Person-${i + 1}`);

	// Promise.all starts all 20 before waiting for any, so they overlap.
	const replies = await Promise.all(names.map((name, i) => callTool(i + 1, "greet", { name })));

	expect(replies).toHaveLength(20);
	for (const [i, name] of names.entries()) {
		// Compare the whole greeting: "contains Person-1" would also match Person-10.
		const greeting = `Hello, ${name}! Welcome to the MCP server.`;
		expect(replies[i]?.id).toBe(i + 1);
		expect(replies[i]?.result?.structuredContent).toEqual({ greeting });
		expect(replies[i]?.result?.content).toEqual([{ type: "text", text: greeting }]);
	}
});
