// In-memory rate limit (SPEC.md §5): at most 10 LLM calls per minute per
// client IP and 100 per hour in total. It resets when the process restarts.

const PER_IP_LIMIT = 10
const PER_IP_WINDOW_MS = 60_000
const TOTAL_LIMIT = 100
const TOTAL_WINDOW_MS = 3_600_000

export interface RateLimiter {
  /** Records one call and returns true, or returns false and records nothing. */
  tryTake(ip: string): boolean
}

export function createRateLimiter(now: () => number): RateLimiter {
  // Times of accepted calls, oldest first.
  let total: number[] = []
  const perIp = new Map<string, number[]>()

  return {
    tryTake(ip) {
      const time = now()

      // Prune first, so memory cannot grow without limit. Only accepted calls
      // are stored and at most 100 are accepted per hour, so `total` holds at
      // most 100 times and `perIp` at most 100 keys.
      total = total.filter((t) => time - t < TOTAL_WINDOW_MS)
      for (const [key, times] of perIp) {
        const recent = times.filter((t) => time - t < PER_IP_WINDOW_MS)
        if (recent.length === 0) {
          perIp.delete(key)
        } else {
          perIp.set(key, recent)
        }
      }

      const mine = perIp.get(ip) ?? []
      if (total.length >= TOTAL_LIMIT || mine.length >= PER_IP_LIMIT) {
        // A refused call doesn't count.
        return false
      }

      // The check and the record happen in one synchronous step, so two
      // requests can't both take the last slot.
      total.push(time)
      mine.push(time)
      perIp.set(ip, mine)
      return true
    },
  }
}
