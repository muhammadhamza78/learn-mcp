import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { callTool } from "./mcp-client.ts";
import type { McpReply } from "./mcp-client.ts";

const ID = "0000000000001-aaaaaaaa";
const KEY = `note:${ID}`;
const note = {
	id: ID,
	customer: "Karachi Foods",
	title: "Wants a price list",
	body: "Private words",
	category: "call",
	createdAt: "2026-12-23T10:00:00.000Z",
};
const { body, ...summary } = note;
const { id: _id, ...metadata } = summary;
const kvError = new Error("KV failed: 500 internal-detail");

const textOf = (reply: McpReply): string => reply.result?.content?.[0]?.text ?? "";

// Every error must be marked as one, carry no data and hide technical details.
function expectCleanError(reply: McpReply): string {
	expect(reply.result?.isError).toBe(true);
	expect(reply.result?.structuredContent).toBeUndefined();
	const text = textOf(reply);
	expect(text).not.toMatch(/internal-detail|JSON|invalid_type|Output validation|KV|\n\s+at /);
	return text;
}

// What the server logged during the current test.
let logLines: Array<string> = [];
const logged = (): string => logLines.join("\n");

beforeEach(async () => {
	logLines = [];
	vi.spyOn(console, "error").mockImplementation((...parts: Array<unknown>) => {
		logLines.push(parts.map(String).join(" "));
	});
	await env.NOTES.delete(KEY);
});

afterEach(() => {
	vi.restoreAllMocks();
});

it("says where to find a valid ID when the ID is malformed", async () => {
	const text = textOf(await callTool(1, "get_note", { id: "42" }));
	expect(text).toContain("list_notes");
});

it("answers a request that is not JSON with a protocol error", async () => {
	const response = await exports.default.fetch("http://localhost/mcp", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
			Host: "localhost",
		},
		body: "{not json",
	});
	expect(response.status).toBe(400);
	const reply = await response.text();
	expect(reply).toContain("-32700");
	expect(reply).not.toMatch(/\n\s+at /);
});

it.each([
	["not JSON", "{Private words"],
	["missing fields", JSON.stringify({ id: ID, body })],
])("explains a damaged note: %s", async (_case, stored) => {
	await env.NOTES.put(KEY, stored, { metadata });

	const text = expectCleanError(await callTool(1, "get_note", { id: ID }));
	expect(text).toContain("damaged");
	expect(text).toContain("delete_note");

	// The log names the note for whoever fixes it, without copying its text.
	expect(logged()).toContain(ID);
	expect(logged()).not.toContain("Private words");
});

it("can still delete a note whose text is damaged", async () => {
	await env.NOTES.put(KEY, "{broken", { metadata });
	const reply = await callTool(1, "delete_note", { id: ID });
	expect(reply.result?.structuredContent).toEqual({ deletedNote: summary });
	expect(await env.NOTES.get(KEY)).toBeNull();
});

it.each([
	["missing", undefined],
	["malformed", { title: 5 }],
])("lists the other notes when one summary is %s", async (_case, damaged) => {
	const healthy = "0000000000002-bbbbbbbb";
	await env.NOTES.put(KEY, JSON.stringify(note), damaged ? { metadata: damaged } : {});
	await env.NOTES.put(`note:${healthy}`, JSON.stringify({ ...note, id: healthy }), { metadata });

	const listed = await callTool(1, "list_notes", {});
	expect(listed.result?.isError).toBeFalsy();
	expect(listed.result?.structuredContent).toEqual({ notes: [{ ...summary, id: healthy }] });
	expect(textOf(listed)).toContain(`could not be listed`);
	expect(textOf(listed)).toContain(ID);
	expect(logged()).toContain(ID);

	// The note itself is fine, so it can still be read and deleted by ID.
	const read = await callTool(2, "get_note", { id: ID });
	expect(read.result?.structuredContent).toEqual({ note });
	const deleted = await callTool(3, "delete_note", { id: ID });
	expect(deleted.result?.structuredContent).toEqual({ deletedNote: summary });
	await env.NOTES.delete(`note:${healthy}`);
});

it("deletes nothing when the whole note is damaged", async () => {
	await env.NOTES.put(KEY, "{broken");
	const text = expectCleanError(await callTool(1, "delete_note", { id: ID }));
	expect(text).toContain("not deleted");
	expect(await env.NOTES.get(KEY)).toBe("{broken");
});

it("explains a failed list", async () => {
	vi.spyOn(env.NOTES, "list").mockRejectedValue(kvError);
	const text = expectCleanError(await callTool(1, "list_notes", {}));
	expect(text).toContain("Try again");
	expect(text).not.toContain("No notes found");
	expect(logged()).toContain("internal-detail");
});

it("explains a failed read without saying the note is missing", async () => {
	vi.spyOn(env.NOTES, "get").mockRejectedValue(kvError);
	const text = expectCleanError(await callTool(1, "get_note", { id: ID }));
	expect(text).toContain("Try again");
	expect(text).not.toContain("No note has the ID");
	expect(logged()).toContain("internal-detail");
});

it("warns against saving a note twice after a failed write", async () => {
	vi.spyOn(env.NOTES, "put").mockRejectedValue(kvError);
	const { customer, title } = note;
	const text = expectCleanError(await callTool(1, "create_note", { customer, title, body }));
	expect(text).toContain("list_notes");
	expect(text).not.toContain("Created note");
	expect(logged()).toContain("internal-detail");
});

it("does not claim success when the delete itself fails", async () => {
	await env.NOTES.put(KEY, JSON.stringify(note), { metadata });
	vi.spyOn(env.NOTES, "delete").mockRejectedValue(kvError);
	const text = expectCleanError(await callTool(1, "delete_note", { id: ID }));
	expect(text).toContain("delete_note again");
	expect(text).not.toContain("Deleted note");
	expect(logged()).toContain("internal-detail");
});
