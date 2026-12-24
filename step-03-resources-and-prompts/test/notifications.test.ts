import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import worker from "../src/index.ts";
import { buildRequest, readReply } from "./mcp-client.ts";
import type { JsonObject, McpReply } from "./mcp-client.ts";

const LISTEN_ID = 77;
const MISSING_ID = "0000000000000-00000000";
const CHANGED = "notifications/resources/list_changed";
const sample = { customer: "Karachi Foods", title: "Wants a price list", body: "By Friday." };

const messageSchema = z.looseObject({
	method: z.string(),
	params: z.looseObject({ _meta: z.record(z.string(), z.json()).optional() }).optional(),
});
type Message = z.infer<typeof messageSchema>;

// These tests call the Worker's own fetch, not exports.default.fetch as the other
// tests do. There, the test runtime refuses to deliver to a stream that another
// call opened. Over real HTTP it works: the two curl commands show that.
const send = (method: string, params: JsonObject, id = 1): Promise<Response> =>
	worker.fetch(buildRequest(id, method, params), env, createExecutionContext());

const callTool = async (name: string, args: JsonObject): Promise<McpReply> =>
	readReply(await send("tools/call", { name, arguments: args }));

// Holds a subscriptions/listen stream open and collects the messages sent on it.
class Listener {
	readonly messages: Array<Message> = [];
	readonly #reader: ReadableStreamDefaultReader<Uint8Array>;

	private constructor(reader: ReadableStreamDefaultReader<Uint8Array>) {
		this.#reader = reader;
	}

	static async open(filter: Record<string, boolean>): Promise<Listener> {
		const response = await send("subscriptions/listen", { notifications: filter }, LISTEN_ID);
		expect(response.headers.get("Content-Type")).toContain("text/event-stream");
		if (!response.body) {
			throw new Error("The listen stream has no body");
		}
		const listener = new Listener(response.body.getReader());
		void listener.#collect();
		await vi.waitFor(() => {
			expect(listener.messages).toHaveLength(1);
		});
		return listener;
	}

	async #collect(): Promise<void> {
		const decoder = new TextDecoder();
		let buffer = "";
		for (;;) {
			const { done, value } = await this.#reader.read();
			if (done) {
				return;
			}
			const lines = (buffer + decoder.decode(value, { stream: true })).split("\n");
			buffer = lines.pop() ?? "";
			for (const line of lines) {
				if (line.startsWith("data:")) {
					this.messages.push(messageSchema.parse(JSON.parse(line.slice("data:".length))));
				}
			}
		}
	}

	count(method: string): number {
		return this.messages.filter((message) => message.method === method).length;
	}

	async close(): Promise<void> {
		await this.#reader.cancel();
	}
}

let listener: Listener | undefined;

// Leaves time for a notification that should not come.
const settle = (): Promise<void> =>
	new Promise((resolve) => {
		setTimeout(resolve, 50);
	});

async function createSample(): Promise<string> {
	const reply = await callTool("create_note", sample);
	return /\d{13}-[0-9a-f]{8}/.exec(reply.result?.content?.[0]?.text ?? "")?.[0] ?? "";
}

beforeEach(() => {
	vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
	vi.restoreAllMocks();
	await listener?.close();
	listener = undefined;
});

it("acknowledges the subscription before anything else", async () => {
	listener = await Listener.open({ resourcesListChanged: true });
	expect(listener.messages[0]).toMatchObject({
		method: "notifications/subscriptions/acknowledged",
		params: { notifications: { resourcesListChanged: true } },
	});
});

it("sends one notification when a note is created and one when it is deleted", async () => {
	listener = await Listener.open({ resourcesListChanged: true });
	const id = await createSample();
	await settle();
	expect(listener.count(CHANGED)).toBe(1);
	expect(listener.messages.at(-1)?.params?._meta).toMatchObject({
		"io.modelcontextprotocol/subscriptionId": LISTEN_ID,
	});

	await callTool("delete_note", { id });
	await settle();
	expect(listener.count(CHANGED)).toBe(2);
});

it("stays quiet when nothing changed", async () => {
	const id = await createSample();
	listener = await Listener.open({ resourcesListChanged: true });

	await callTool("list_notes", {});
	await callTool("get_note", { id });
	await callTool("delete_note", { id: MISSING_ID });
	await callTool("create_note", { ...sample, title: "" });
	vi.spyOn(env.NOTES, "put").mockRejectedValue(new Error("KV failed"));
	await callTool("create_note", sample);
	vi.spyOn(env.NOTES, "delete").mockRejectedValue(new Error("KV failed"));
	await callTool("delete_note", { id });

	await settle();
	expect(listener.count(CHANGED)).toBe(0);

	// The stream was working all along: a real change still gets through.
	vi.restoreAllMocks();
	await createSample();
	await settle();
	expect(listener.count(CHANGED)).toBe(1);
});

it("sends nothing to a client that did not ask for resource changes", async () => {
	listener = await Listener.open({ toolsListChanged: true });
	await createSample();
	await settle();
	expect(listener.count(CHANGED)).toBe(0);
});
