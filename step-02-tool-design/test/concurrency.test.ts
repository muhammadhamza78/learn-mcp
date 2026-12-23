import { expect, it } from "vite-plus/test";
import { callTool } from "./mcp-client.ts";

it("keeps 20 concurrent notes apart", async () => {
	const bodies = Array.from({ length: 20 }, (_, i) => `Body of note ${i + 1}.`);

	// Promise.all starts all 20 before waiting for any, so they overlap.
	const created = await Promise.all(
		bodies.map((body, i) =>
			callTool(i + 1, "create_note", { customer: "Karachi Foods", title: `Note ${i + 1}`, body }),
		),
	);
	const ids = created.map(
		(reply) => /\d{13}-[0-9a-f]{8}/.exec(reply.result?.content?.[0]?.text ?? "")?.[0],
	);
	expect(new Set(ids).size).toBe(20);

	const read = await Promise.all(ids.map((id, i) => callTool(i + 1, "get_note", { id })));
	for (const [i, body] of bodies.entries()) {
		expect(read[i]?.id).toBe(i + 1);
		// Compare the last line: "contains note 1" would also match note 10.
		expect(read[i]?.result?.content?.[0]?.text.split("\n").at(-1)).toBe(body);
	}
});
