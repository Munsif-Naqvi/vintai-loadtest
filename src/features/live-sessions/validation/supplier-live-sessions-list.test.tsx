import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { SupplierLiveSessionsList } from '../components/supplier-live-session-list'

const item = (id: string, status: 'Scheduled' | 'Live' | 'Ended' | 'Expired') => ({
  id,
  status,
  row: <div data-row={id}>{id}</div>,
})

describe('SupplierLiveSessionsList (initial render)', () => {
  it('1/2. selects Live and shows only Live rows', () => {
    const html = renderToStaticMarkup(
      <SupplierLiveSessionsList items={[item('sched', 'Scheduled'), item('live', 'Live'), item('ended', 'Ended')]} />
    )
    expect(html).toMatch(/aria-pressed="true"[^>]*>Live/)
    expect(html).toContain('data-row="live"')
    expect(html).not.toContain('data-row="sched"')
    expect(html).not.toContain('data-row="ended"')
  })

  it('5. Live empty state when other sessions exist, offering to view scheduled ones', () => {
    const html = renderToStaticMarkup(<SupplierLiveSessionsList items={[item('sched', 'Scheduled')]} />)
    expect(html).toContain('No live sessions right now')
    expect(html).toContain('View scheduled sessions')
    expect(html).not.toContain('No live sessions yet')
  })

  it('shows per-filter counts', () => {
    const html = renderToStaticMarkup(
      <SupplierLiveSessionsList items={[item('a', 'Live'), item('b', 'Scheduled'), item('c', 'Scheduled')]} />
    )
    expect(html).toMatch(/Scheduled<span[^>]*>2</)
    expect(html).toMatch(/All<span[^>]*>3</)
  })
})
