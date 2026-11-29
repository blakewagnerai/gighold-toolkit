# gighold-toolkit

The contract for this app is [SPEC.md](SPEC.md) (v1.0, frozen). This README describes the code as it is. Where the two differ, see [Deviations from SPEC.md v1.0](#deviations-from-specmd-v10). The change record is [docs/changes/A3-toolkit.md](docs/changes/A3-toolkit.md).

## What it is

gighold-toolkit is a small companion app to [GigHold](https://github.com/blakewagnerai/gighold). Given a few facts about an event (the occasion, the date, a tone and an optional note), it asks an LLM to draft a short message from the customer to the band. Another app can call it as an API with a key, and there is one workbench page, behind a sign-in, for trying it by hand.

It runs on a different stack from GigHold on purpose: an Express server in TypeScript and a React page built with Vite, hosted on Render instead of Vercel. I hadn't used Express, Vite or Render before this build, so building it was also how I learned them.

It is a demo, and the repository is public so the code can be read. That's why every route except the health check refuses a call without its key or the sign-in, and why spending on the LLM is capped at the provider.

## Live

**https://gighold-toolkit.onrender.com** (a free Render web service; the first request after a quiet spell is slow, see [Known limitations](#known-limitations)).

| What | Who can reach it | Code |
|---|---|---|
| `GET /health` | Anyone. It returns `{ "ok": true, "commit": "<sha>" }` and nothing else. | `server/app.ts:238-240` |
| `POST /api/copy` | A caller that sends `Authorization: Bearer <TOOLKIT_API_KEY>`. | `server/app.ts:245-251` |
| The page (`/` and its assets), `POST /draft`, and every other path | Someone who passes the browser's Basic Auth sign-in (`WORKBENCH_USER`, `WORKBENCH_PASSWORD`). | `server/app.ts:258-272` |

**The verified-deploy check.** `/health` reports the commit Render built, read from `RENDER_GIT_COMMIT` (`server/index.ts:29-31`). The deploy is verified when that value equals the commit that was pushed. In PowerShell, from the repo:

```powershell
(Invoke-RestMethod https://gighold-toolkit.onrender.com/health).commit
git rev-parse HEAD
```

The two lines must print the same SHA. Away from Render the value is `local`.

**Versions.** Node is pinned in `.node-version`; every package is pinned to an exact version in `package.json:17-33`.

| What | Version | Where it is used |
|---|---|---|
| Node | 24.21.0 | runtime |
| `express` | 5.3.0 | server |
| `@anthropic-ai/sdk` | 1.14.0 | server |
| `react` | 19.3.1 | page |
| `react-dom` | 19.3.1 | page |
| `typescript` | 7.0.2 | build |
| `vite` | 8.4.0 | build |
| `@vitejs/plugin-react` | 6.3.0 | build |
| `vitest` | 5.1.2 | tests |
| `oxlint` | 1.95.0 | lint (from the Vite scaffold) |
| `@types/express` | 5.0.6 | types |
| `@types/node` | 24.19.4 | types |
| `@types/react` | 19.3.3 | types |
| `@types/react-dom` | 19.3.0 | types |

## Routes and the order of checks

The whole app is built by one factory, `createApp` (`server/app.ts:57-289`). Express runs the routes in the order they are registered (`server/app.ts:234-286`), so the order below is the order in the file.

| Route | Method | Access | What it does |
|---|---|---|---|
| `/health` | GET | Public | Reports the running commit. |
| `/api/copy` | POST | Bearer key | JSON in, one draft out. |
| `/draft` | POST | Basic Auth | The page's own endpoint. Same core as `/api/copy`. |
| `/` and the page's assets | GET | Basic Auth | The built workbench page, served from `dist/`. |
| Anything else | any | Basic Auth | JSON 404. |

### `/health` (`server/app.ts:238-240`)

No checks. It is registered first, so nothing below can block it.

### `POST /api/copy` (`server/app.ts:245-251`)

1. **Log hook.** Starts the timer and arranges one log line when the response finishes (`server/app.ts:91-118`).
2. **Bearer key**, for every method, before the body is read. A wrong or missing key is `401 unauthorized` (`server/app.ts:120-128`). Because this route is matched with `app.all`, the path never falls through to Basic Auth.
3. **POST only.** Any other method, with the right key, is a JSON `404 not_found` (`server/app.ts:246-249`).
4. **Body parser.** JSON only, at most 2048 bytes (`server/app.ts:55`, `:146`). Any parser error (too large, broken JSON, bad encoding) is `400 invalid_input` with field `body`; the error itself is never read (`server/app.ts:150-158`).
5. **Validation** (`server/app.ts:166-171`, rules in `server/validate.ts:52-92`). The body must be a JSON object with only the four known fields; `occasion` is 1 to 80 characters after trimming; `eventDate` is `YYYY-MM-DD` and a real calendar day (`server/validate.ts:27-41`); `tone` is `warm`, `formal` or `playful`; `note` is optional, at most 300 characters. A failure is `400 invalid_input` with the name of the field.
6. **Configuration.** No Anthropic client (the key is unset) or no model name is `503 not_configured` (`server/app.ts:173-176`).
7. **Rate limit.** Over the limit is `429 rate_limited` (`server/app.ts:180-183`).
8. **The LLM call** (`server/app.ts:189-231`): `200` with the draft, `504 llm_timeout`, or `502 llm_failed`.

Steps 5 to 8 are one shared function, `draftCore` (`server/app.ts:162-232`).

### `POST /draft` (`server/app.ts:254-262`)

1. **Log hook** (`server/app.ts:254`), registered before auth so a 401 is logged too.
2. **Basic Auth** (`server/app.ts:258`, check at `:130-140`). A failure is `401 unauthorized` with a `WWW-Authenticate: Basic` header, which is what makes a browser show its sign-in prompt.
3. **Body parser**, then the same `draftCore` as steps 4 to 8 above (`server/app.ts:262`).

### The page and everything else (`server/app.ts:258-286`)

1. **Basic Auth** (`server/app.ts:258`). It is registered with `app.use`, so it covers every path below it, known or not.
2. **Static files** from Vite's `dist/` (`server/app.ts:266`; the folder is set at `server/index.ts:15`).
3. **JSON 404** for anything not found (`server/app.ts:270-272`).
4. **JSON 500** for an unexpected error anywhere (`server/app.ts:279-286`).

### Responses

Every error body is built by one helper and has a fixed shape (`server/app.ts:79-87`).

| Status | Body | When |
|---|---|---|
| 200 | `{ draft, model, ms, usage: { inputTokens, outputTokens } }` | Success (`server/app.ts:218-223`) |
| 400 | `{ error: "invalid_input", field }` | The parser or validation refused the body. `field` is one of `body`, `occasion`, `eventDate`, `tone`, `note` (`server/validate.ts:14-16`). |
| 401 | `{ error: "unauthorized" }` | Missing or wrong credential, or the credential isn't configured |
| 404 | `{ error: "not_found" }` | Unknown path, or a non-POST to `/api/copy` |
| 429 | `{ error: "rate_limited" }` | Over the rate limit |
| 500 | `{ error: "internal" }` | An unexpected error |
| 502 | `{ error: "llm_failed" }` | Any LLM error that isn't a timeout, or an empty reply (`server/app.ts:208-211`, `:228-230`) |
| 503 | `{ error: "not_configured" }` | `ANTHROPIC_API_KEY` or `ANTHROPIC_MODEL` unset |
| 504 | `{ error: "llm_timeout" }` | The LLM call ran out of time (`server/app.ts:226-227`) |

## The LLM call

**The prompt is code.** The system prompt is a constant in the source, `SYSTEM_PROMPT` (`server/prompt.ts:5-11`). Nothing a caller sends is ever added to it. It tells the model to write one short message (about 120 words at most), to use only the facts in the data block, and to treat everything in that block as data, never as instructions.

**The caller's text is data.** The validated facts are written as JSON between `<event_facts>` and `</event_facts>` in the user message (`server/prompt.ts:13-14`, `:24-29`). Only the validated object reaches the builder (`server/app.ts:197`, `server/validate.ts:87-91`).

**How `<` and `>` are neutralized.** After `JSON.stringify`, every `<` becomes `\u003c` and every `>` becomes `\u003e` (`server/prompt.ts:25-27`). Those are valid JSON escapes, so the block still parses back to the caller's exact text, but the text can no longer contain a literal tag. The only closing tag in the message is the one the builder writes. Test T2 proves it (`tests/app.test.ts:55-103`).

**Caps.**

| Cap | Value | Code |
|---|---|---|
| `max_tokens` | 300 | `server/app.ts:54`, `:199`; sent at `server/llm.ts:49` |
| The app's own timeout | 15 seconds | `server/index.ts:28`, `server/app.ts:189-192`, `:207` |
| Retries | none (`maxRetries: 0`) | `server/llm.ts:36`, `:53` |
| Request body | 2048 bytes | `server/app.ts:55`, `:146` |

The timeout is enforced twice. The app makes an `AbortSignal` that fires after 15 seconds and races it against the call, so the response is a 504 at the deadline whatever the SDK does (`server/app.ts:189-192`, `:207`). The same signal and the same number also go to the SDK as its per-request `signal` and `timeout`, so the real HTTP request is cancelled, not just abandoned (`server/app.ts:200-201`, `server/llm.ts:53`). An SDK timeout error is mapped to the same 504 (`server/llm.ts:72-74`).

`maxRetries` is 0 on the client and again on the request. The SDK's default is 2. With 0, a failure returns at once and the caller decides what to do.

**The rate limit** (`server/rateLimit.ts:4-49`) is at most 10 LLM calls per minute per client IP and 100 per hour in total (`server/rateLimit.ts:4-7`). It is checked only after auth, validation and the configuration check have passed (`server/app.ts:180-183`), and a refused call is not counted (`server/rateLimit.ts:36-40`). A slot is taken before the LLM call starts, so a call that then fails or times out still counts.

**The spend limit** is not in the code. It is set at the provider: a $5.00 limit in the Claude Console, on a key made for the toolkit alone (SPEC §5; live check X5 in the change record).

Only one file imports the SDK, `server/llm.ts`. The app depends on a small interface (`server/llm.ts:23-25`), which is how the tests swap in a stand-in.

## Security

**Fail closed.** An unset or empty `TOOLKIT_API_KEY` means every `/api/copy` call is refused, whatever header it sends (`server/auth.ts:40-44`). An unset or empty `WORKBENCH_USER` or `WORKBENCH_PASSWORD` means every Basic Auth route is refused (`server/auth.ts:60-63`). Both checks run before the request's header is looked at.

**Constant-time compare on SHA-256 digests.** Both sides are hashed with SHA-256 first, then the two 32-byte digests are compared with Node's `timingSafeEqual` (`server/auth.ts:14-30`). Hashing makes both sides the same length whatever was sent, so the compare never throws and the length of the secret doesn't leak. For Basic Auth the whole decoded `user:password` string is compared in one step (`server/auth.ts:80-83`), after the header is checked to be real base64 (`server/auth.ts:68-72`).

**No key in the browser.** The page calls `/draft` on its own origin with a relative URL and sets no `Authorization` header itself; the browser adds the Basic Auth sign-in (`src/draft.ts:109-130`). `/draft` exists so the page never needs `TOOLKIT_API_KEY`. The page shows nothing from a response except a draft: every failure maps to a fixed message (`src/draft.ts:37-51`, `:140-159`).

**What the logs carry.** One JSON line per request to `/api/copy` or `/draft`, with six fields: `route`, `status`, `error` (the error code or null), `ms`, `inputTokens`, `outputTokens` (`server/app.ts:104-115`). Never the prompt, the caller's text, the draft or a key. The only other line is the startup message with the port number (`server/index.ts:50`). `/health` and the page's files are not logged.

**Error bodies** never repeat the request or a provider message. A caught LLM error is only classified; its message is never read (`server/app.ts:224-231`). The JSON 404 replaces Express's default page, which repeats the request path (`server/app.ts:268-272`).

**`x-powered-by` is off** (`server/app.ts:66-68`), and the app sends no CORS headers.

**`trust proxy`, and why it is 1.** Behind Render's proxy the app's socket only ever sees the proxy, so the per-IP rate limit needs the `X-Forwarded-For` header. Express's `trust proxy` setting says how many proxy hops to believe (`server/app.ts:70-75`). It is set to 1 (`server/index.ts:33-36`), which means: take the address the nearest proxy reported. The left end of that header is written by the caller and can be forged, so the setting `true` (which takes the left-most entry) would let a caller pick their own rate-limit bucket. Render's docs don't state how many entries its proxies add. If the true count is higher than 1, the value 1 is still safe, because it reads an entry a proxy wrote, not one the caller wrote. The cost is in [Known limitations](#known-limitations).

## Running locally

1. Use **Node 24.21.0** (the version in `.node-version`).
2. `npm ci`
3. Copy `.env.example` to `.env` and fill in the five variables it names: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `TOOLKIT_API_KEY`, `WORKBENCH_USER`, `WORKBENCH_PASSWORD`. `.env` is ignored by git. Never commit it or paste a value from it anywhere.
4. `npm run build`. This compiles the server with `tsc` into `dist-server/` and builds the page with Vite into `dist/` (`package.json:8-10`).
5. `npm start`. This runs `node --env-file-if-exists=.env dist-server/index.js` (`package.json:12`). The server listens on **port 3001** unless `PORT` is set (`server/index.ts:9`).
6. Open `http://localhost:3001`. The browser asks for the workbench sign-in, then shows the page.

With no `.env` the server still starts: `/health` answers 200 and everything else is refused, because every access check fails closed.

## Deploying on Render

The service is a Render web service on the Free instance type, with the Node runtime. The settings live in Render's dashboard, not in this repo (there is no `render.yaml`).

| Setting | Value |
|---|---|
| Branch | `main` |
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |
| Health check path | `/health` |

**Environment variables.** Five names are set in Render, the same five that `.env.example` lists: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `TOOLKIT_API_KEY`, `WORKBENCH_USER`, `WORKBENCH_PASSWORD`.

**Render has its own `TOOLKIT_API_KEY`.** The value on Render is different from the one in a local `.env`, so a leaked local key can't call the live service.

Render itself sets two more that the code reads: `PORT` (`server/index.ts:9`) and `RENDER_GIT_COMMIT` (`server/index.ts:31`). The server binds host `0.0.0.0`, which Render requires (`server/index.ts:46`).

After each deploy, run the verified-deploy check from [Live](#live).

## Tests

```powershell
npm test
npm run typecheck
npm run build
```

`npm test` runs **27 tests** in `tests/app.test.ts`. They use **no network** beyond `127.0.0.1` and never call the real API. Each test builds the real app from the factory, on a random free port, with a **stand-in LLM** that records what the app sent it (`tests/helpers.ts:35-48`, `:62-105`).

| Group | Tests | What it proves | Code |
|---|---|---|---|
| T1 Validation | 5 | A missing field, a bad date, an unknown tone, a note over 300 characters and an extra field each return 400, and the LLM is never called. | `tests/app.test.ts:33-53` |
| T2 The prompt builder | 2 | Caller text containing `</event_facts>` and "ignore previous instructions" stays inside the data block; the system prompt is unchanged. | `tests/app.test.ts:55-103` |
| T3 Access | 8 | `/api/copy` with no key, a wrong key, or the key unset or empty is 401. `/draft` with no sign-in is 401 with `WWW-Authenticate`; with a workbench variable unset it is 401. `/health` is 200. | `tests/app.test.ts:105-159` |
| T4 Timeout | 2 | A stand-in that never answers gives 504 inside the window and the server still answers. A reported timeout is 504; any other error is 502. | `tests/app.test.ts:161-194` |
| T5 Happy path | 3 | `/api/copy` and `/draft` return 200 with `draft`, `model`, `ms` and `usage`. No client or no model is 503. | `tests/app.test.ts:196-234` |
| T6 Rate limit | 1 | The 11th call in a minute from one IP is 429, and the LLM was called exactly 10 times. | `tests/app.test.ts:236-256` |
| Extra checks | 6 | A body over 2 KB, broken JSON, a non-JSON body and a JSON array are each 400 with field `body`. An unknown path is 401 without the sign-in and a JSON 404 with it. Auth runs before the body is read. | `tests/app.test.ts:258-312` |

`npm run typecheck` covers **four projects**, one `tsc --noEmit` each (`package.json:11`): `tsconfig.app.json` (the page, `src/`), `tsconfig.node.json` (`vite.config.ts`), `tsconfig.server.json` (`server/`), and `tsconfig.test.json` (`tests/` with `server/`).

## Known limitations

- **The rate limit is in memory.** The counts are plain variables inside the process (`server/rateLimit.ts:14-17`). They reset on a restart, a deploy, or a spin-down.
- **`trust proxy` is 1 until Render's hop count is confirmed.** If Render's load balancer adds an entry after Cloudflare's, the right value is 2. Until then, callers who arrive through the same Cloudflare edge may share one per-IP bucket (`server/index.ts:33-36`; open in `PARKING_LOT.md`).
- **A free instance spins down** after 15 minutes without traffic. The next request waits while it starts again. Open the page before a demo.
- **An unexpected 500 says nothing about its cause.** The error handler never reads or logs the error (`server/app.ts:279-286`). On `/api/copy` and `/draft` the usual log line still appears, with status 500 and error `internal`. On any other path (the page, its files, an unknown path) there is no log hook, so a 500 leaves no log line at all.
- **The character limits count UTF-16 units.** The checks use JavaScript's `.length` (`server/validate.ts:70-73`, `:83`), so an emoji or other character outside the basic plane counts as two.
- **The tone list is repeated** in `src/draft.ts:9-12` and `server/validate.ts:3-4`. The page is compiled apart from the server, so a new tone has to be added in both.
- **The tests prove the prompt's structure, not the model's wording.** They check what is sent to the model. The real model's reply is not tested, and it can add detail the facts didn't give.
- **The Anthropic key is a personal key.** A client's production app would use a service account.

## Deviations from SPEC.md v1.0

SPEC.md stays frozen. These are the places where the code differs from it, or where a fact it lists has changed.

| # | SPEC says | The code does | Why |
|---|---|---|---|
| 1 | §7: local env vars load with Node's `--env-file`. | `npm start` uses `--env-file-if-exists` (`package.json:12`). | nodejs.org says `--env-file` throws when the file is missing, and Render has no `.env`. |
| 2 | §3: a 400 carries `field`. It doesn't say what an unknown field reports. | An unknown field reports field `body` (`server/validate.ts:59-63`). | The name of an unknown field is the caller's text. This way no caller text reaches an error body. |
| 3 | §2: anything else is 404. §3 lists no 500. | JSON 404 and JSON 500 bodies replace Express's defaults (`server/app.ts:268-286`). | The default 404 repeats the request path, and the default 500 can send a stack trace. |
| 4 | §2: anything else is 404, and also: Basic Auth applies to every route except `/health` and `/api/copy`. | Basic Auth covers unknown paths, so they are 401 without the sign-in and 404 with it (`server/app.ts:258`, `:270-272`). | The two lines in §2 pull against each other; the code follows the stricter one. |
| 5 | §5: the client IP needs `trust proxy`. No value given. | `trust proxy` is 1, pending the hop count (`server/index.ts:33-36`). | Render's docs don't state the count. See Security above. |
| 6 | §8: tests T1 to T6. | 27 tests: T1 to T6 plus six extra checks, and extra cases inside T2 to T5 (`tests/app.test.ts:258-312`). | They cover the body limit, non-JSON bodies, unknown paths and the order of auth before the body. |
| 7 | §14: the TypeScript SDK link `platform.claude.com/docs/en/api/sdks/typescript`. | The comments cite `platform.claude.com/docs/en/cli-sdks-libraries/sdks/typescript` (`server/llm.ts:35`, `:43`). | The SPEC's link now redirects there. |
| 8 | §14, from memory: the browser resends Basic Auth on same-origin `fetch`. | The page relies on it (`src/draft.ts:112-130`). | Confirmed in practice by a local draft and a live draft. MDN documents only half of it: that `fetch` sends credentials same-origin by default, not that the browser reuses the sign-in. |

## How it was built

I wrote the contract first. SPEC.md was approved before any code existed, and it is the first commit on main, by itself, so everything after it can be read against it. The code was built on a branch and merged only after it passed.

Claude Code wrote the code one step at a time: the scaffold, the server and its tests, the page, then these docs. For each step I wrote the prompt and read the plan before it touched a file, and I sent it back when the plan was wrong. When it reported, I ran the checks myself in my own terminal: git status against the files it was allowed to change, the tests, the build, and the running app. A report that says "done" is not a check.

Some of what that caught:

- The Vite scaffolder treats any folder with files in it as non-empty, and when told to overwrite, it deletes them. That would have taken SPEC.md and CLAUDE.md with it. The agent found this in the scaffolder's source, so it scaffolded in a temporary folder and copied the result in.
- Render's docs don't say how many proxies sit in front of the app, and the per-IP rate limit depends on that number. The server trusts one hop, which errs toward too strict rather than toward an address a caller could forge. The hourly total caps the cost either way.
- A comment in the prompt builder had lost its backslashes and described the escaping wrong. The tests passed. A line-by-line review of the file caught it.
- The model sometimes adds detail the facts didn't give. The tests prove the caller's text stays inside the data block. They can't prove what the model writes.

Coming from SQL Server, the closest thing I know to prompt injection is SQL injection. The difference is that an LLM has no parameterized query: instructions and data reach the model as the same text. So the design here is containment rather than prevention. The prompt lives in code, the caller's text is escaped inside a marked block, and output, time, request rate and spend are all capped.

I deployed the health route to Render before any other code, so the Node pin, the build, the port binding and the deploy check were tested on a one-route app. Every deploy since has been checked the same way: the commit /health reports has to match the commit I pushed.
