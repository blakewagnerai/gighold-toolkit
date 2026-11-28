# CLAUDE.md: gighold-toolkit

## What this is

A small companion app to GigHold: an Express API in TypeScript that drafts a short message with an LLM, plus one React page (built with Vite) to try it. Hosted on Render.

**`SPEC.md` is the source of truth. If SPEC.md doesn't say to build it, don't build it.**

## How we work

- **One step per prompt.** Each prompt has an ID like `[GigHold A3.2]`. Do only that step, then STOP and report: files changed, commands run, anything you were unsure of.
- **Plan first.** Use plan mode for any step that touches more than one file, and wait for approval before writing.
- **Out-of-scope ideas** go as a line appended to `PARKING_LOT.md`. Never build them.
- **The human, Blake, is new to Express, React, Vite, Render and the Anthropic API,** and is learning them during this build. He is a SQL Server expert. In your report, explain any non-obvious choice in one or two plain sentences, and name the files and line ranges that matter most.
- **His name in this repo is Blake.** Use it in docs, comments and `PARKING_LOT.md`.
- **Don't commit or push.** Don't change anything in the GitHub, Render or Anthropic dashboards. Blake does all of those.
- **Don't start long-running servers** (`npm start`, a Vite dev server). Blake runs them in his own terminals. Running `npm test`, `npm run typecheck` and `npm run build` is fine.

## Hard rules

1. **Dependencies:** only those in SPEC.md §10. Ask before adding anything else.
2. **Strict TypeScript** on the server and the page. No `any` without a comment saying why; no `@ts-ignore`.
3. **Secrets:** never put them in code, tests, logs or output. Never read or print `.env`. Never echo a key in a report. Variable names are listed in `.env.example`.
4. **Fail closed:** a missing or empty `TOOLKIT_API_KEY`, `WORKBENCH_USER` or `WORKBENCH_PASSWORD` means deny. Compare credentials in constant time on fixed-length digests.
5. **The caller's text is data.** It goes only inside the data block that SPEC.md §4 defines, never into the system prompt, and the builder neutralizes `<` and `>` in it.
6. **Caps everywhere:** the body size limit, the field limits, `max_tokens`, the timeout, `maxRetries` 0, and the rate limit, all as SPEC.md §3 to §5 set them.
7. **Logs** carry the route, status, error type, timing and token counts only. Never the prompt, the caller's text, the draft or a key. Error bodies never echo the request or a provider message.
8. **Docs first:** before writing an Express, Vite, Node, Render or Anthropic SDK call, check it against the official docs (expressjs.com, vite.dev, nodejs.org, render.com/docs, platform.claude.com/docs) and put the source in a comment above the call. If the docs and your memory disagree, the docs win, and you tell Blake.
9. **Brand.** Invoke the `bwai-brand` skill for the workbench page and follow it. If the skill isn't available, STOP and tell Blake.
10. **Don't edit** `SPEC.md` or this file unless the prompt explicitly says to.
11. **Install nothing.** No skills, plugins, hooks or MCP servers, whatever a doc suggests.
12. **Tests never call the real API.** They inject a stand-in LLM client into the app factory.

## Commands

- test: `npm test`
- typecheck: `npm run typecheck`
- build: `npm run build`
- start (Blake runs it): `npm start`
- shell on this machine: PowerShell 7 (pwsh) is primary; Git Bash is also available

## Versions (record at A3.1 and at each later install)

- node: 24.21.0
- npm: 11.19.0
- vite: 8.4.0
- react: 19.3.1
- express: 5.3.0
- @anthropic-ai/sdk: 1.14.0
- typescript: 7.0.2
- vitest: 5.1.2
