// The app factory (SPEC.md §2 to §5). It takes its dependencies and returns
// the Express app. It never reads process.env and never listens, so tests can
// build it with a stand-in LLM client (SPEC §0 decision 8).
import express, {
  type ErrorRequestHandler,
  type Express,
  type Request,
  type RequestHandler,
  type Response,
} from 'express'
import { basicMatches, bearerMatches } from './auth.js'
import { LlmTimeoutError, type LlmClient } from './llm.js'
import { buildUserMessage, SYSTEM_PROMPT } from './prompt.js'
import { createRateLimiter } from './rateLimit.js'
import { validateBody } from './validate.js'

export interface AppConfig {
  toolkitApiKey: string | undefined
  workbenchUser: string | undefined
  workbenchPassword: string | undefined
  anthropicModel: string | undefined
  /** How long one LLM call may take. 15000 in production (SPEC §4). */
  llmTimeoutMs: number
  /** What /health reports. */
  commit: string
  /** The folder holding the built page (Vite's dist/). */
  staticDir: string
  /** Express's "trust proxy" setting: the number of proxy hops to trust. */
  trustProxy: number
}

export interface AppDeps {
  /** null when ANTHROPIC_API_KEY is unset. */
  llm: LlmClient | null
  config: AppConfig
  /** The clock for the rate limiter, in milliseconds. */
  now: () => number
  /** Receives one line per LLM-route request. */
  log: (line: string) => void
}

type LlmRoute = '/api/copy' | '/draft'

// What the log line needs, kept per response. A WeakMap avoids res.locals,
// which Express types as `any`.
interface RequestState {
  route: LlmRoute
  startedAt: number
  errorType: string | null
  inputTokens: number | null
  outputTokens: number | null
}

const MAX_TOKENS = 300
const BODY_LIMIT_BYTES = 2048

export function createApp(deps: AppDeps): Express {
  const { llm, config, log } = deps
  const limiter = createRateLimiter(deps.now)
  const states = new WeakMap<Response, RequestState>()

  // express() creates the application.
  // Source: https://expressjs.com/en/5x/api/express/#overview
  const app = express()

  // Turns off the "X-Powered-By: Express" response header (SPEC §5).
  // Source: https://expressjs.com/en/5x/api/application#appdisable
  app.disable('x-powered-by')

  // With a number n, req.ip is the address at most n hops from the app: the
  // socket address is the first hop and the rest are read from
  // X-Forwarded-For from right to left. `true` would take the left-most
  // entry, which the caller controls.
  // Source: https://expressjs.com/en/guide/behind-proxies.html
  app.set('trust proxy', config.trustProxy)

  // Sends an error body and remembers the error type for the log line. The
  // body is always a fixed shape; it never repeats the request.
  function fail(res: Response, status: number, error: string, field?: string): void {
    const state = states.get(res)
    if (state !== undefined) {
      state.errorType = error
    }
    // Source: https://expressjs.com/en/5x/api/response#resstatus
    // Source: https://expressjs.com/en/5x/api/response#resjson
    res.status(status).json(field === undefined ? { error } : { error, field })
  }

  // Writes one log line when the response is done: the route, status, error
  // type, timing and token counts. Nothing else (SPEC §4).
  function logHook(route: LlmRoute): RequestHandler {
    return (_req, res, next) => {
      const state: RequestState = {
        route,
        startedAt: performance.now(),
        errorType: null,
        inputTokens: null,
        outputTokens: null,
      }
      states.set(res, state)
      // 'finish' is emitted when the response has been handed off to the
      // operating system.
      // Source: https://nodejs.org/api/http.html#event-finish
      res.on('finish', () => {
        log(
          JSON.stringify({
            route: state.route,
            status: res.statusCode,
            error: state.errorType,
            ms: Math.round(performance.now() - state.startedAt),
            inputTokens: state.inputTokens,
            outputTokens: state.outputTokens,
          }),
        )
      })
      next()
    }
  }

  const requireBearer: RequestHandler = (req, res, next) => {
    // req.get(field) reads a request header, case-insensitively.
    // Source: https://expressjs.com/en/5x/api/request/#reqget
    if (!bearerMatches(req.get('authorization'), config.toolkitApiKey)) {
      fail(res, 401, 'unauthorized')
      return
    }
    next()
  }

  const requireBasic: RequestHandler = (req, res, next) => {
    if (!basicMatches(req.get('authorization'), config.workbenchUser, config.workbenchPassword)) {
      // The header that makes a browser show its sign-in prompt.
      // Source: https://expressjs.com/en/5x/api/response#resset
      // Source: https://www.rfc-editor.org/rfc/rfc7617#section-2
      res.set('WWW-Authenticate', 'Basic realm="GigHold Toolkit", charset="UTF-8"')
      fail(res, 401, 'unauthorized')
      return
    }
    next()
  }

  // express.json parses a JSON body into req.body, only when the Content-Type
  // is application/json. `limit` as a number is a size in bytes. With the
  // default `strict`, only objects and arrays are accepted.
  // Source: https://expressjs.com/en/5x/api/express/#expressjson
  const parseJson = express.json({ limit: BODY_LIMIT_BYTES })

  // Any parser error (too large, bad JSON, bad encoding) becomes the same 400.
  // The error itself is never read, so nothing from it can reach the response.
  const jsonBody: RequestHandler = (req, res, next) => {
    parseJson(req, res, (error?: unknown) => {
      if (error !== undefined && error !== null) {
        fail(res, 400, 'invalid_input', 'body')
        return
      }
      next()
    })
  }

  // The shared core of /api/copy and /draft. Auth and the body parser have
  // already run. Order: validation, configuration, rate limit, the LLM call.
  async function draftCore(req: Request, res: Response): Promise<void> {
    // req.body is undefined when no body was parsed (for example, the
    // Content-Type was not JSON). validateBody rejects that as "body".
    // Source: https://expressjs.com/en/5x/api/request/#reqbody
    const body: unknown = req.body
    const checked = validateBody(body)
    if (!checked.ok) {
      fail(res, 400, 'invalid_input', checked.field)
      return
    }

    if (llm === null || !config.anthropicModel) {
      fail(res, 503, 'not_configured')
      return
    }

    // req.ip follows the "trust proxy" setting above.
    // Source: https://expressjs.com/en/5x/api/request/#reqip
    if (!limiter.tryTake(req.ip ?? 'unknown')) {
      fail(res, 429, 'rate_limited')
      return
    }

    // The app's own deadline. AbortSignal.timeout(ms) returns a signal that
    // aborts after ms milliseconds. The signal also goes to the client, so
    // the real request is cancelled, not just abandoned.
    // Source: https://nodejs.org/api/globals.html#static-method-abortsignaltimeoutdelay
    const signal = AbortSignal.timeout(config.llmTimeoutMs)
    const deadline = new Promise<never>((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new LlmTimeoutError()), { once: true })
    })

    try {
      const call = llm.draft({
        system: SYSTEM_PROMPT,
        user: buildUserMessage(checked.facts),
        model: config.anthropicModel,
        maxTokens: MAX_TOKENS,
        timeoutMs: config.llmTimeoutMs,
        signal,
      })
      // If the deadline wins the race, the call may still reject later. This
      // empty handler stops that from being an unhandled rejection.
      call.catch(() => {})

      const result = await Promise.race([call, deadline])
      if (result.text.trim() === '') {
        fail(res, 502, 'llm_failed')
        return
      }

      const state = states.get(res)
      if (state !== undefined) {
        state.inputTokens = result.inputTokens
        state.outputTokens = result.outputTokens
      }
      res.json({
        draft: result.text,
        model: result.model,
        ms: Math.round(performance.now() - (state?.startedAt ?? performance.now())),
        usage: { inputTokens: result.inputTokens, outputTokens: result.outputTokens },
      })
    } catch (error) {
      // The error is only classified. Its message never leaves this block.
      if (error instanceof LlmTimeoutError) {
        fail(res, 504, 'llm_timeout')
      } else {
        fail(res, 502, 'llm_failed')
      }
    }
  }

  // --- Routes, in the order SPEC §2 needs ---

  // 1. Public. Reports the commit that is running.
  // Source: https://expressjs.com/en/5x/api/application#appget
  app.get('/health', (_req, res) => {
    res.json({ ok: true, commit: config.commit })
  })

  // 2. /api/copy: Bearer key first, for every method, so this path never
  // falls through to Basic Auth. Then POST only.
  // Source: https://expressjs.com/en/5x/api/application#appall
  app.all('/api/copy', logHook('/api/copy'), requireBearer, (req, res, next) => {
    if (req.method !== 'POST') {
      fail(res, 404, 'not_found')
      return
    }
    next()
  }, jsonBody, draftCore)

  // 3. /draft gets its log hook before auth, so a 401 is logged too.
  app.all('/draft', logHook('/draft'))

  // 4. Basic Auth covers everything below: /draft, the page, unknown paths.
  // Source: https://expressjs.com/en/5x/api/application#appuse
  app.use(requireBasic)

  // 5. The page's own endpoint: the same core as /api/copy.
  // Source: https://expressjs.com/en/5x/api/application#apppostpath-callback--callback-
  app.post('/draft', jsonBody, draftCore)

  // 6. The built page. A file that isn't found falls through to the 404.
  // Source: https://expressjs.com/en/5x/api/express/#expressstatic
  app.use(express.static(config.staticDir))

  // 7. A JSON 404. Express's default 404 page repeats the request path.
  // Source: https://expressjs.com/en/starter/faq.html#how-do-i-handle-404-responses
  app.use((_req, res) => {
    fail(res, 404, 'not_found')
  })

  // 8. A JSON 500. Error handlers take four arguments and are defined last.
  // Express's default one sends a stack trace unless NODE_ENV is "production".
  // Once headers are sent, the docs say to hand the error to the default
  // handler, which closes the connection.
  // Source: https://expressjs.com/en/guide/error-handling.html
  const onError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) {
      next(error)
      return
    }
    fail(res, 500, 'internal')
  }
  app.use(onError)

  return app
}
