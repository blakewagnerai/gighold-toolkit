// The LLM client (SPEC.md §4). This is the only file that imports the SDK.
// The app depends on the small LlmClient interface, so tests can pass a
// stand-in and never touch the network (CLAUDE.md hard rule 12).
import Anthropic from '@anthropic-ai/sdk'

export interface LlmRequest {
  system: string
  user: string
  model: string
  maxTokens: number
  timeoutMs: number
  /** Aborts when the app's own deadline passes. */
  signal: AbortSignal
}

export interface LlmResult {
  text: string
  model: string
  inputTokens: number
  outputTokens: number
}

export interface LlmClient {
  draft(request: LlmRequest): Promise<LlmResult>
}

/** The LLM call ran out of time. The app maps it to 504 llm_timeout. */
export class LlmTimeoutError extends Error {
  override name = 'LlmTimeoutError'
}

export function createAnthropicLlm(apiKey: string): LlmClient {
  // maxRetries 0: a failure returns at once and the caller decides (SPEC §4).
  // The SDK's default is 2, and it also retries timeouts.
  // Source: https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/typescript#retries
  const client = new Anthropic({ apiKey, maxRetries: 0 })

  return {
    async draft(request) {
      try {
        // The second argument holds per-request options: `timeout` in
        // milliseconds, `maxRetries`, and `signal` (an AbortSignal).
        // Source: https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/typescript#timeouts
        // Source: https://platform.claude.com/docs/en/api/messages
        // Types: node_modules/@anthropic-ai/sdk/internal/request-options.d.ts
        const message = await client.messages.create(
          {
            model: request.model,
            max_tokens: request.maxTokens,
            system: request.system,
            messages: [{ role: 'user', content: request.user }],
          },
          { timeout: request.timeoutMs, maxRetries: 0, signal: request.signal },
        )

        // The reply is a list of content blocks; the draft is the text ones.
        const text = message.content
          .flatMap((block) => (block.type === 'text' ? [block.text] : []))
          .join('')

        // Token counts are on `usage`.
        // Source: https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/typescript#counting-tokens
        return {
          text,
          model: message.model,
          inputTokens: message.usage.input_tokens,
          outputTokens: message.usage.output_tokens,
        }
      } catch (error) {
        // "On timeout, an APIConnectionTimeoutError is thrown."
        // Source: https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/typescript#timeouts
        if (error instanceof Anthropic.APIConnectionTimeoutError) {
          throw new LlmTimeoutError()
        }
        throw error
      }
    },
  }
}
