// Request validation (SPEC.md §3). Pure functions: no Express types, no I/O.

export const TONES = ['warm', 'formal', 'playful'] as const
export type Tone = (typeof TONES)[number]

/** The validated facts. This is the only caller data the prompt builder sees. */
export interface EventFacts {
  occasion: string
  eventDate: string
  tone: Tone
  note?: string
}

export type ValidationResult =
  | { ok: true; facts: EventFacts }
  | { ok: false; field: 'body' | 'occasion' | 'eventDate' | 'tone' | 'note' }

const ALLOWED_FIELDS: readonly string[] = ['occasion', 'eventDate', 'tone', 'note']

const OCCASION_MAX = 80
const NOTE_MAX = 300
const DATE_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/

// True for YYYY-MM-DD that names a real calendar day. Date.UTC rolls an
// impossible day forward (2026-02-30 becomes March 2), so a date is real only
// if it comes back unchanged.
function isRealDate(value: string): boolean {
  const match = DATE_SHAPE.exec(value)
  if (match === null) {
    return false
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

function isTone(value: unknown): value is Tone {
  return typeof value === 'string' && (TONES as readonly string[]).includes(value)
}

/**
 * Checks a parsed request body. `field` names what failed, always from a fixed
 * list: an unknown field reports "body", so the response never repeats a name
 * the caller chose (CLAUDE.md hard rule 7).
 */
export function validateBody(body: unknown): ValidationResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, field: 'body' }
  }
  // After the checks above, the body is a plain JSON object.
  const record = body as Record<string, unknown>

  for (const key of Object.keys(record)) {
    if (!ALLOWED_FIELDS.includes(key)) {
      return { ok: false, field: 'body' }
    }
  }

  const { occasion, eventDate, tone, note } = record

  if (typeof occasion !== 'string') {
    return { ok: false, field: 'occasion' }
  }
  const trimmedOccasion = occasion.trim()
  if (trimmedOccasion.length < 1 || trimmedOccasion.length > OCCASION_MAX) {
    return { ok: false, field: 'occasion' }
  }

  if (typeof eventDate !== 'string' || !isRealDate(eventDate)) {
    return { ok: false, field: 'eventDate' }
  }

  if (!isTone(tone)) {
    return { ok: false, field: 'tone' }
  }

  if (note !== undefined && (typeof note !== 'string' || note.length > NOTE_MAX)) {
    return { ok: false, field: 'note' }
  }

  const facts: EventFacts = { occasion: trimmedOccasion, eventDate, tone }
  if (note !== undefined) {
    facts.note = note
  }
  return { ok: true, facts }
}
