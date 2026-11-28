import express from 'express'

// The port Render assigns, or a local default. 3001 keeps clear of GigHold's
// dev server on 3000. Source: https://render.com/docs/web-services#port-binding
const port = Number(process.env.PORT) || 3001

// express() creates the application.
// Source: https://expressjs.com/en/5x/api/express/#overview
const app = express()

// Turns off the "X-Powered-By: Express" response header (SPEC.md §5).
// Source: https://expressjs.com/en/5x/api/application#appdisable
// Source: https://expressjs.com/en/advanced/best-practice-security.html#reduce-fingerprinting
app.disable('x-powered-by')

// GET /health reports the commit that is running (SPEC.md §2). Render sets
// RENDER_GIT_COMMIT; anywhere else the value is "local".
// Source: https://expressjs.com/en/5x/api/application#appget
// Source: https://render.com/docs/environment-variables
app.get('/health', (_req, res) => {
  // Source: https://expressjs.com/en/5x/api/response#resjson
  res.json({ ok: true, commit: process.env.RENDER_GIT_COMMIT || 'local' })
})

// No other routes. A request that matches nothing gets Express's default 404.
// Source: https://expressjs.com/en/starter/faq.html#how-do-i-handle-404-responses

// Render requires a web service to bind host 0.0.0.0. In Express 5 a startup
// error (such as the port being in use) is passed to this callback.
// Source: https://expressjs.com/en/5x/api/application#applisten
// Source: https://render.com/docs/web-services#port-binding
app.listen(port, '0.0.0.0', (error) => {
  if (error) {
    throw error
  }
  console.log(`gighold-toolkit listening on port ${port}`)
})
