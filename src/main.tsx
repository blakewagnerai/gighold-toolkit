import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The brand kit (bwai-brand 1.1.0), copied into src/brand/ by Blake. The kit
// files are generated: never edit them here. Vite bundles imported CSS and
// rewrites the url() paths inside it (the fonts) to the built file names.
// Source: https://vite.dev/guide/assets#importing-asset-as-url
import './brand/bwai-fonts.css'
import './brand/bwai.css'
// The page's own layout and form-field rules. Kit tokens only.
import './workbench.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
