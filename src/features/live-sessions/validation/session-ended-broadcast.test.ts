import { describe, it, expect } from 'vitest'
import { sessionEndedBroadcastPayloadSchema } from './session-ended-broadcast'

describe('sessionEndedBroadcastPayloadSchema', () => {
  it('accepts a genuine payload', () => {
    const result = sessionEndedBroadcastPayloadSchema.safeParse({ liveSessionId: 'session-1' })
    expect(result.success).toBe(true)
  })

  it('rejects a payload missing liveSessionId', () => {
    const result = sessionEndedBroadcastPayloadSchema.safeParse({})
    expect(result.success).toBe(false)
  })

  it('rejects a garbage/unrelated payload shape', () => {
    const result = sessionEndedBroadcastPayloadSchema.safeParse({
      script: '<img src=x onerror=alert(1)>',
    })
    expect(result.success).toBe(false)
  })

  it('rejects an empty-string liveSessionId', () => {
    const result = sessionEndedBroadcastPayloadSchema.safeParse({ liveSessionId: '' })
    expect(result.success).toBe(false)
  })
})