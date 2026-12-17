// A generic phone running a generic mobile browser: status bar, an address
// bar with a neutral "VintAI" placeholder (no real domain), the page, and a
// browser toolbar. Nothing here looks like an installed app.
import React from 'react'
import { Img, staticFile } from 'remotion'
import { ADDR, BEZEL, PHONE_TOP, S, SCREEN_H, SCREEN_LEFT, STATUS, TOOL, VH, VW, state } from './engine'
import type { Guide } from './guides'
import { BODY, C } from '../theme'

const ICON = '#3C4540'

const StatusBar: React.FC = () => (
  <div style={{ height: STATUS, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 26px 0 30px', fontFamily: BODY, fontWeight: 600, fontSize: 15, color: C.ink }}>
    <span>9:41</span>
    <div style={{ width: 86, height: 24, borderRadius: 14, background: '#0B0F0D' }} />
    <svg width="66" height="14" viewBox="0 0 66 14">
      {[0, 1, 2, 3].map((i) => <rect key={i} x={i * 5} y={10 - i * 3} width="3.4" height={4 + i * 3} rx="1" fill={C.ink} />)}
      <path d="M31 5.2a9 9 0 0 1 12 0l-1.5 1.6a6.8 6.8 0 0 0-9 0zM34 8.4a4.6 4.6 0 0 1 6 0L37 11.6z" fill={C.ink} />
      <rect x="47.5" y="2.5" width="15" height="9" rx="2.4" fill="none" stroke={C.ink} strokeOpacity="0.45" />
      <rect x="49" y="4" width="10.5" height="6" rx="1.3" fill={C.ink} />
      <rect x="63.4" y="5.5" width="1.6" height="3" rx="0.8" fill={C.ink} fillOpacity="0.45" />
    </svg>
  </div>
)

export const AddressBar: React.FC<{ text: string; typing?: boolean; caret?: boolean; load?: number }> = ({ text, caret, load = 0 }) => (
  <div style={{ height: ADDR, position: 'relative', padding: '6px 12px 8px', borderBottom: `1px solid ${C.border}`, background: '#FBFBF9' }}>
    <div style={{ height: '100%', borderRadius: 12, background: '#EDEEEA', display: 'flex', alignItems: 'center', padding: '0 12px', gap: 8, fontFamily: BODY, fontSize: 16, color: C.ink }}>
      <svg width="12" height="14" viewBox="0 0 12 14"><rect x="1" y="6" width="10" height="7.5" rx="1.8" fill={ICON} /><path d="M3.3 6V4.3a2.7 2.7 0 0 1 5.4 0V6" fill="none" stroke={ICON} strokeWidth="1.6" /></svg>
      <span style={{ flex: 1, textAlign: text ? 'left' : 'left', color: text ? C.ink : '#8A918D', fontWeight: 500 }}>
        {text || 'Search or type a web address'}
        {caret && <span style={{ display: 'inline-block', width: 2, height: 18, marginLeft: 1, background: C.forest, verticalAlign: -3 }} />}
      </span>
      <svg width="16" height="16" viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3" fill="none" stroke={ICON} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </div>
    {load > 0 && load < 1 && (
      <div style={{ position: 'absolute', left: 0, bottom: -1, height: 3, width: `${load * 100}%`, background: C.forest, opacity: 1 - Math.max(0, (load - 0.85) / 0.15) }} />
    )}
  </div>
)

const Toolbar: React.FC = () => {
  const s = { fill: 'none', stroke: ICON, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return (
    <div style={{ height: TOOL, borderTop: `1px solid ${C.border}`, background: '#FBFBF9', display: 'flex', alignItems: 'center', justifyContent: 'space-around', paddingBottom: 4 }}>
      <svg width="22" height="22" viewBox="0 0 22 22"><path d="M13.5 5 7.5 11l6 6" {...s} /></svg>
      <svg width="22" height="22" viewBox="0 0 22 22" opacity="0.4"><path d="M8.5 5l6 6-6 6" {...s} /></svg>
      <svg width="22" height="22" viewBox="0 0 22 22"><path d="M11 3v11M7 7l4-4 4 4M5 11v7h12v-7" {...s} /></svg>
      <svg width="22" height="22" viewBox="0 0 22 22"><rect x="4" y="4" width="14" height="14" rx="3" {...s} /><text x="11" y="14.6" textAnchor="middle" fontSize="8.5" fontFamily="sans-serif" fontWeight="700" fill={ICON}>2</text></svg>
      <svg width="22" height="22" viewBox="0 0 22 22"><circle cx="5" cy="11" r="1.6" fill={ICON} /><circle cx="11" cy="11" r="1.6" fill={ICON} /><circle cx="17" cy="11" r="1.6" fill={ICON} /></svg>
    </div>
  )
}

// One captured page state at a scroll position (css px), with the sticky
// header kept on top and any bar pinned to the bottom of the screen.
export const Page: React.FC<{ g: Guide; name: string; scroll: number; opacity?: number }> = ({ g, name, scroll, opacity = 1 }) => {
  const s = state(g, name)
  const y0 = s.view ? 0 : scroll
  const first = s.tiles[0]
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', opacity, background: '#FFFFFF' }}>
      {s.tiles.filter((t) => t.y + t.h > y0 - 4 && t.y < y0 + VH + 4).map((t) => (
        <Img key={t.file} src={staticFile(`${g.dir}/${t.file}`)} style={{ position: 'absolute', left: 0, top: t.y - y0, width: VW, height: t.h }} />
      ))}
      {!s.view && y0 > 0 && (
        <div style={{ position: 'absolute', left: 0, top: 0, width: VW, height: s.header, overflow: 'hidden' }}>
          <Img src={staticFile(`${g.dir}/${first.file}`)} style={{ position: 'absolute', left: 0, top: 0, width: VW, height: first.h }} />
        </div>
      )}
      {s.foot && <Img src={staticFile(`${g.dir}/${s.foot.file}`)} style={{ position: 'absolute', left: 0, top: VH - s.foot.h, width: VW, height: s.foot.h }} />}
    </div>
  )
}

// The phone, drawn in css px and scaled by S. `screen` is the page area
// (VW×VH); `over` covers the whole screen (notifications).
export const Phone: React.FC<{ address: React.ReactNode; screen: React.ReactNode; over?: React.ReactNode }> = ({ address, screen, over }) => {
  const radius = 54
  return (
    <div style={{ position: 'absolute', left: SCREEN_LEFT - BEZEL, top: PHONE_TOP, width: VW * S + BEZEL * 2, height: SCREEN_H * S + BEZEL * 2, borderRadius: radius * S * 0.62 + BEZEL, background: 'linear-gradient(145deg, #2A2F2C, #121513)', boxShadow: '0 40px 80px rgba(19,32,26,0.22), 0 12px 24px rgba(19,32,26,0.16), inset 0 0 0 2px #3A403C' }}>
      <div style={{ position: 'absolute', left: BEZEL, top: BEZEL, width: VW, height: SCREEN_H, transform: `scale(${S})`, transformOrigin: '0 0', borderRadius: radius * 0.62, overflow: 'hidden', background: '#FBFBF9' }}>
        <StatusBar />
        {address}
        <div style={{ position: 'relative', width: VW, height: VH, overflow: 'hidden', background: '#FFFFFF' }}>{screen}</div>
        <Toolbar />
        {over && <div style={{ position: 'absolute', inset: 0 }}>{over}</div>}
      </div>
    </div>
  )
}
