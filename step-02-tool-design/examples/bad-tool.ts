// EDUCATIONAL BAD EXAMPLE. DO NOT COPY, REGISTER OR DEPLOY THIS TOOL.
//
// It shows how not to design an MCP tool. The server in src/ never imports it, so
// no client can see it. bad-vs-good-tool.md explains each mistake.

import { z } from "zod";

// BAD: a Worker's memory isn't shared between copies, so notes would go missing.
const items: Array<string> = [];

export const badTool = {
	// BAD: vague. No user asks to "manage", so a search for their words misses it.
	name: "manage",
	config: {
		// BAD: doesn't say what the tool does, when to use it or what it returns.
		description: "Handles data.",
		// BAD: any text is accepted, and nothing tells the model what is allowed.
		inputSchema: z.object({
			action: z.string(),
			data: z.string().optional(),
		}),
		// BAD: no output schema, and no annotations to warn that it can delete.
	},
	// BAD: reading, writing, deleting and telling the time are all one tool.
	handler({ action, data }: { action: string; data?: string | undefined }) {
		let text = "ERR_1"; // BAD: an error that looks like success and explains nothing.
		if (action === "get") {
			text = items.join("\n"); // BAD: returns everything, with no IDs or paging.
		} else if (action === "add") {
			items.push(data ?? ""); // BAD: saves an empty note if data is missing.
			text = "ok"; // BAD: no ID, so the model can't refer to the note again.
		} else if (action === "remove") {
			// BAD: removes every note containing the text, or all of them without it.
			const kept = items.filter((item) => !item.includes(data ?? ""));
			items.splice(0, items.length, ...kept);
			text = "ok";
		} else if (action === "time") {
			text = new Date().toISOString(); // BAD: nothing to do with notes.
		}
		return { content: [{ type: "text" as const, text }] };
	},
};
