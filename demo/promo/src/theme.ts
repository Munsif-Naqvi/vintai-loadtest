import { loadFont as loadHeading } from '@remotion/google-fonts/BricolageGrotesque'
import { loadFont as loadBody } from '@remotion/google-fonts/InstrumentSans'

// The app's own fonts and colours (src/app/layout.tsx, globals.css).
export const HEADING = loadHeading('normal', { weights: ['600', '700', '800'], subsets: ['latin'] }).fontFamily
export const BODY = loadBody('normal', { weights: ['400', '500', '600'], subsets: ['latin'] }).fontFamily

export const C = {
  green: '#1e4d36',
  greenDeep: '#123324',
  ink: '#13201a',
  cream: '#f6f3ec',
  creamDeep: '#ebe5d8',
  amber: '#d4a43a',
  live: '#d9412b',
  white: '#ffffff',
  muted: '#5d6b63',
}

export const FPS = 30
export const W = 1920
export const H = 1080
export const TRANSITION = 14

// End card call to action. Put a website or email in CONTACT to show it under
// the line (e.g. 'vintai.co.uk · hello@vintai.co.uk'); empty shows none.
export const CTA = { line: "Let's build it together.", contact: '' }
