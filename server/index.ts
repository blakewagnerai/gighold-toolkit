// The entry point: builds the real dependencies from process.env and listens.
// Everything else lives in the factory (app.ts), which tests build directly.
import path from 'node:path'
import { createApp } from './app.js'
import { createAnthropicLlm } from './llm.js'

// The port Render assigns, or a local default. 3001 keeps clear of GigHold's
// dev server on 3000. Source: https://render.com/docs/web-services#port-binding
const port = Number(process.env.PORT) || 3001

// The built page is ../dist as seen from this compiled file
// (dist-server/index.js), wherever the process was started from.
// import.meta.dirname is the folder of the current module.
// Source: https://nodejs.org/api/esm.html#importmetadirname
const staticDir = path.join(import.meta.dirname, '..', 'dist')

// With no key there is no client, and the app answers 503 not_configured.
const apiKey = process.env.ANTHROPIC_API_KEY
const llm = apiKey ? createAnthropicLlm(apiKey) : null

const app = createApp({
  llm,
  config: {
    toolkitApiKey: process.env.TOOLKIT_API_KEY,
    workbenchUser: process.env.WORKBENCH_USER,
    workbenchPassword: process.env.WORKBENCH_PASSWORD,
    anthropicModel: process.env.ANTHROPIC_MODEL,
    llmTimeoutMs: 15_000,
    // Render sets RENDER_GIT_COMMIT; anywhere else the value is "local".
    // Source: https://render.com/docs/environment-variables
    commit: process.env.RENDER_GIT_COMMIT || 'local',
    staticDir,
    // 1 = trust one proxy hop. Render's docs don't state the hop count; 1 is
    // the value that can't be forged if the true count is higher (see
    // PARKING_LOT.md). Source: https://expressjs.com/en/guide/behind-proxies.html
    trustProxy: 1,
  },
  now: Date.now,
  log: (line) => console.log(line),
})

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
