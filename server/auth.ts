// Access checks (SPEC.md §5, CLAUDE.md hard rule 4). The pattern is GigHold
// v1.0's lib/adminAuth.ts: fail closed first, then compare in constant time on
// SHA-256 digests. Nothing here logs, throws or returns a credential.
import { createHash, timingSafeEqual } from 'node:crypto'

// Standard base64 only: A-Z a-z 0-9 + /, with at most two "=" at the end.
// Buffer.from(text, 'base64') never throws; it silently skips characters that
// are not base64, so bad input has to be rejected up front.
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

const BEARER = 'Bearer '
const BASIC = 'Basic '

// SHA-256 of a string, as a 32-byte Buffer.
function sha256(text: string): Buffer {
  // createHash(algorithm) returns a Hash; update(string) reads the string as
  // UTF-8; digest() with no encoding returns a Buffer.
  // Source: https://nodejs.org/api/crypto.html#cryptocreatehashalgorithm-options
  // Source: https://nodejs.org/api/crypto.html#hashupdatedata-inputencoding
  // Source: https://nodejs.org/api/crypto.html#hashdigestencoding
  return createHash('sha256').update(text).digest()
}

// Constant-time compare. Hashing first makes both sides exactly 32 bytes
// whatever was sent, which matters twice: timingSafeEqual throws when the byte
// lengths differ, and a length difference would itself leak information.
function sameSecret(given: string, expected: string): boolean {
  // Source: https://nodejs.org/api/crypto.html#cryptotimingsafeequala-b
  return timingSafeEqual(sha256(given), sha256(expected))
}

/**
 * True only when `header` is "Bearer <expectedKey>". A missing or empty
 * `expectedKey` (TOOLKIT_API_KEY unset) always returns false.
 */
export function bearerMatches(
  header: string | undefined,
  expectedKey: string | undefined,
): boolean {
  // FAIL CLOSED. `!value` is true for both undefined and "". This runs before
  // the header is looked at, so with no key configured nothing can match.
  if (!expectedKey) {
    return false
  }
  if (header === undefined || !header.startsWith(BEARER)) {
    return false
  }
  return sameSecret(header.slice(BEARER.length), expectedKey)
}

/**
 * True only when `header` is a valid HTTP Basic header carrying the configured
 * user and password. A missing or empty user or password always returns false.
 */
export function basicMatches(
  header: string | undefined,
  user: string | undefined,
  password: string | undefined,
): boolean {
  // FAIL CLOSED, before the header is looked at.
  if (!user || !password) {
    return false
  }
  if (header === undefined || !header.startsWith(BASIC)) {
    return false
  }

  // Real base64 is always a multiple of 4 characters long.
  const encoded = header.slice(BASIC.length)
  if (encoded.length % 4 !== 0 || !BASE64.test(encoded)) {
    return false
  }

  // The decoded value must be "user:password", so it must contain a colon.
  const decoded = Buffer.from(encoded, 'base64').toString('utf8')
  if (!decoded.includes(':')) {
    return false
  }

  // The user ends at the FIRST colon; everything after it is the password.
  // Comparing the whole "user:password" string gives exactly that rule without
  // ever holding the two parts as separate strings.
  return sameSecret(decoded, `${user}:${password}`)
}
