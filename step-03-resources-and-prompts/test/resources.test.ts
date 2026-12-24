import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { callTool, mcpRequest } from "./mcp-client.ts";
import type { McpReply } from "./mcp-client.ts";

const ID = "0000000000001-cccccccc";
const KEY = `note:${ID}`;
const URI = `note://${ID}`;
const note = {
	id: ID,
	customer: "Karachi Foods",
	title: "Wants a price list",
	body: "Private words",
	category: "call",
	createdAt: "2026-12-23T10:00:00.000Z",
};
const { body: _body, id: _id, ...metadata } = note;
const kvError = new Error("KV failed: 500 internal-detail");

const INVALID_PARAMS = -32_602;
const INTERNAL_ERROR = -32_603;

const readNote = (uri: string): Promise<McpReply> => mcpRequest(1, "resources/read", { uri });

let logLines: Array<string> = [];
const logged = (): string => logLines.join("\n");

beforeEach(async () => {
	logLines = [];
	vi.spyOn(console, "error").mockImplementation((...parts: Array<unknown>) => {
		logLines.push(parts.map(String).join(" "));
	});
	const { keys } = await env.NOTES.list();
	await Promise.all(keys.map(({ name }) => env.NOTES.delete(name)));
});

afterEach(() => {
	vi.restoreAllMocks();
});

it("tells clients it has resources whose list can change", async () => {
	const reply = await mcpRequest(1, "server/discover");
	expect(reply.result?.["capabilities"]).toMatchObject({ resources: { listChanged: true } });
});

it("publishes the note://{id} template", async () => {
	const reply = await mcpRequest(1, "resources/templates/list");
	expect(reply.result?.resourceTemplates).toMatchObject([
		{ name: "note", uriTemplate: "note://{id}", mimeType: "text/plain" },
	]);
});

it("lists a note without its full text", async () => {
	await env.NOTES.put(KEY, JSON.stringify(note), { metadata });
	const reply = await mcpRequest(1, "resources/list");
	expect(reply.result?.resources).toEqual([
		{
			uri: URI,
			name: ID,
			title: "Karachi Foods: Wants a price list",
			description: "Category: call. Created: 2026-12-23T10:00:00.000Z.",
			mimeType: "text/plain",
		},
	]);
	expect(reply.result?.nextCursor).toBeUndefined();
});

it("creates a note, finds it in the list and reads it back, as a client would", async () => {
	const { id: _, createdAt: _created, ...input } = note;
	await callTool(1, "create_note", input);

	const listed = await mcpRequest(2, "resources/list");
	const uri = listed.result?.resources?.[0]?.uri ?? "";
	expect(uri).toMatch(/^note:\/\/\d{13}-[0-9a-f]{8}$/);

	const read = await readNote(uri);
	const [content] = read.result?.contents ?? [];
	expect(content).toMatchObject({ uri, mimeType: "text/plain" });
	expect(content?.text).toContain(note.body);

	// The tool and the resource are two ways to the same note.
	const tool = await callTool(3, "get_note", { id: uri.slice("note://".length) });
	expect(content?.text).toBe(tool.result?.content?.[0]?.text);
});

it("pages through more than 50 notes, newest first, without repeating any", async () => {
	const uris: Array<string> = [];
	for (let i = 0; i < 52; i += 1) {
		const id = `${String(i).padStart(13, "0")}-dddddddd`;
		uris.push(`note://${id}`);
		await env.NOTES.put(`note:${id}`, JSON.stringify({ ...note, id }), { metadata });
	}

	const first = await mcpRequest(1, "resources/list");
	expect(first.result?.resources).toHaveLength(50);
	const cursor = first.result?.nextCursor;
	expect(cursor).toMatch(/^page:/);

	const second = await mcpRequest(2, "resources/list", { cursor });
	expect(second.result?.nextCursor).toBeUndefined();
	const seen = [...(first.result?.resources ?? []), ...(second.result?.resources ?? [])];
	expect(seen.map(({ uri }) => uri)).toEqual(uris);
});

// Notes become private to each user in step 04, so no shared cache may keep them.
it("never lets a shared cache keep notes", async () => {
	await env.NOTES.put(KEY, JSON.stringify(note), { metadata });
	const fresh = { ttlMs: 0, cacheScope: "private" };
	expect((await mcpRequest(1, "resources/list")).result).toMatchObject(fresh);
	expect((await readNote(URI)).result).toMatchObject(fresh);
});

it.each([
	["a missing note", "note://0000000000000-00000000"],
	["a malformed ID", "note://42"],
	["another scheme", "file:///etc/passwd"],
])("reports %s as not found", async (_case, uri) => {
	const reply = await readNote(uri);
	expect(reply.error).toMatchObject({ code: INVALID_PARAMS, data: { uri } });
	expect(reply.result).toBeUndefined();
});

it("refuses a cursor it did not return", async () => {
	const reply = await mcpRequest(1, "resources/list", { cursor: "!!!" });
	expect(reply.error?.code).toBe(INVALID_PARAMS);
	expect(reply.error?.message).toContain("without a cursor");
});

it("explains a damaged note without showing or logging its text", async () => {
	await env.NOTES.put(KEY, "{Private words", { metadata });
	const reply = await readNote(URI);
	expect(reply.error?.code).toBe(INTERNAL_ERROR);
	expect(reply.error?.message).toContain("damaged");
	expect(JSON.stringify(reply)).not.toContain("Private words");
	expect(logged()).toContain(ID);
	expect(logged()).not.toContain("Private words");
});

it("lists the other notes when one summary is damaged", async () => {
	const healthy = "0000000000002-dddddddd";
	await env.NOTES.put(KEY, JSON.stringify(note));
	await env.NOTES.put(`note:${healthy}`, JSON.stringify({ ...note, id: healthy }), { metadata });
	const reply = await mcpRequest(1, "resources/list");
	expect(reply.result?.resources?.map(({ uri }) => uri)).toEqual([`note://${healthy}`]);
	expect(logged()).toContain(ID);
});

it("hides storage details when a list fails", async () => {
	vi.spyOn(env.NOTES, "list").mockRejectedValue(kvError);
	const reply = await mcpRequest(1, "resources/list");
	expect(reply.error?.code).toBe(INTERNAL_ERROR);
	expect(JSON.stringify(reply)).not.toContain("internal-detail");
	expect(logged()).toContain("internal-detail");
});

it("does not call a note missing when the read fails", async () => {
	vi.spyOn(env.NOTES, "get").mockRejectedValue(kvError);
	const reply = await readNote(URI);
	expect(reply.error?.code).toBe(INTERNAL_ERROR);
	expect(reply.error?.message).toContain("may still exist");
	expect(JSON.stringify(reply)).not.toContain("internal-detail");
	expect(logged()).toContain("internal-detail");
});
