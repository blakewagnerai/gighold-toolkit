// The page's one network call (SPEC.md §3 and §6). No React in this file.
//
// Two rules shape it:
// 1. The page holds no key and no secret. The browser adds the Basic Auth
//    header itself, because /draft is on the page's own origin.
// 2. The page never shows anything a response says, except a draft. Every
//    failure maps to one of the fixed messages below.

// The same three tones server/validate.ts accepts. The page is compiled apart
// from the server (tsconfig.app.json covers src/ only), so the list is repeated.
export const TONES = ['warm', 'formal', 'playful'] as const
export type Tone = (typeof TONES)[number]

export const OCCASION_MAX = 80
export const NOTE_MAX = 300

/** Exactly the four fields SPEC §3 allows. The server rejects any other. */
export interface DraftFields {
  occasion: string
  eventDate: string
  tone: Tone
  note: string
}

/** The 200 body (SPEC §3). */
export interface DraftResult {
  draft: string
  model: string
  ms: number
  usage: { inputTokens: number; outputTokens: number }
}

export type DraftOutcome =
  | { ok: true; result: DraftResult }
  | { ok: false; message: string }

// Every message the page can show for a failure. Fixed text, written here.
const MESSAGES = {
  occasion: 'Check the Occasion field: enter 1 to 80 characters.',
  eventDate: 'Check the Event date field: pick a real date.',
  tone: 'Check the Tone field: choose warm, formal or playful.',
  note: 'Check the Note field: keep it to 300 characters or fewer.',
  body: 'The form could not be sent as entered. Reload the page and try again.',
  unauthorized: 'Your sign-in was not accepted. Reload the page and sign in again.',
  rateLimited: 'Too many drafts right now. Wait a minute and try again.',
  llmFailed: 'The drafting service could not write a draft. Try again.',
  notConfigured: 'Drafting is not set up on this server yet.',
  llmTimeout: 'The drafting service took too long. Try again.',
  other: 'Something went wrong. Try again.',
  network: 'Could not reach the server. Check your connection and try again.',
} as const

export function isTone(value: string): value is Tone {
  return (TONES as readonly string[]).includes(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isDraftResult(value: unknown): value is DraftResult {
  if (!isRecord(value) || !isRecord(value.usage)) {
    return false
  }
  return (
    typeof value.draft === 'string' &&
    typeof value.model === 'string' &&
    typeof value.ms === 'number' &&
    typeof value.usage.inputTokens === 'number' &&
    typeof value.usage.outputTokens === 'number'
  )
}

// Picks the message for a 400. The body's `field` is only compared against
// the four form fields; it is never shown.
function messageFor400(body: unknown): string {
  const field = isRecord(body) ? body.field : undefined
  switch (field) {
    case 'occasion':
      return MESSAGES.occasion
    case 'eventDate':
      return MESSAGES.eventDate
    case 'tone':
      return MESSAGES.tone
    case 'note':
      return MESSAGES.note
    default:
      return MESSAGES.body
  }
}

// Response.json() parses the body as JSON and throws if it is not JSON. A
// body that can't be parsed becomes null, which no check below accepts.
// Source: https://developer.mozilla.org/en-US/docs/Web/API/Response/json
async function readJson(response: Response): Promise<unknown> {
  try {
    const body: unknown = await response.json()
    return body
  } catch {
    return null
  }
}

function fail(message: string): DraftOutcome {
  return { ok: false, message }
}

/** Asks the server for one draft. Never throws: every outcome is a value. */
export async function requestDraft(fields: DraftFields): Promise<DraftOutcome> {
  let response: Response
  try {
    // A relative URL, so the request always goes to the page's own origin.
    // `credentials` is left at its default, "same-origin": the browser sends
    // credentials (which include the Authorization header) on same-origin
    // requests only. No key or secret is set here.
    // Source: https://developer.mozilla.org/en-US/docs/Web/API/RequestInit#credentials
    // Source: https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch#including_credentials
    // The body is a JSON string and the Content-Type header says so, which
    // the server's JSON parser requires.
    // Source: https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch#setting_a_body
    response = await fetch('/draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        occasion: fields.occasion,
        eventDate: fields.eventDate,
        tone: fields.tone,
        note: fields.note,
      }),
    })
  } catch {
    // fetch() rejects on a network failure, not on an error status. The
    // error itself is never read.
    // Source: https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch#checking_response_status
    return fail(MESSAGES.network)
  }

  // An error status still resolves, so the status decides what happened.
  // Source: https://developer.mozilla.org/en-US/docs/Web/API/Response/status
  switch (response.status) {
    case 200: {
      const body = await readJson(response)
      return isDraftResult(body) ? { ok: true, result: body } : fail(MESSAGES.other)
    }
    case 400:
      return fail(messageFor400(await readJson(response)))
    case 401:
      return fail(MESSAGES.unauthorized)
    case 429:
      return fail(MESSAGES.rateLimited)
    case 502:
      return fail(MESSAGES.llmFailed)
    case 503:
      return fail(MESSAGES.notConfigured)
    case 504:
      return fail(MESSAGES.llmTimeout)
    default:
      return fail(MESSAGES.other)
  }
}
