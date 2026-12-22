# Step 00 notes: Are You Ready? Readiness Check

Route: On my own
Hours: in class 2 · at home 0 · total 2

## Tool versions

| Tool | Version |
| --- | --- |
| Node.js | v24.22.3 |
| npm | 11.19.1 |
| Git | 2.56.1.windows.2 |
| cf | 1.3.0 |

## The seven checks

| Check | Passed? | What I read |
| --- | --- | --- |
| 1. Git and GitHub | Pending: fork and clone done; commit, tag and push still to do | Nothing needed so far |
| 2. The terminal | Yes | Nothing needed |
| 3. Reading TypeScript | Yes | Nothing needed |
| 4. HTTP, JSON and APIs | Yes | Nothing needed |
| 5. SQL basics | Yes | Nothing needed |
| 6. Keeping secrets safe | Yes, with one correction: the bootcamp uses `cf workers secrets update NEON_URL`, not `wrangler secret put` | Nothing needed |
| 7. Working with Claude | Yes, in the Code tab, because I found no Projects option | Nothing needed |

## Bootcamp skill self-tests

Environment: Windows 10 Pro, version 10.0.19044, build 19044, Python 3.13.17

### Confirmed results

These are the results I saw when I ran the self-tests.

| Skill | Result |
| --- | --- |
| work-checker | 35 of 38 tests passed, 3 failed |
| practice-questions | Crashed before printing any results |

**work-checker: the three failed tests**

1. `--run reports a passing typecheck`
2. `a saved report carries a valid seal`
3. `a review below the seal doesn't count as an edit`

**practice-questions: the crash**

- Error: `FileNotFoundError: [WinError 2]`
- Location: `practice.py`, line 353, inside `selftest()`
- Missing file: `step-24-timed-practice/work/mock-c/my-answers.md`
- The tests after line 353 never ran, so their results are unknown.

### Suspected causes

Claude found these causes by reading the scripts. They match the failures, but
they have not been proven by fixing the code and running the tests again.

- **work-checker, failure 1:** the script starts `npm` without a shell. On
  Windows npm is `npm.cmd`, so Python probably can't find it, and the typecheck
  never runs.
- **work-checker, failures 2 and 3:** the report is saved as UTF-8, but the
  self-test reads it back with the Windows default encoding. The `…` character
  changes, so the seal no longer matches.
- **practice-questions crash:** the script looks for `/work/` with forward
  slashes, but Windows paths use backslashes. It probably saves the answers in
  `work/work/mock-c/`, so the test can't find them in `work/mock-c/`.

### What this means for my work

- The Step 00 checklist item "both self-tests pass" is **not met**.
- I did not change the scripts, because they belong to the bootcamp.
- `stepcheck --run` may wrongly report failures on Windows, so I will run
  `npm run typecheck` and `npm test` directly in each step.
- I will verify checker results independently.

## Reflection

- What I learned: I learned how to use Git and GitHub, work with PowerShell, understand APIs and SQL basics, and keep secrets safe.
- What was hard, and how I got past it: Installing and checking the required tools was difficult, especially the PowerShell execution-policy errors. I solved them by using the correct `.cmd` commands and checking the output step by step.
- What I will learn next on my own: I will learn TypeScript and MCP server development by following the bootcamp lessons and practising the examples.
