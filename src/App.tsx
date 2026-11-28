// The workbench page (SPEC.md §6): one form, one button, one result panel.
// Brand: bwai-brand kit 1.1.0, BWAI Labs, app surface, dark. The markup
// follows the kit's examples/app.html. Brand the frame, keep the data flat.
import { useState } from 'react'
import { BRAND } from './brand.ts'
// Importing an image gives its URL: /src/... in development and a hashed
// file name after the build.
// Source: https://vite.dev/guide/assets#importing-asset-as-url
import lockupUrl from './brand/bwai-labs-lockup.svg'
import markUrl from './brand/bwai-mark.svg'
import stageBandUrl from './brand/bwai-stage-band.png'
import {
  isTone,
  NOTE_MAX,
  OCCASION_MAX,
  requestDraft,
  TONES,
  type DraftResult,
  type Tone,
} from './draft.ts'

// What the page shows under the form: nothing yet, a draft, or one message.
type Outcome =
  | { kind: 'none' }
  | { kind: 'draft'; result: DraftResult }
  | { kind: 'error'; message: string }

const TONE_LABELS: Record<Tone, string> = {
  warm: 'Warm',
  formal: 'Formal',
  playful: 'Playful',
}

function App() {
  // useState returns the current value and a function that sets it for the
  // next render.
  // Source: https://react.dev/reference/react/useState
  const [occasion, setOccasion] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [tone, setTone] = useState<Tone>('warm')
  const [note, setNote] = useState('')
  const [inFlight, setInFlight] = useState(false)
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'none' })

  async function submit(): Promise<void> {
    // The button is disabled while a request runs; this covers a submit that
    // arrives another way (the Enter key) before React has re-rendered.
    if (inFlight) {
      return
    }
    setInFlight(true)
    try {
      const answer = await requestDraft({ occasion, eventDate, tone, note })
      setOutcome(
        answer.ok
          ? { kind: 'draft', result: answer.result }
          : { kind: 'error', message: answer.message },
      )
    } finally {
      setInFlight(false)
    }
  }

  return (
    <>
      <header className="bwai-topbar">
        <a className="bwai-topbar__brand" href="/">
          {/* The kit's CSS shows the lockup above 640px and the mark alone below. */}
          <img className="bwai-topbar__lockup" src={lockupUrl} alt={BRAND.labs} />
          <img className="bwai-topbar__mark" src={markUrl} alt={BRAND.labs} />
          <span className="bwai-topbar__app">{BRAND.app}</span>
        </a>
      </header>

      <main className="wb-main">
        <header className="bwai-header">
          <div className="bwai-starfield" aria-hidden="true"></div>
          <p className="bwai-eyebrow">{BRAND.app}</p>
          <h1 className="bwai-title">Draft a Message to the Band</h1>
          <p className="bwai-subtitle">
            Enter a few facts about the event and get a short message to send.
          </p>
        </header>

        <section className="bwai-card" aria-labelledby="wb-form-title">
          <p className="bwai-card__label">Event</p>
          <h2 className="bwai-card__title" id="wb-form-title">
            The facts
          </h2>
          {/* The browser would send the form and reload the page;
              preventDefault() stops that so the page can use fetch.
              Source: https://react.dev/reference/react-dom/components/input#reading-the-input-values-when-submitting-a-form */}
          <form
            className="wb-form"
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            {/* Each field is controlled: `value` comes from state and
                `onChange` updates that state on every keystroke.
                Source: https://react.dev/reference/react-dom/components/input#controlling-an-input-with-a-state-variable */}
            <div className="wb-field">
              <label className="wb-label" htmlFor="wb-occasion">
                Occasion
              </label>
              <input
                className="wb-input bwai-focusable"
                id="wb-occasion"
                type="text"
                value={occasion}
                onChange={(event) => setOccasion(event.target.value)}
                maxLength={OCCASION_MAX}
                required
                placeholder="50th birthday party"
                autoComplete="off"
              />
            </div>

            <div className="wb-row">
              <div className="wb-field">
                <label className="wb-label" htmlFor="wb-date">
                  Event date
                </label>
                {/* A date input's value is always YYYY-MM-DD, or empty.
                    Source: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/date#value */}
                <input
                  className="wb-input bwai-focusable"
                  id="wb-date"
                  type="date"
                  value={eventDate}
                  onChange={(event) => setEventDate(event.target.value)}
                  required
                />
              </div>

              <div className="wb-field">
                <label className="wb-label" htmlFor="wb-tone">
                  Tone
                </label>
                {/* A controlled select takes `value`; React does not support
                    `selected` on an option.
                    Source: https://react.dev/reference/react-dom/components/select#controlling-a-select-box-with-a-state-variable */}
                <select
                  className="wb-input bwai-focusable"
                  id="wb-tone"
                  value={tone}
                  onChange={(event) => {
                    if (isTone(event.target.value)) {
                      setTone(event.target.value)
                    }
                  }}
                >
                  {TONES.map((option) => (
                    <option key={option} value={option}>
                      {TONE_LABELS[option]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="wb-field">
              <label className="wb-label" htmlFor="wb-note">
                Note (optional, up to {NOTE_MAX} characters)
              </label>
              {/* A controlled textarea takes `value`, never children.
                  Source: https://react.dev/reference/react-dom/components/textarea#controlling-a-text-area-with-a-state-variable */}
              <textarea
                className="wb-input bwai-focusable"
                id="wb-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={NOTE_MAX}
                rows={4}
              />
            </div>

            <div className="wb-actions">
              {/* The kit has no disabled-button style, so a running request
                  shows as the kit's plain button with different words. */}
              <button
                className={inFlight ? 'bwai-btn wb-busy' : 'bwai-btn bwai-btn--primary'}
                type="submit"
                disabled={inFlight}
              >
                {inFlight ? 'Drafting…' : 'Draft it'}
              </button>
            </div>
          </form>

          {outcome.kind === 'error' && (
            <div className="bwai-inset wb-alert" role="alert">
              {/* The badge carries a glyph and words: never color alone. */}
              <span className="bwai-status bwai-status--danger">Not drafted</span>
              <p className="bwai-card__body">{outcome.message}</p>
            </div>
          )}
        </section>

        {outcome.kind === 'draft' && (
          <section className="bwai-card" aria-labelledby="wb-result-title" aria-live="polite">
            <p className="bwai-card__label">Result</p>
            <h2 className="bwai-card__title" id="wb-result-title">
              Your draft
            </h2>
            {/* React renders this as text, so nothing in a draft can run as markup. */}
            <p className="bwai-inset wb-draft">{outcome.result.draft}</p>
            <div className="bwai-table-scroll">
              <table className="bwai-table">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th className="num">Time taken</th>
                    <th className="num">Input tokens</th>
                    <th className="num">Output tokens</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{outcome.result.model}</td>
                    <td className="num">{outcome.result.ms.toLocaleString('en-US')} ms</td>
                    <td className="num">{outcome.result.usage.inputTokens.toLocaleString('en-US')}</td>
                    <td className="num">{outcome.result.usage.outputTokens.toLocaleString('en-US')}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}

        <footer className="bwai-footer">
          <img className="bwai-footer__band" src={stageBandUrl} alt="" aria-hidden="true" />
          <div className="bwai-footer__row">
            <p className="bwai-wordmark">{BRAND.labs}</p>
            <p className="bwai-tagline">{BRAND.tagline}</p>
          </div>
        </footer>
      </main>
    </>
  )
}

export default App
