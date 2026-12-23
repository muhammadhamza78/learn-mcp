# A badly designed tool and a well-designed toolset

> ⚠️ [`bad-tool.ts`](bad-tool.ts) is an **educational bad example**. The server never imports or registers it, so no client can call it. The real tools are in [`src/server.ts`](../src/server.ts).

The model never sees a tool's code. It chooses and calls a tool from its name, description and schema, so every mistake there becomes a wrong call.

| | Bad: `manage` | Good: the four notes tools | Why it matters |
| --- | --- | --- | --- |
| **Name** | `manage` could mean anything | `list_notes`, `get_note`, `create_note`, `delete_note` | Some clients search tool names for the user's words |
| **Description** | "Handles data." | Says what the tool does, when to use it and what it returns | The model can tell which tool fits the request |
| **Scope** | Reads, writes, deletes and tells the time | One action per tool | Each action gets its own schema and annotations |
| **Input** | `action` and `data` accept any text | Required fields, length limits, an ID pattern and an enum | A bad call is refused before it does anything |
| **Output** | `ok`, or every note as plain text | Structured data with IDs, a short text version and paged lists | The model can use the result in its next call |
| **Annotations** | None | Reads are marked read-only, and `delete_note` destructive | The app can let reads through and ask before a delete |
| **Errors** | `ERR_1`, returned as a success | Marked as an error, with what to do next | The model can recover instead of guessing |
| **Storage** | The Worker's memory | Workers KV | Every copy of the Worker sees the same notes |

## The same request, two designs

A user says: "Delete the note about Friday's price list."

- **Bad:** the model has to guess the action. `delete` returns `ERR_1`. `remove` with `data: "Friday"` deletes every note that mentions Friday, and `remove` without `data` deletes them all. Either way, the answer is `ok`.
- **Good:** the model calls `list_notes` to find the ID, then `delete_note` with that ID. The app can ask the user first, only one note is deleted, and the answer says which one.

## Why the good version should be called correctly more often

The good tools leave the model less to guess: the name matches the request, the description says when to use it, and the schema shows what a valid call looks like. When a call is still wrong, the error says how to fix it.

This is reasoning from the design, not a measurement. Testing real prompts in Claude and ChatGPT is what shows whether the model picks the right tool.
