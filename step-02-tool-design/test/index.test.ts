import { env, exports } from "cloudflare:workers";
import { expect, it, vi } from "vite-plus/test";
import { callTool, mcpRequest } from "./mcp-client.ts";
import type { McpReply } from "./mcp-client.ts";

const MISSING_ID = "0000000000000-00000000";
const sample = {
	customer: "Karachi Foods",
	title: "Wants a price list Friday",
	body: "Called Ali. He wants the new price list by Friday.",
	category: "call",
};

const textOf = (reply: McpReply): string => reply.result?.content?.[0]?.text ?? "";

async function createSample(overrides: Partial<typeof sample> = {}): Promise<string> {
	const reply = await callTool(1, "create_note", { ...sample, ...overrides });
	expect(reply.result?.isError).toBeFalsy();
	const id = /\d{13}-[0-9a-f]{8}/.exec(textOf(reply))?.[0];
	if (!id) {
		throw new Error(`No note ID in: ${textOf(reply)}`);
	}
	return id;
}

it("answers only at /mcp", async () => {
	const response = await exports.default.fetch("http://localhost/");
	expect(response.status).toBe(404);
});

it("lists the four notes tools", async () => {
	const reply = await mcpRequest(1, "tools/list");
	expect(reply.result?.tools?.map((tool) => tool.name).sort()).toEqual([
		"create_note",
		"delete_note",
		"get_note",
		"list_notes",
	]);
});

it("tells hosts which tools change or destroy data", async () => {
	const reply = await mcpRequest(1, "tools/list");
	const annotations = Object.fromEntries(
		(reply.result?.tools ?? []).map((tool) => [tool.name, tool["annotations"]]),
	);
	const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
	expect(annotations).toEqual({
		list_notes: readOnly,
		get_note: readOnly,
		create_note: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
		delete_note: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
	});
});

it("publishes an output schema for every tool", async () => {
	const reply = await mcpRequest(1, "tools/list");
	const schemas = Object.fromEntries(
		(reply.result?.tools ?? []).map((tool) => [tool.name, tool["outputSchema"]]),
	);
	expect(schemas).toMatchObject({
		list_notes: { type: "object", required: ["notes"] },
		get_note: { type: "object", required: ["note"] },
		create_note: { type: "object", required: ["note"] },
		delete_note: { type: "object", required: ["deletedNote"] },
	});
});

it("returns the same note as data and as text from every tool", async () => {
	const { body, ...fields } = sample;
	const created = await callTool(1, "create_note", sample);
	const id = /\d{13}-[0-9a-f]{8}/.exec(textOf(created))?.[0] ?? "";
	const createdAt: unknown = expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/);
	const summary = { ...fields, id, createdAt };

	// toEqual also proves that the full text is left out of the summaries.
	expect(created.result?.structuredContent).toEqual({ note: summary });
	expect(textOf(created)).toBe(`Created note ${id} for ${sample.customer}: ${sample.title}`);

	const listed = await callTool(2, "list_notes", { limit: 50 });
	expect(listed.result?.structuredContent?.["notes"]).toContainEqual(summary);
	expect(JSON.stringify(listed.result?.structuredContent)).not.toContain(body);
	expect(textOf(listed)).toContain(id);

	const read = await callTool(3, "get_note", { id });
	expect(read.result?.structuredContent).toEqual({ note: { ...summary, body } });
	expect(textOf(read)).toContain(body);

	const deleted = await callTool(4, "delete_note", { id });
	expect(deleted.result?.structuredContent).toEqual({ deletedNote: summary });
	expect(textOf(deleted)).toBe(`Deleted note ${id} for ${sample.customer}: ${sample.title}`);
});

it("gives the next cursor as data only when there is another page", async () => {
	await createSample();
	await createSample();
	const first = await callTool(1, "list_notes", { limit: 1 });
	const cursor = first.result?.structuredContent?.["nextCursor"];
	expect(cursor).toMatch(/^page:/);
	expect(textOf(first)).toContain(`Next cursor: ${String(cursor)}`);

	const empty = await callTool(2, "list_notes", { cursor: "page:garbage" });
	expect(empty.result?.structuredContent).toEqual({ notes: [] });
});

it("creates a note and reads it back", async () => {
	const id = await createSample();
	const text = textOf(await callTool(2, "get_note", { id }));
	for (const value of Object.values(sample)) {
		expect(text).toContain(value);
	}
});

it("lists summaries without the full text", async () => {
	const id = await createSample();
	const text = textOf(await callTool(2, "list_notes", {}));
	expect(text).toContain(id);
	expect(text).toContain(sample.title);
	expect(text).not.toContain(sample.body);
});

it("pages through notes, newest first", async () => {
	const older = await createSample({ title: "Older" });
	// IDs sort by millisecond, so make sure the clock has moved on.
	await new Promise((resolve) => {
		setTimeout(resolve, 5);
	});
	const newer = await createSample({ title: "Newer" });

	const first = textOf(await callTool(2, "list_notes", { limit: 1 }));
	expect(first).toContain(newer);
	expect(first).not.toContain(older);

	const cursor = /Next cursor: (\S+)/.exec(first)?.[1];
	const second = textOf(await callTool(3, "list_notes", { limit: 1, cursor }));
	expect(second).toContain(older);
	expect(second).not.toContain(newer);
});

it("walks every page once and gives no cursor on the last page", async () => {
	const created: Array<string> = [];
	for (let i = 0; i < 5; i += 1) {
		created.push(await createSample({ title: `Walk ${i}` }));
	}

	const seen: Array<string> = [];
	let cursor: string | undefined;
	let pages = 0;
	do {
		const text = textOf(await callTool(2, "list_notes", { limit: 2, cursor }));
		const ids = text.match(/^\d{13}-[0-9a-f]{8}/gm) ?? [];
		cursor = /Next cursor: (\S+)/.exec(text)?.[1];
		// Only the last page, the one without a cursor, may be short.
		expect(cursor ? ids.length : 2).toBe(2);
		seen.push(...ids);
		pages += 1;
	} while (cursor && pages < 50);

	expect(cursor).toBeUndefined();
	expect(pages).toBeGreaterThanOrEqual(3);
	expect(new Set(seen).size).toBe(seen.length);
	expect(seen).toEqual(expect.arrayContaining(created));
});

it("refuses a cursor that list_notes did not return", async () => {
	const reply = await callTool(1, "list_notes", { cursor: "!!!" });
	expect(reply.result?.isError).toBe(true);
	expect(textOf(reply)).toContain("Next cursor");
});

it("does not say there are no notes when a cursor leads nowhere", async () => {
	await createSample();
	const text = textOf(await callTool(1, "list_notes", { cursor: "page:garbage" }));
	expect(text).not.toContain("No notes found");
	expect(text).toContain("without a cursor");
});

it("explains what to do when KV rejects a cursor", async () => {
	const list = vi.spyOn(env.NOTES, "list").mockRejectedValue(new Error("KV GET failed: 400"));
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	try {
		const reply = await callTool(1, "list_notes", { cursor: "page:expired" });
		expect(list).toHaveBeenCalledOnce();
		expect(reply.result?.isError).toBe(true);
		expect(textOf(reply)).toContain("without a cursor");
		expect(textOf(reply)).not.toContain("KV GET");
	} finally {
		list.mockRestore();
		log.mockRestore();
	}
});

it("saves a note without a category as other", async () => {
	const id = await createSample({ category: undefined });
	expect(textOf(await callTool(2, "get_note", { id }))).toContain("Category: other");
});

it("deletes only the chosen note", async () => {
	const kept = await createSample({ title: "Keep me" });
	const deleted = await createSample({ title: "Delete me" });
	expect(textOf(await callTool(2, "delete_note", { id: deleted }))).toContain("Deleted note");
	expect((await callTool(3, "get_note", { id: deleted })).result?.isError).toBe(true);
	expect((await callTool(4, "get_note", { id: kept })).result?.isError).toBeFalsy();

	const list = textOf(await callTool(5, "list_notes", { limit: 50 }));
	expect(list).toContain(kept);
	expect(list).not.toContain(deleted);
});

it.each(["get_note", "delete_note"])("%s reports a note that does not exist", async (tool) => {
	const reply = await callTool(1, tool, { id: MISSING_ID });
	expect(reply.result?.isError).toBe(true);
	expect(reply.result?.structuredContent).toBeUndefined();
	expect(textOf(reply)).toContain("list_notes");
});

it.each([
	["create_note", { ...sample, title: "x".repeat(81) }],
	["create_note", { ...sample, title: "two\nlines" }],
	["create_note", { ...sample, category: "phone" }],
	["create_note", { title: sample.title, body: sample.body }],
	["create_note", { ...sample, body: "x".repeat(4001) }],
	["create_note", { ...sample, body: "   " }],
	["get_note", { id: "42" }],
	["list_notes", { limit: 0 }],
	["list_notes", { limit: 51 }],
])("%s refuses invalid input %#", async (tool, args) => {
	const reply = await callTool(1, tool, args);
	expect(reply.error ?? reply.result?.isError).toBeTruthy();
});

it.each([
	["list_notes", { customer: "Karachi Foods" }],
	["get_note", { id: MISSING_ID, title: "x" }],
	["create_note", { ...sample, priority: "high" }],
	["delete_note", { id: MISSING_ID, force: true }],
])("%s names an input it does not know", async (tool, args) => {
	const reply = await callTool(1, tool, args);
	expect(reply.result?.isError).toBe(true);
	expect(textOf(reply)).toContain("Unrecognized key");
});

it("stores the longest title and customer, even when every character is escaped", async () => {
	const id = await createSample({ title: "\u0001".repeat(80), customer: "\u0001".repeat(60) });
	expect(textOf(await callTool(2, "list_notes", {}))).toContain(id);
});
