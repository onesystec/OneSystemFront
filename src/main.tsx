import { Capacitor } from '@capacitor/core'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { arrancarGmnl, EN_GMNL } from './lib/gmnl.ts'
import { startMetalLight } from './lib/metalLight.ts'
import { reloadWhenANewVersionIsOut } from './lib/newVersion.ts'

// On an iPhone or iPad the website is drawn under the status bar and the Dynamic Island: tell the page to use the whole screen (so the phone
// reports its safe areas) and leave that space free (see ".ios-app" in index.css). Only there: Android and the browser lay out as before.
if (Capacitor.getPlatform() === 'ios') {
  document.documentElement.classList.add('ios-app')
  // No pinch or automatic zoom: a screen that zooms (iOS does it by itself when a text box is tapped) leaves the app bigger than the phone.
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover')
}

// On Android the app is drawn under the status bar too (the viewport says viewport-fit=cover in index.html, and Capacitor then hands the phone's
// safe areas to the page): the page paints that strip itself, so the bar takes the colour of the theme (see ".android-app" in index.css and
// ThemeContext, which sets the colour of its icons). Phones whose WebView is older than 140 keep the old layout: the system pads the page.
if (Capacitor.getPlatform() === 'android') {
  document.documentElement.classList.add('android-app')
}

// Dentro de GMNL: primero se abre la sesión de solo lectura con el pase de GMNL, luego se pinta.
void (EN_GMNL ? arrancarGmnl() : Promise.resolve()).then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
)

reloadWhenANewVersionIsOut()
// The cursor lights the metallic rim of the components (see lib/metalLight.ts).
startMetalLight()
