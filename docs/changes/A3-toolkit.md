# Change record: A3, the GigHold toolkit

Branch `a3-toolkit`, merging into `main` when A3 is accepted. Written at step A3.4, 2026-11-28.

## What was asked

Add-on A3 of GigHold: a second, separate app that drafts a short message from a GigHold customer to a band. The contract is [SPEC.md](../../SPEC.md) v1.0, approved by Blake on 2026-11-28 and frozen since. Per SPEC §1 it has to show four things:

1. An Express API in strict TypeScript, with input validation, fail-closed access and rate limiting.
2. A React page that runs in the browser.
3. An LLM call done safely: the prompt is code, the caller's text is data, output and time are capped, and spend is limited at the provider.
4. A verified deploy: the health route reports the commit that is running.

The work was done one step per prompt (A3.1 to A3.4), each planned first and approved by Blake before anything was written. Blake made every commit and every dashboard change.

## What the agent did, by commit

The agent is Claude Code. The "choices flagged" below are taken from the commit bodies, `PARKING_LOT.md` and the comments in the code.

### 920af9f, A3.0: the approved contract

`SPEC.md` v1.0 and `CLAUDE.md`, written in planning (drafted with Claude, approved by Blake) and committed by Blake before any code. It is not Claude Code's work. It is listed here because it is the first commit on `main` and the baseline everything after it is read against.

Choices flagged: the SPEC marks each fact as Sourced, From memory or Decision (SPEC §14), and each From memory item names the step that has to check it against the official docs.

### 28340a6, A3.1: scaffold, health-only server, exact pins

The Vite `react-ts` scaffold at the root, a `server/index.ts` that served `GET /health` only, and Node 24.21.0 pinned in `.node-version`.

Choices flagged:
- The scaffold was made with create-vite 9.4.0 (Vite 8.4.0) in a temp folder and copied in, so `SPEC.md` and `CLAUDE.md` were never at risk of being overwritten.
- Every dependency is pinned to an exact version, with no `^` or `~` ranges.
- The local port is 3001, to keep clear of GigHold's dev server on 3000.
- `CLAUDE.md` changed only in its Versions section.

### 7a2fa18, A3.2: the Express server

The `createApp` factory (`server/app.ts`), the access checks (`server/auth.ts`), validation (`server/validate.ts`), the in-memory rate limit (`server/rateLimit.ts`), the prompt builder (`server/prompt.ts`), the LLM client (`server/llm.ts`), and the tests (`tests/`).

Choices flagged:
- `trust proxy` is 1, because Render's docs don't state the hop count. Parked in `PARKING_LOT.md` for Blake to decide.
- `npm start` uses `--env-file-if-exists`, not `--env-file`, so Render starts without a `.env`.
- Auth runs before the body is read, so an unauthenticated caller can't make the server parse anything.
- An unknown field reports field `body`, so the response never repeats a name the caller chose.
- JSON 404 and JSON 500 bodies replace Express's defaults.
- Basic Auth covers unknown paths, so they are 401 without the sign-in.
- The app enforces the 15-second deadline itself and also passes it to the SDK.
- Tests beyond T1 to T6 were added for the body limit, non-JSON bodies, unknown paths and the order of checks.

### bdb6c02, A3.3: the workbench page

One React form (`src/App.tsx`), the page's one network call (`src/draft.ts`), and the brand kit files (bwai-brand 1.1.0) with self-hosted fonts and their license texts.

Choices flagged:
- The form sends exactly the four fields to `/draft` on its own origin, and the page shows nothing from a response except a draft. Every failure maps to a fixed message.
- The brand kit has no form-field class, so the fields are styled in `src/workbench.css` from kit tokens only. Parked.
- The brand kit has no disabled-button style, so the button reads "Drafting…" while a draft is in flight. Parked.
- MDN confirms only half of "the browser resends Basic Auth on same-origin fetch". Parked for Blake to check by running the page; resolved at A3.4.
- The tone list is repeated in `src/draft.ts` and `server/validate.ts`, because the page is compiled apart from the server.

### A3.4 (this step, not yet committed)

`README.md`, this change record, and one line in `PARKING_LOT.md` marked resolved. No code changed.

## What Blake checked

### Per commit (from the commit bodies)

| Commit | Checked by Blake |
|---|---|
| 920af9f | Approved the contract, 2026-11-28. |
| 28340a6 | Typecheck and build pass. `/health` returns 200 with commit `local`. An unknown path returns 404. `.env` is ignored by git. |
| 7a2fa18 | 27 tests pass. Typecheck (tests included) and build pass. With no `.env` the server starts and answers `/health` 200, `/api/copy` 401, `/` 401 with `WWW-Authenticate`, an unknown path 401, `/draft` 401. |
| bdb6c02 | 27 tests pass. Typecheck and build pass. With `.env`, `npm start` asks for Basic Auth and drafts a real message from `claude-haiku-5-5`, which also proves the browser resends Basic Auth on a same-origin fetch. Page checked at desktop width and at 390px. `/api/copy` returns 401 without the key and 200 with it. |

### Live checks on Render (SPEC §12)

Run by Blake against https://gighold-toolkit.onrender.com, with Render deploying the `a3-toolkit` branch at `bdb6c02`, before the merge to `main`.

| Check | Result |
|---|---|
| X1 | `/health`'s commit matched the pushed commit (`bdb6c02`). |
| X2 | The page asked for the sign-in and drafted a message. |
| X3 | `/api/copy` returned 401 without the key. |
| X4 | `/api/copy` returned 200 with Render's own key. |
| X5 | The $5.00 spend limit shows in the Claude Console. |

**Still to do after the merge:** Blake switches Render's branch to `main` and reruns X1 on the merge commit.

## After the merge (2026-11-29)

Added after A3 was accepted. The lines above are left as they were written at A3.4.

- A3.4, described above as "this step, not yet committed", is commit `e556b13`.
- A3 was accepted and merged into `main` on 2026-11-28 as `3df5917` (`--no-ff`).
- The step listed above as still to do is done. On 2026-11-28 Blake switched Render's branch to `main`, which deployed `3df5917`, and reran X1 on it: `/health` reported `3df5917`, and `/api/copy` without the key returned 401.
- On 2026-11-29 a docs-only commit restored the backslashes in the two escapes on README line 115, which had read as a bare `<` and `>`, and added this section. No code changed.

## How to roll it back

From quickest to most thorough. Blake does each of these; none needs a code change.

1. **Render's Rollback.** In the Render dashboard, roll the service back to an earlier deploy. The code in git is untouched.
2. **Revert the merge.** On `main`, run `git revert -m 1 <merge commit>` and push. Render then deploys the reverted `main`. The `-m 1` keeps `main`'s side of the merge.
3. **Suspend the Render service.** The URL stops answering and nothing can call the LLM. Resume it when ready.

**If a key is ever exposed, rotate it,** whichever of the above was done: make a new `ANTHROPIC_API_KEY` in the Claude Console and delete the old one; set a new `TOOLKIT_API_KEY`, `WORKBENCH_USER` or `WORKBENCH_PASSWORD` in Render (and in the local `.env` for local values). The $5.00 spend limit caps the cost in the meantime.
