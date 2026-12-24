Live server: https://learn-mcp-step-03.hamza-mcp78.workers.dev/mcp

# Step 03 notes: Resources and Prompts

Route: On my own
Hours: in class 0 · at home 5 · total 5

## What I built and how to run it

This step adds the other two MCP primitives to the Step 02 notes server. The four notes tools are still there.

| Feature | What it does |
| --- | --- |
| `note://{id}` resources | Makes each saved note available for an app to attach. `resources/list` returns 50 notes per page, newest first, and `resources/read` returns one note's text |
| List-changed notification | Tells clients with an open `subscriptions/listen` stream on the same running copy of the Worker that a note was created or deleted |
| `summarize_notes` prompt | A ready-made request for a summary, with an optional `tag` |

The notes have no separate tags, so `tag` is the note's category: `call`, `meeting`, `follow_up` or `other`. Any other value is refused.

Run these commands inside `step-03-resources-and-prompts/`:

| Command | What it does |
| --- | --- |
| `npm install` | Installs the packages |
| `npm run dev` | Runs the server locally |
| `npm test` | Runs the tests |
| `npm run typecheck` | Checks the types |
| `npx vp lint` | Checks the code style |
| `npm run deploy` | Deploys the Worker to Cloudflare |

## My decisions

- Used a separate Worker and KV namespace for Step 03 to keep it independent from earlier steps.
- Used MCP Inspector to test resources and the summarize_notes prompt because I could not confirm them in Claude Desktop.
- Used fake customer data for testing to avoid using real customer information.

## Results

### Automated checks

- All 76 local tests pass: the 44 from Step 02 and 32 new ones for resources, notifications and the prompt. The typecheck and the lint pass too.
- A scripted check of the deployed server passed. It used one labelled test note and deleted it afterwards. All four tools worked, the `note://{id}` template was listed, `resources/list` and `resources/read` returned the note, and `summarize_notes` worked with no tag and with each of the four categories. The tag `pricing` was refused with error `-32602`.
- New notes took about 30 seconds to appear in the lists, and a deleted note took about as long to disappear. Workers KV can take up to a minute to update.
- List-changed notifications were tested only on my computer, not on the deployed server.

### Tests in the apps

| App | What was tested | Result | Evidence |
| --- | --- | --- | --- |
| Claude Desktop (Code tab) | `list_notes` and `get_note` through the connector | Worked: the saved note was listed and read in full | `claude.png` |
| ChatGPT | `list_notes` and `get_note` through the connector | Reported as successful, with the same note and full text | `chatgpt.png` |
| Claude Desktop | Attaching a note as a resource | Not confirmed: there is no evidence that it worked. Reading the resource was tested only in MCP Inspector, below | None |
| Claude Desktop | Running `summarize_notes` from a menu | Not confirmed: the prompt was tested only in MCP Inspector, below | None |
| ChatGPT | Which tools the connector exposes | All four: `list_notes`, `get_note`, `create_note` and `delete_note` | Observed in the app, no screenshot |
| ChatGPT | Resources and the `note://{id}` template | Not directly exposed, so a note could not be attached as a resource | Observed in the app, no screenshot |
| ChatGPT | The `summarize_notes` prompt | Not directly exposed, so it could not be picked and run | Observed in the app, no screenshot |

**How ChatGPT shows resources and prompts today (December 2026):** in my test, its connector exposed only the tools. This is a limitation of the ChatGPT connector, not a missing server feature: the same deployed server lists and returns both the resources and the prompt in MCP Inspector and in the scripted check. In ChatGPT the notes can still be reached through `list_notes` and `get_note`, which is why the tools stay.

In the Code tab, Claude was given only the connector's tools, not its resources or prompts. Both app screenshots show the app's written answer, not the raw tool call.

### Fallback tests in MCP Inspector

These are not app tests. The Inspector is a developer tool that talks to the deployed server directly, with no model.

| What was tested | Result | Evidence |
| --- | --- | --- |
| Run `summarize_notes` with the tag `meeting` | Returned one `user` message asking for a summary of the `meeting` notes | `inspector-prompt.png` (first half) and `inspector-prompt-2.png` (second half) |
| Read `note://8201850930608-3fa12750` | Returned the note's text as `text/plain` | `inspector-resource.png` |

The Inspector shows only the prompt's message, not a summary, because there is no model to act on it.

## Why MCP prompts are rarely used today, and how a skill differs

`summarize_notes` only writes a request. It doesn't read any notes: it returns one message, and the model then uses the attached resources and the notes tools to do the work.

Prompts are still in the MCP spec and are not deprecated, but few servers use them:

- **Someone has to pick them.** The user must know the prompt exists and choose it. If they just type "summarize my notes", the prompt is not used.
- **Clients show them differently.** One client may offer them in a menu and another may not show them at all, so a server can't rely on them.
- **They are only a message template.** The arguments are filled in and the text goes into the chat. A longer procedure, with supporting files, doesn't fit well.

A skill served over MCP (step 10) is packaged instructions that the model can load when a task needs them:

| | MCP prompt | Skill over MCP |
| --- | --- | --- |
| Who picks it | The user, often from a menu | The model, when the task matches the skill's description. The client may ask the user to approve the skill first |
| When it loads | When the user runs it, all at once | A short description first, and the full instructions only when they are needed |
| What it holds | One or more messages with arguments filled in | Instructions, and optional files |
| Best for | A fixed request the user wants to start themselves | A repeatable procedure the model should follow |

**Why a skill works better across clients:** it doesn't depend on each client having a prompt menu, or on the user knowing what to pick. The user asks in their own words and the model finds the right procedure. The client still has to support the Skills over MCP extension, which is in beta, so the tools must keep working without it.

## Tool, resource or prompt?

I used one question for each feature: who should decide to use it? If the model decides, it is a tool. If the app or the user attaches it as context, it is a resource. If the user picks it to start a task, it is a prompt.

| Feature | Type | Why it belongs there |
| --- | --- | --- |
| `list_notes` | Tool | The model decides when it needs to look for notes, and chooses the `limit` and `cursor` |
| `get_note` | Tool | The model chooses which note to read in the middle of an answer |
| `create_note` | Tool | It changes data. Tools can carry annotations that tell the app so |
| `delete_note` | Tool | It destroys data, so it is marked with `destructiveHint` and the app can ask the user first |
| `note://{id}` | Resource (template) | A note is read-only data at a fixed address, which the app or user attaches. Reading it changes nothing |
| The list of notes in `resources/list` | Resource (list) | It lets the app show which notes can be attached. The model doesn't call it |
| `summarize_notes` | Prompt | The user picks it to start a task they repeat, and can choose a category. It only writes the request |

The list-changed notification is none of the three. It is a message that supports the resources, by telling a listening app that its list is out of date.

### Could anything move?

Nothing needs to move in this step. These are the features I checked most closely:

- **`summarize_notes` would be better as a skill later.** It is really a procedure: where to look, how much to cover and how to answer. In step 10, a skill would let the model load it when the user asks in their own words. A skill is an extension to MCP, not a fourth primitive, so for now it stays a prompt.
- **`get_note` and `note://{id}` return the same text, and both should stay.** The tool lets the model fetch a note, and the resource lets a person attach one. The tool is also the way in for apps that don't show resources.
- **`list_notes` and `resources/list` overlap too.** The tool is for the model and the resource list is for the app, so removing either would leave one of them unable to find notes.
- **`create_note` and `delete_note` must stay tools.** An app may read a resource at any time, even more than once, so reading one must never change data.

One improvement doesn't involve moving anything: `list_notes` can't filter by category, so `summarize_notes` has to ask the model to check each note itself. An optional `category` input on `list_notes` would be more reliable. It would still be a tool, because the model chooses the filter.

## Practice

Practice: TODO

## Reflection

- What I learned: I learned how MCP resources, resource templates, and prompts work, and how to test them using MCP Inspector.
- What was hard, and how I got past it: It was difficult to verify resources and prompts in the client apps, so I used MCP Inspector to test them directly.
- What I will learn next on my own: I will learn more about MCP authentication, security, and how different MCP clients support tools, resources, and prompts.
