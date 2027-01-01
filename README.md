# Hack My Code

![Hack My Code banner: a code editor with a red BREACHED stamp](docs/banner.svg)

**Write a function, watch real attacks break it in your browser, fix it, and replay the same attacks until they fail.**

[![Live demo](https://img.shields.io/badge/live%20demo-hack--my--code.vercel.app-ff4d2e)](https://hack-my-code.vercel.app)
[![Demo video](https://img.shields.io/badge/demo%20video-YouTube-ff0000?logo=youtube&logoColor=white)](https://youtu.be/zH7x65bye-w)
[![305 CodeFest](https://img.shields.io/badge/305%20CodeFest-December%202026-2743d6)](https://codecrunchglobal.vercel.app/hackathons/305-hackathon-series/)
[![Node](https://img.shields.io/badge/node-22-12805c?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![Tests](https://img.shields.io/badge/tests-10%20passing-12805c)](test/levels.test.js)

- **[Live demo](https://hack-my-code.vercel.app)**: runs in the browser, no sign-in, no install
- **[Demo video](https://youtu.be/zH7x65bye-w)** (1 min 12 s)
- Built from scratch during **[305 CodeFest Edition, December 2026](https://codecrunchglobal.vercel.app/hackathons/305-hackathon-series/)** (Session B, virtual, solo)
- Forked from the **[official starter repo](https://github.com/HACKUNIVERSITYWORLDWIDE/starter-hackathon-project)**, as the rules require
- Category: Best Overall (Devpost). The Gemma and Snowflake challenges depend on the optional AI coach, which needs API keys (see Scope)

## The problem

Most security lessons for beginners are slides. A student reads that `"SELECT ... WHERE name = '" + name + "'"` is dangerous, nods, and writes the same line the next day, because they never saw it fail.

Take a login function that builds its query by joining strings. Typing `admin' --` as the username turns the query into `SELECT ... WHERE username = 'admin' --' AND password = 'anything'`. Everything after `--` is a comment, so the password check disappears and the attacker is logged in as admin. Seeing that happen to your own code is what makes the fix stick.

The existing tools either give you a pre-made vulnerable app to poke at, or a quiz. Hack My Code runs the attacks against the function you are editing.

## How it works for the player

![Level 1 start](docs/01-start.png)
![Level 1 breached](docs/02-breached.png)
![Level 1 secured](docs/03-secured.png)

1. Pick a level. Each one is a short function with a real weakness already in it.
2. Edit the code in the left pane, or press Hint or Show a fix if you are stuck.
3. Press **Attack my code**. The attacks type themselves out one by one.
4. For SQL levels you see the exact query your database received, with the attacker's characters painted red.
5. Each attack is stamped BREACHED or BLOCKED, with what the attacker got ("Dumped the admin password").
6. Fix the code and press the button again. The same attacks replay against your new version.
7. A level only counts as secured when every attack fails **and** every real user can still do their job. Deleting all quotes or returning nothing does not pass.

The four levels:

- **The Login Door:** SQL injection in a login query (3 attacks).
- **The Leaky Search Box:** UNION-based data theft through a product search (2 attacks).
- **Somebody Else's Order:** broken access control, where a safe query still lets Alice read Bob's order (2 attacks).
- **The Friendly Comment:** cross-site scripting through unescaped HTML (3 attacks).

Other details:

- Progress and your code are saved in the browser's local storage.
- The page respects `prefers-reduced-motion` and the animation can be skipped with a click.
- Ctrl+Enter attacks, Tab indents.

## Architecture

```mermaid
flowchart LR
  E[Editor] --> W[Web Worker]
  W --> S[(SQLite in WebAssembly)]
  W --> R[Attack report]
  E --> F[Sandboxed iframe]
  F --> R
  R --> UI[Attack cards and verdict]
  UI -->|optional| A[Vercel API]
  A --> G[Gemma]
  A --> C[Snowflake Cortex]
```

- [public/js/levels.js](public/js/levels.js): the four levels, their attacks, the fixes and the "real users" checks.
- [public/js/engine.js](public/js/engine.js): runs one call of your function and decides if an attack succeeded. Shared by the browser and the tests.
- [public/js/worker.js](public/js/worker.js): runs your code off the page so an infinite loop is killed after 3 seconds.
- [public/js/sandbox.js](public/js/sandbox.js): the worker bridge, and the sandboxed iframe for the XSS level.
- [api/](api): three Vercel functions for the AI features. Keys stay on the server.

## Scope

| Part | Status |
|---|---|
| SQL attacks | Real. Your code runs against a real SQLite engine (sql.js, WebAssembly) in your tab. The data in it is made up. |
| XSS attacks | Real. The output is rendered in an iframe with `sandbox="allow-scripts"` and a CSP that blocks all network, so the injected script actually runs and is detected. |
| Level checks | Real. Each level is covered by tests (below). |
| Gemma explanation, code conversion | Implemented against the Gemini API and tried against the live API, where both work. Needs `GEMINI_API_KEY`. Google sometimes answers 503 when busy, so the server retries and falls back to the second hosted model. |
| Snowflake incident report | Implemented against the Cortex REST API. Needs `SNOWFLAKE_ACCOUNT` and `SNOWFLAKE_PAT`. Not verified against the live API yet. |

Without keys the two AI buttons show a built-in lesson for the level instead.

## Run it

Needs Node 22 or newer.

```bash
git clone https://github.com/AIVIETNAM-AIO-felixdoit/hack-my-code.git
cd hack-my-code
npm install
cp .env.example .env   # optional, only for the AI buttons
npm start              # http://localhost:3050
npm test
```

| Variable | Needed for | Meaning |
|---|---|---|
| `GEMINI_API_KEY` | Gemma buttons | Key from Google AI Studio |
| `GEMMA_MODEL` | optional | Defaults to `gemma-4-26b-a4b-it` |
| `SNOWFLAKE_ACCOUNT` | Incident report | Account identifier, for the `snowflakecomputing.com` host |
| `SNOWFLAKE_PAT` | Incident report | Programmatic access token |
| `SNOWFLAKE_MODEL` | optional | Defaults to `llama3.1-8b` |

## Results

```bash
npm test
```

10 tests, all passing. For every level the tests check two things: every attack breaches the starter code, and the reference fix blocks every attack while every legitimate user check still passes. Two more tests check that cheating does not win: a function that returns nothing, and a "fix" that just deletes quotes (which also breaks the user named O'Brien).

I also played all four levels end to end in headless Chrome against the deployed site: the starter code was breached in each level and the fix was accepted in each level.

## Bugs found while building

Playing the first build in a real browser showed that code with an infinite loop made the player wait 3 seconds for every attack and every user check, about 18 seconds in total. After the first timeout the remaining calls are now skipped, so the player sees the error at once.

A second problem was visual. The monospace font joined `--` into a single dash, so the SQL comment attack looked like a different query from the one the database received. Ligatures are now turned off for the whole page.

The seed data includes a user named O'Brien on purpose. A "fix" that just deletes quotes blocks every attack, but then O'Brien cannot log in. The real-user checks catch that, and a test covers it.

## Limits

- **Only JavaScript and SQLite.** The "bring your own code" button asks Gemma to port a function from another language, and I have not tested how well that works.
- **Four levels.** Other classes of bugs (path traversal, weak passwords, CSRF) are not covered.
- **The attacks are fixed.** A clever fix that blocks these attacks but fails against a different payload would still pass.
- **Not a scanner.** It teaches by example. It does not audit your real projects.

What's next:

1. Check the Snowflake incident report against the live Cortex API, and add tests for the output handling of both AI features.
2. Add levels for path traversal and password storage.
3. Generate extra attack payloads per level so fixes are tested against more than the fixed set.

## Credits and license

- [sql.js](https://github.com/sql-js/sql.js) (MIT) provides SQLite in WebAssembly.
- Fonts: Archivo and JetBrains Mono from Google Fonts.
- Attack and fix categories follow the OWASP Top 10 naming.
- The attacks only ever run against a throwaway in-memory database. Only test systems you own.
