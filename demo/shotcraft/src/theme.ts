import { useEffect, useState } from 'react'
import { cancelRender, continueRender, delayRender } from 'remotion'
import { FONT_DATA } from './font-data'

// The app's own fonts (src/app/layout.tsx), self-hosted from public/fonts
// (variable Google Fonts files, latin subset), embedded as base64 (src/font-data.ts)
// so renders never fetch fonts.
const LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD'
const FONTS: [family: string, file: string, weight: string][] = [
  ['VintAI Heading', 'BricolageGrotesque.woff2', '600 800'],
  ['VintAI Body', 'InstrumentSans.woff2', '400 700'],
  ['VintAI Mono', 'GeistMono.woff2', '400 600'],
]

// Load starts at import; the render is held by useFontsReady() in Root, not by a
// module-level delayRender (that one's timeout can't be cleared and fired ~28 s
// into every full render).
export const fontsReady: Promise<unknown> =
  typeof document === 'undefined'
    ? Promise.resolve()
    : Promise.all(
        FONTS.map(([family, file, weight]) => {
          const bytes = Uint8Array.from(atob(FONT_DATA[file]), (c) => c.charCodeAt(0))
          const face = new FontFace(family, bytes.buffer, { weight, unicodeRange: LATIN, display: 'block' })
          document.fonts.add(face)
          return face.load()
        }),
      )

export const useFontsReady = () => {
  const [handle] = useState(() => delayRender('fonts'))
  useEffect(() => {
    fontsReady.then(
      () => continueRender(handle),
      (err) => cancelRender(err),
    )
  }, [handle])
}

export const HEADING = '"VintAI Heading", system-ui, sans-serif'
export const BODY = '"VintAI Body", system-ui, sans-serif'
export const MONO = '"VintAI Mono", ui-monospace, monospace'

// Palette (src/app/globals.css).
export const C = {
  ink: '#13201A',
  ink2: '#4A5650',
  forest: '#1E4D36',
  forestTint: '#EEF4EF',
  gold: '#D4A43A',
  goldInk: '#8A6414',
  goldTint: '#FBF4E2',
  live: '#D92D20',
  well: '#F3F3EF',
  linen: '#F6F6F2',
  border: '#E7E9E4',
  white: '#FFFFFF',
  // The app's "AI verification" green: only for the machine's eye.
  machine: '#22C55E',
  machineDeep: '#15803D',
}

// Motion personality (SPEC.md §1): professional-trust to friendly.
export const EASE_IN_OUT = [0.25, 0.46, 0.45, 0.94] as const

export const FPS = 30
export const W = 1920
export const H = 1080
