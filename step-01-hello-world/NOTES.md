# Step 01 notes: Hello World: A Minimal Remote MCP Server on Cloudflare

Live server: https://learn-mcp-step-01.hamza-mcp78.workers.dev/mcp
Route: On my own
Hours: in class 0 · at home 6 · total 6

## What I built and how to run it

A remote MCP server built with TypeScript and Cloudflare Workers. It has two tools:

- `greet` takes a name and returns a greeting.
- `get_time` returns the current time, in UTC or in an IANA timezone such as `Asia/Karachi`.

Run these commands inside `step-01-hello-world/`:

| Command | What it does |
| --- | --- |
| `npm install` | Installs the packages |
| `npm run dev` | Runs the server locally at `http://localhost:5173/mcp` |
| `npm run typecheck` | Checks the types |
| `npm test` | Runs the tests |
| `npm run build` | Builds the Worker |
| `npm run deploy` | Deploys the Worker to Cloudflare |

## Results

- Typecheck passed.
- Build passed.
- All 5 tests passed, including the test that sends 20 `greet` calls at once and checks that each reply has its own name.
- Local: MCP Inspector verified both tools.
- Deployed: the server is live on Cloudflare Workers. MCP Inspector listed both tools at the live URL, and both were tested.
- Claude: connected to the live server as a custom connector. `greet` and `get_time` both worked.
- ChatGPT: connected to the live server as a custom MCP server. `greet` and `get_time` both worked.

## My decisions

I wanted to understand every part of building a remote MCP server, so I followed each step carefully. I kept the greet and get_time tools separate and created a fresh MCP server for every request to handle concurrent calls correctly.

## Practice

Practice:

## Reflection

- What I learned: I learned how to build, test, and deploy a remote MCP server using TypeScript and Cloudflare Workers. I also learned how MCP tools work and how to connect a remote server with Claude and ChatGPT.
- What was hard, and how I got past it: Understanding the configuration, MCP SDK, concurrency, and deployment process was challenging. I solved problems by following each step carefully, testing the server, and checking errors.
- What I will learn next on my own: I want to learn MCP authentication, more advanced tools, API integrations, and how to build useful AI-powered applications.
