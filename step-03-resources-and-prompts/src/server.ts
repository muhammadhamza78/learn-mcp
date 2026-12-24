import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
	DamagedNoteError,
	createNote,
	deleteNote,
	getNote,
	listNotes,
	listCursorSchema,
	newNoteSchema,
	noteIdSchema,
	noteSchema,
	noteSummarySchema,
	toSummary,
} from "./notes.ts";

// Every input schema is strict, so an input the tool doesn't have is refused.
// Dropping it silently would let the model believe it had been applied.
const noteIdInput = z
	.object({
		id: noteIdSchema.describe("The note's ID, as returned by list_notes or create_note"),
	})
	.strict();

// Hints for the host, not security: the server must stay safe if they are ignored.
// openWorldHint is false because the tools only touch this server's own notes.
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const ADDS_DATA = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const DELETES_DATA = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

// Tells the model what happened and what to do next. It carries no structured
// content, so nothing can mistake it for a result.
function errorResult(text: string) {
	return { isError: true, content: [{ type: "text" as const, text }] };
}

function noteNotFound(id: string) {
	return errorResult(`No note has the ID ${id}. Use list_notes to find valid IDs.`);
}

// The technical details go to the server's log, and only `text` goes to the model.
function failed(tool: string, error: unknown, text: string) {
	console.error(`${tool} failed`, error);
	return errorResult(text);
}

// Called once per request, so no two callers ever share a server object.
export function createServer(): McpServer {
	const server = new McpServer({ name: "learn-mcp-step-03", version: "1.0.0" });

	server.registerTool(
		"list_notes",
		{
			title: "List customer notes",
			description:
				"Lists saved customer notes, newest first. Use it when the user asks to see their notes, or to find a note's ID. Returns each note's ID, date, category, customer and title, but not its full text; get_note returns that. Notes are paged, and a note created or deleted in the last minute may not be reflected yet.",
			inputSchema: z
				.object({
					limit: z
						.number()
						.int()
						.min(1)
						.max(50)
						.default(20)
						.describe("How many notes to return, from 1 to 50"),
					cursor: listCursorSchema
						.optional()
						.describe("The cursor from the previous page. Leave it out for the first page."),
				})
				.strict(),
			outputSchema: z.object({
				notes: z.array(noteSummarySchema).describe("Newest first, without the full text"),
				nextCursor: z
					.string()
					.optional()
					.describe("Pass this as cursor to get the next page. Absent on the last page."),
			}),
			annotations: READ_ONLY,
		},
		async ({ limit, cursor }) => {
			let page: Awaited<ReturnType<typeof listNotes>>;
			try {
				page = await listNotes(limit, cursor);
			} catch (error) {
				return failed(
					"list_notes",
					error,
					cursor
						? "That page could not be read. Call list_notes without a cursor to start again from the first page."
						: "The notes could not be loaded. This does not mean there are none. Try again in a moment, and if it keeps failing, tell the user that note storage is unavailable.",
				);
			}
			const { damagedIds, ...result } = page;
			const { notes, nextCursor } = result;
			const lines = notes.map(
				(note) =>
					`${note.id} | ${note.createdAt} | ${note.category} | ${note.customer} | ${note.title}`,
			);
			if (damagedIds.length > 0) {
				console.error("list_notes skipped damaged summaries", damagedIds.join(", "));
				lines.push(
					`Some notes could not be listed because their summaries are damaged: ${damagedIds.join(", ")}. get_note may still be able to read them.`,
				);
			}
			if (lines.length === 0) {
				// A wrong cursor can also give an empty page, so don't claim there are no notes.
				lines.push(
					cursor
						? "No notes on this page. Call list_notes without a cursor to start again from the first page."
						: "No notes found.",
				);
			}
			if (nextCursor) {
				lines.push(`More notes are available. Next cursor: ${nextCursor}`);
			}
			return {
				content: [{ type: "text", text: lines.join("\n") }],
				structuredContent: result,
			};
		},
	);

	server.registerTool(
		"get_note",
		{
			title: "Read a customer note",
			description:
				"Gets one saved customer note with its full text. Use it when the user wants to read or ask about a particular note. It needs the note's ID; list_notes finds it.",
			inputSchema: noteIdInput,
			outputSchema: z.object({ note: noteSchema }),
			annotations: READ_ONLY,
		},
		async ({ id }) => {
			let note: Awaited<ReturnType<typeof getNote>>;
			try {
				note = await getNote(id);
			} catch (error) {
				return failed(
					"get_note",
					error,
					error instanceof DamagedNoteError
						? `Note ${id} exists, but its stored content is damaged and cannot be read. Trying again will not help. Tell the user, and if they no longer need it, delete_note may be able to remove it.`
						: `Note ${id} could not be read. This does not mean it is missing. Try again in a moment, and if it keeps failing, tell the user that note storage is unavailable.`,
				);
			}
			if (!note) {
				return noteNotFound(id);
			}
			const text = [
				`Title: ${note.title}`,
				`Customer: ${note.customer}`,
				`Category: ${note.category}`,
				`Created: ${note.createdAt}`,
				`ID: ${note.id}`,
				"",
				note.body,
			].join("\n");
			return { content: [{ type: "text", text }], structuredContent: { note } };
		},
	);

	server.registerTool(
		"create_note",
		{
			title: "Create a customer note",
			description:
				"Creates and saves a new note about a customer. Use it when the user asks to write down, save, add or remember something about a customer, such as a call, a meeting or a follow-up. It always adds a new note and does not edit an existing one. Returns the new note's ID.",
			inputSchema: newNoteSchema.strict(),
			outputSchema: z.object({ note: noteSummarySchema }),
			annotations: ADDS_DATA,
		},
		async (input) => {
			let note: Awaited<ReturnType<typeof createNote>>;
			try {
				note = await createNote(input);
			} catch (error) {
				return failed(
					"create_note",
					error,
					"The note may not have been saved. Wait a minute, then check list_notes before creating it again, so it is not saved twice. If it keeps failing, tell the user that note storage is unavailable.",
				);
			}
			return {
				content: [
					{ type: "text", text: `Created note ${note.id} for ${note.customer}: ${note.title}` },
				],
				structuredContent: { note: toSummary(note) },
			};
		},
	);

	server.registerTool(
		"delete_note",
		{
			title: "Delete a customer note",
			description:
				"Permanently deletes one saved customer note. Use it when the user asks to delete or remove a particular note. A deleted note cannot be recovered. It needs the note's ID; list_notes finds it.",
			inputSchema: noteIdInput,
			outputSchema: z.object({ deletedNote: noteSummarySchema }),
			annotations: DELETES_DATA,
		},
		async ({ id }) => {
			let note: Awaited<ReturnType<typeof deleteNote>>;
			try {
				note = await deleteNote(id);
			} catch (error) {
				return failed(
					"delete_note",
					error,
					error instanceof DamagedNoteError
						? `Note ${id} was not deleted, because its stored content is too damaged to confirm which note it is. Trying again will not help. Tell the user that whoever runs this server needs to remove it.`
						: `Could not confirm that note ${id} was deleted. It is safe to call delete_note again with the same ID in a moment; if it then reports that no note has that ID, the note is gone.`,
				);
			}
			if (!note) {
				return noteNotFound(id);
			}
			return {
				content: [
					{ type: "text", text: `Deleted note ${note.id} for ${note.customer}: ${note.title}` },
				],
				structuredContent: { deletedNote: note },
			};
		},
	);

	return server;
}
