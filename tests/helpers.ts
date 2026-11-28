// Test helpers: a stand-in LLM client and the app on a random port.
// No test calls the real API (SPEC.md §0 decision 8, CLAUDE.md hard rule 12).
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { createApp, type AppConfig } from '../server/app.js'
import type { LlmClient, LlmRequest, LlmResult } from '../server/llm.js'

// Made-up values that exist only in tests.
export const TEST_KEY = 'test-toolkit-key-0123456789abcdef'
export const TEST_USER = 'tester'
export const TEST_PASSWORD = 'test-password'
export const TEST_MODEL = 'stand-in-model'

export const GOOD_BODY = {
  occasion: '50th birthday party',
  eventDate: '2027-03-14',
  tone: 'warm',
  note: 'Two sets, please.',
}

export interface StandIn {
  client: LlmClient
  /** Every request the app sent to the stand-in. */
  calls: LlmRequest[]
}

const DEFAULT_RESULT: LlmResult = {
  text: 'Hello band, we would love to have you play.',
  model: TEST_MODEL,
  inputTokens: 42,
  outputTokens: 17,
}

/** A stand-in LLM that records its calls and answers with `respond`. */
export function standInLlm(
  respond: (request: LlmRequest) => Promise<LlmResult> = () => Promise.resolve(DEFAULT_RESULT),
): StandIn {
  const calls: LlmRequest[] = []
  return {
    calls,
    client: {
      draft(request) {
        calls.push(request)
        return respond(request)
      },
    },
  }
}

export interface RunningApp {
  url: string
  close: () => Promise<void>
}

interface StartOptions {
  llm?: LlmClient | null
  config?: Partial<AppConfig>
  now?: () => number
}

/** Builds the app and listens on a random free port on this machine only. */
export function startApp(options: StartOptions = {}): Promise<RunningApp> {
  const app = createApp({
    llm: options.llm === undefined ? standInLlm().client : options.llm,
    config: {
      toolkitApiKey: TEST_KEY,
      workbenchUser: TEST_USER,
      workbenchPassword: TEST_PASSWORD,
      anthropicModel: TEST_MODEL,
      llmTimeoutMs: 15_000,
      commit: 'test',
      // A folder that doesn't exist: the tests don't need the built page.
      staticDir: fileURLToPath(new URL('./no-static-files', import.meta.url)),
      trustProxy: 1,
      ...options.config,
    },
    now: options.now ?? Date.now,
    log: () => {},
  })

  return new Promise((resolve, reject) => {
    // Port 0 asks the operating system for any free port; server.address()
    // then reports which one it chose.
    // Source: https://nodejs.org/api/net.html#serverlistenport-host-backlog-callback
    // Source: https://nodejs.org/api/net.html#serveraddress
    // Source: https://expressjs.com/en/5x/api/application#applisten
    const server = app.listen(0, '127.0.0.1', (error) => {
      if (error) {
        reject(error)
        return
      }
      const { port } = server.address() as AddressInfo
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise<void>((done) => {
            // Source: https://nodejs.org/api/http.html#servercloseallconnections
            // Source: https://nodejs.org/api/net.html#serverclosecallback
            server.closeAllConnections()
            server.close(() => done())
          }),
      })
    })
  })
}

export function bearer(key: string): Record<string, string> {
  return { Authorization: `Bearer ${key}` }
}

export function basic(user: string, password: string): Record<string, string> {
  return { Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}` }
}

/** POSTs a JSON body with Node's built-in fetch. */
export function postJson(
  url: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  // Source: https://nodejs.org/api/globals.html#fetch
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}
