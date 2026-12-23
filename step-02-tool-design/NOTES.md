https://learn-mcp-step-02.hamza-mcp78.workers.dev/mcp

# Step 02 notes: Designing Good Tools

Route: On my own
Hours: in class 0 · at home 10 · total 10

## What I built and how to run it

I replaced the Step 01 demo tools with four tools for customer notes. The notes are stored in Cloudflare Workers KV, so they are kept between requests.

| Tool | Purpose |
| --- | --- |
| `list_notes` | Lists saved notes, newest first, without their full text |
| `get_note` | Reads one note in full, by its ID |
| `create_note` | Saves a new note about a customer |
| `delete_note` | Permanently deletes one note, by its ID |

Each tool checks its input, returns structured data with a text version, and has annotations that say whether it reads, adds or deletes data. When something goes wrong, the error explains what to do next.

I also made a deliberately bad tool and compared it with the good ones in [examples/bad-vs-good-tool.md](examples/bad-vs-good-tool.md). It is only an example and is not part of the server.

Run these commands inside `step-02-tool-design/`:

| Command | What it does |
| --- | --- |
| `npm install` | Installs the packages |
| `npm run dev` | Runs the server locally |
| `npm test` | Runs the tests |
| `npm run typecheck` | Checks the types |
| `npx vp lint` | Checks the code style |
| `npm run deploy` | Deploys the Worker to Cloudflare |

## My decisions

I built this step with Claude, one instruction at a time, and asked for a review before creating anything on Cloudflare.

- **Refuse unknown inputs.** The review found that `list_notes` ignored a customer name it did not support and returned every note. I had this fixed, so the tool now returns an error.
- **Handle bad page cursors.** A wrong cursor could make it look as if there were no notes. I had this fixed before deploying too.
- **Fix the test helper properly.** I asked for its lint errors to be fixed without turning off any rules.
- **Use made-up data only.** The server has no sign-in yet, so anyone with the URL can use it.

## Results

- All 44 tests passed.
- The typecheck and the full lint passed.
- The deployment to Cloudflare succeeded.
- On the live server, all four tools worked in a scripted check, and a saved note could be read again in separate requests.

I then tried the same five prompts in Claude and ChatGPT. Both apps were connected to the same server, so they shared the same notes.

| Prompt | Claude | ChatGPT |
| --- | --- | --- |
| 1. Show my notes | Worked | Reported as done |
| 2. Save the Sunrise call | Saved it, then deleted its copy because a Sunrise note already existed | Reported as done |
| 3. Read the Moonlight note | Worked, and showed the full text | Reported as done |
| 4. Save the Greenleaf follow-up | Saved it, then deleted its copy because a Greenleaf note already existed | Reported as done |
| 5. Delete the Sunrise note | Not completed: the note was already gone | Reported as done, but not independently verified |

The ChatGPT column is ChatGPT's own summary, shown in `chatgpt.png`. I do not count its fifth test as passed. No Sunrise note was left on the server afterwards, but because both apps shared it, I cannot say which one deleted the note. Two Greenleaf notes were also left, so one is a duplicate.

## Practice

Practice:

## Reflection

**What I learned:** I learned how important it is to keep the names, descriptions and schemas of MCP tools clear. I also learned to store data with Workers KV so that it persists, and to test the tools.

**What was hard and how I solved it:** Some errors came up during setup, deployment and testing. With Claude's help, I checked the errors, ran the commands and got the tests to pass.

**What I want to learn next:** I want to learn MCP authentication and secure access.
