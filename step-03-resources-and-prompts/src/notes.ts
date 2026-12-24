import { env } from "cloudflare:workers";
import { z } from "zod";

// One schema per field gives the TypeScript type, the run-time check and the
// JSON Schema the model sees.

// Titles and customer names are also stored as KV metadata, which holds at most
// 1,024 bytes per key. These limits fit even if every character needs escaping.
const singleLine = (max: number) =>
	z
		.string()
		.trim()
		.min(1)
		.max(max)
		.regex(/^[^\r\n]+$/, "Must be a single line");

export const noteIdSchema = z
	.string()
	.regex(
		/^\d{13}-[0-9a-f]{8}$/,
		"Must be a note ID such as 8233475512345-9f2c41ab. Use list_notes to find valid IDs",
	);

// create_note and the summarize_notes prompt share this, so a tag is always a
// category a note can have.
export const noteCategorySchema = z.enum(["call", "meeting", "follow_up", "other"]);

export const newNoteSchema = z.object({
	customer: singleLine(60).describe(
		"The customer account the note is about, for example Karachi Foods",
	),
	title: singleLine(80).describe(
		"A short, one-line summary, for example Wants a price list Friday",
	),
	body: z.string().trim().min(1).max(4000).describe("The full text of the note"),
	category: noteCategorySchema
		.default("other")
		.describe(
			"What the note records: a phone call, a meeting, something still to do (follow_up), or other",
		),
});

export const noteSchema = newNoteSchema.extend({
	id: noteIdSchema.describe("The note's ID"),
	createdAt: z.iso.datetime().describe("When the note was created, in UTC"),
});

export const noteSummarySchema = noteSchema.omit({ body: true });

export type NewNote = z.infer<typeof newNoteSchema>;
export type Note = z.infer<typeof noteSchema>;
export type NoteSummary = z.infer<typeof noteSummarySchema>;
type NoteMetadata = Omit<NoteSummary, "id">;

const KEY_PREFIX = "note:";

// KV may accept a made-up cursor and return the wrong page. Our own prefix on
// every cursor lets the schema refuse one that list_notes never returned.
const CURSOR_PREFIX = "page:";

export const listCursorSchema = z
	.string()
	.max(1024)
	.startsWith(CURSOR_PREFIX, "Must be a Next cursor value returned by list_notes");

// KV lists keys in alphabetical order. Counting down from a fixed number makes
// newer notes sort first, and the random part keeps two notes made in the same
// millisecond apart.
function createNoteId(now: number): string {
	const countdown = String(9_999_999_999_999 - now).padStart(13, "0");
	return `${countdown}-${crypto.randomUUID().slice(0, 8)}`;
}

export function toSummary({ id, customer, title, category, createdAt }: Note): NoteSummary {
	return { id, customer, title, category, createdAt };
}

// The get_note tool and the note resource share this, so both give the same text.
export function formatNote(note: Note): string {
	return [
		`Title: ${note.title}`,
		`Customer: ${note.customer}`,
		`Category: ${note.category}`,
		`Created: ${note.createdAt}`,
		`ID: ${note.id}`,
		"",
		note.body,
	].join("\n");
}

export async function createNote(input: NewNote): Promise<Note> {
	const now = new Date();
	const note: Note = { ...input, id: createNoteId(now.getTime()), createdAt: now.toISOString() };
	const metadata: NoteMetadata = {
		customer: note.customer,
		title: note.title,
		category: note.category,
		createdAt: note.createdAt,
	};
	await env.NOTES.put(KEY_PREFIX + note.id, JSON.stringify(note), { metadata });
	return note;
}

// The note exists, but what is stored no longer matches the schema.
export class DamagedNoteError extends Error {
	override name = "DamagedNoteError";
}

// The messages say what is wrong but never quote the note, because they are logged.
function parseNote(id: string, stored: string): Note {
	let value: unknown;
	try {
		value = JSON.parse(stored);
	} catch {
		throw new DamagedNoteError(`Note ${id} is not valid JSON`);
	}
	const result = noteSchema.safeParse(value);
	if (!result.success) {
		const fields = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
		throw new DamagedNoteError(`Note ${id} has invalid fields: ${fields}`);
	}
	return result.data;
}

function parseSummary(id: string, metadata: unknown): NoteSummary | null {
	const result = noteSummarySchema.safeParse(
		typeof metadata === "object" ? { ...metadata, id } : null,
	);
	return result.success ? result.data : null;
}

export async function getNote(id: string): Promise<Note | null> {
	const stored = await env.NOTES.get(KEY_PREFIX + id);
	return stored === null ? null : parseNote(id, stored);
}

export async function listNotes(
	limit: number,
	cursor?: string,
): Promise<{ notes: Array<NoteSummary>; nextCursor?: string; damagedIds: Array<string> }> {
	// The metadata comes back with the keys, so a list needs no read per note.
	const page = await env.NOTES.list({
		prefix: KEY_PREFIX,
		limit,
		cursor: cursor?.slice(CURSOR_PREFIX.length) ?? null,
	});
	const notes: Array<NoteSummary> = [];
	const damagedIds: Array<string> = [];
	for (const { name, metadata } of page.keys) {
		const id = name.slice(KEY_PREFIX.length);
		const summary = parseSummary(id, metadata);
		if (summary) {
			notes.push(summary);
		} else {
			damagedIds.push(id);
		}
	}
	return page.list_complete
		? { notes, damagedIds }
		: { notes, damagedIds, nextCursor: CURSOR_PREFIX + page.cursor };
}

// Returns the deleted note's summary, or null if there was none. KV's own delete
// succeeds either way, so we read first to tell the two cases apart. The summary
// is stored twice, so a note with one damaged copy can still be deleted.
export async function deleteNote(id: string): Promise<NoteSummary | null> {
	const { value, metadata } = await env.NOTES.getWithMetadata(KEY_PREFIX + id);
	if (value === null) {
		return null;
	}
	const summary = parseSummary(id, metadata) ?? toSummary(parseNote(id, value));
	await env.NOTES.delete(KEY_PREFIX + id);
	return summary;
}
