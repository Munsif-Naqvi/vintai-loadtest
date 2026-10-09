import { describe, it, expect, vi, beforeEach } from 'vitest'

process.env.OPENAI_API_KEY = 'test-key'

const mockCreate = vi.fn()

vi.mock('openai', () => {
  return {
    default: class MockOpenAI {
      chat = { completions: { create: mockCreate } }
    },
  }
})

interface TableScript {
  select?: Array<{ data: unknown; error: unknown }>
  update?: Array<{ data: unknown; error: unknown }>
}

function buildMockSupabase(
  script: Record<string, TableScript>,
  storage?: { createSignedUrl?: Array<{ data: unknown; error: unknown }> }
) {
  const callIndex: Record<string, number> = {}

  function nextResponse(table: string, op: 'select' | 'update') {
    const key = `${table}:${op}`
    const i = callIndex[key] ?? 0
    callIndex[key] = i + 1
    const responses = script[table]?.[op] ?? []
    return responses[i] ?? { data: null, error: { message: 'no mock response configured' } }
  }

  function chain(table: string, op: 'select' | 'update') {
    const result = nextResponse(table, op)
    const builder: any = {
      eq: () => builder,
      order: () => builder,
      select: () => Promise.resolve(result),
      single: () => Promise.resolve(result),
      then: (resolve: (v: unknown) => void) => resolve(result),
    }
    return builder
  }

  let signedUrlCallIndex = 0
  const updates: Array<{ table: string; payload: Record<string, unknown> }> = []

  return {
    updates,
    from(table: string) {
      return {
        select: () => chain(table, 'select'),
        update: (payload: Record<string, unknown>) => {
          updates.push({ table, payload })
          return chain(table, 'update')
        },
      }
    },
    storage: {
      from: () => ({
        createSignedUrl: () => {
          const responses = storage?.createSignedUrl ?? []
          const result = responses[signedUrlCallIndex] ?? {
            data: { signedUrl: `https://example.com/signed/${signedUrlCallIndex}` },
            error: null,
          }
          signedUrlCallIndex += 1
          return Promise.resolve(result)
        },
      }),
    },
  }
}

vi.mock('@/lib/supabase/service-role', () => ({
  createServiceRoleClient: vi.fn(),
}))

import { createServiceRoleClient } from '../../../lib/supabase/service-role'
import { processGradingJob } from '../ai/process-grading-job'

const PENDING_JOB = { id: 'job-1', status: 'Pending', presentation_id: 'pres-1' }
const PRESENTATION = { id: 'pres-1', listing_id: 'listing-1' }
const THREE_IMAGES = [
  { image_number: 1, storage_path: 'job-1/1.jpg' },
  { image_number: 2, storage_path: 'job-1/2.jpg' },
  { image_number: 3, storage_path: 'job-1/3.jpg' },
]

function baseScript(overrides: Partial<Record<string, TableScript>> = {}, declaredGrade = 'A') {
  return {
    grading_jobs: {
      select: [{ data: PENDING_JOB, error: null }],
      update: [
        { data: [{ id: 'job-1' }], error: null },
        { data: [{ id: 'job-1' }], error: null },
      ],
    },
    presentations: {
      select: [{ data: PRESENTATION, error: null }],
    },
    listings: {
      select: [{ data: { id: 'listing-1', declared_grade: declaredGrade }, error: null }],
    },
    grading_job_media: {
      select: [{ data: THREE_IMAGES, error: null }],
    },
    ...overrides,
  }
}

function mockCompletion(json: unknown) {
  mockCreate.mockResolvedValueOnce({
    choices: [{ message: { content: JSON.stringify(json) } }],
  })
}

beforeEach(() => {
  mockCreate.mockReset()
  vi.mocked(createServiceRoleClient).mockReset()
})

describe('processGradingJob — core paths', () => {
  it('Case A: Match — declared A, observed A (assessable)', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'A')) as any)
    mockCompletion({
      observed_grade: 'A',
      assessment_status: 'assessable',
      confidence: 0.95,
      assessment: 'Clean, no visible defects.',
      defects_found: [],
      uncertainty_reason: null,
    })

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.verificationResult).toBe('Match')
    }
  })

  it('Case B: Mismatch — declared A, observed B (assessable)', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'A')) as any)
    mockCompletion({
      observed_grade: 'B',
      assessment_status: 'assessable',
      confidence: 0.9,
      assessment: 'Visible stain near hem.',
      defects_found: [{ type: 'stain', location: 'lower front', description: 'Small stain.', severity: 'minor' }],
      uncertainty_reason: null,
    })

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.verificationResult).toBe('Mismatch')
    }
  })

  it('Case B (inverse): Mismatch — declared B, observed A (assessable)', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'B')) as any)
    mockCompletion({
      observed_grade: 'A',
      assessment_status: 'assessable',
      confidence: 0.9,
      assessment: 'No visible defects.',
      defects_found: [],
      uncertainty_reason: null,
    })

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.verificationResult).toBe('Mismatch')
    }
  })

  it('Case C: Uncertain — declared grade has no influence', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'A')) as any)
    mockCompletion({
      observed_grade: null,
      assessment_status: 'uncertain',
      confidence: 0.4,
      assessment: null,
      defects_found: [],
      uncertainty_reason: 'The back of the garment is out of frame.',
    })

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.verificationResult).toBe('Uncertain')
    }
  })
})

describe('processGradingJob — AI boundary', () => {
  it('never includes declared_grade, listing id, or presentation id in the model request', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'A')) as any)
    mockCompletion({
      observed_grade: 'A',
      assessment_status: 'assessable',
      confidence: 0.9,
      assessment: 'Fine.',
      defects_found: [],
      uncertainty_reason: null,
    })

    await processGradingJob('job-1')

    expect(mockCreate).toHaveBeenCalledTimes(1)
    const requestBody = mockCreate.mock.calls[0][0]
    const serialized = JSON.stringify(requestBody)

    expect(serialized).not.toContain('declared_grade')
    expect(serialized).not.toContain('listing-1')
    expect(serialized).not.toContain('pres-1')

    const userMessage = requestBody.messages.find((m: any) => m.role === 'user')
    const imageParts = userMessage.content.filter((c: any) => c.type === 'image_url')
    expect(imageParts).toHaveLength(3)
  })
})

describe('processGradingJob — contract validation', () => {
  it('fails the job on an invalid response (assessable with null observed_grade)', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'A')) as any)
    mockCompletion({
      observed_grade: null,
      assessment_status: 'assessable',
      confidence: 0.9,
      assessment: 'Fine.',
      defects_found: [],
      uncertainty_reason: null,
    })

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.reason).toMatch(/contract validation/i)
    }
  })

  it('fails the job on an invalid defect type', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'A')) as any)
    mockCompletion({
      observed_grade: 'B',
      assessment_status: 'assessable',
      confidence: 0.9,
      assessment: 'Rip visible.',
      defects_found: [{ type: 'rip', location: 'sleeve', description: 'A rip.', severity: 'minor' }],
      uncertainty_reason: null,
    })

    const result = await processGradingJob('job-1')
    expect(result.success).toBe(false)
  })

  it('fails the job when confidence is outside 0..1', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'A')) as any)
    mockCompletion({
      observed_grade: 'A',
      assessment_status: 'assessable',
      confidence: 1.5,
      assessment: 'Fine.',
      defects_found: [],
      uncertainty_reason: null,
    })

    const result = await processGradingJob('job-1')
    expect(result.success).toBe(false)
  })

  it('fails the job when the model response is not valid JSON', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'A')) as any)
    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: 'not json at all' } }],
    })

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.reason).toMatch(/not valid JSON/i)
    }
  })
})

describe('processGradingJob — image requirements', () => {
  it('fails when fewer than 3 images exist', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(
      buildMockSupabase(
        baseScript({
          grading_job_media: { select: [{ data: THREE_IMAGES.slice(0, 2), error: null }] },
        })
      ) as any
    )

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.reason).toMatch(/Expected 3 inspection images, found 2/)
    }
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('fails when more than 3 images exist', async () => {
    const fourImages = [...THREE_IMAGES, { image_number: 4, storage_path: 'job-1/4.jpg' }]
    vi.mocked(createServiceRoleClient).mockReturnValue(
      buildMockSupabase(
        baseScript({
          grading_job_media: { select: [{ data: fourImages, error: null }] },
        })
      ) as any
    )

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.reason).toMatch(/Expected 3 inspection images, found 4/)
    }
  })

  it('fails when signed URL generation fails', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(
      buildMockSupabase(baseScript({}, 'A'), {
        createSignedUrl: [{ data: null, error: { message: 'boom' } }],
      }) as any
    )

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.reason).toMatch(/could not be accessed/i)
    }
    expect(mockCreate).not.toHaveBeenCalled()
  })
})

describe('processGradingJob — invalid job state', () => {
  it('does not reprocess a job already Processing', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(
      buildMockSupabase(
        baseScript({
          grading_jobs: {
            select: [{ data: { ...PENDING_JOB, status: 'Processing' }, error: null }],
            update: [],
          },
        })
      ) as any
    )

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.reason).toMatch(/not Pending/i)
    }
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('does not reprocess a job already Completed', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(
      buildMockSupabase(
        baseScript({
          grading_jobs: {
            select: [{ data: { ...PENDING_JOB, status: 'Completed' }, error: null }],
            update: [],
          },
        })
      ) as any
    )

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(false)
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('returns failure without writing when the job does not exist', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(
      buildMockSupabase(
        baseScript({
          grading_jobs: { select: [{ data: null, error: { message: 'not found' } }], update: [] },
        })
      ) as any
    )

    const result = await processGradingJob('missing-job')

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.reason).toBe('Grading job not found.')
    }
  })
})

describe('processGradingJob — AI request failure', () => {
  it('fails the job when the OpenAI request rejects', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'A')) as any)
    mockCreate.mockRejectedValueOnce(new Error('network error'))

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.reason).toMatch(/vision model request failed/i)
    }
  })

  it('fails fast when OPENAI_API_KEY is not configured, without any DB call', async () => {
    const original = process.env.OPENAI_API_KEY
    delete process.env.OPENAI_API_KEY

    const supabase = buildMockSupabase(baseScript({}, 'A'))
    const fromSpy = vi.spyOn(supabase, 'from')
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.reason).toMatch(/OPENAI_API_KEY is not configured/)
    }
    expect(fromSpy).not.toHaveBeenCalled()

    process.env.OPENAI_API_KEY = original
  })
})

describe('processGradingJob — successful persistence', () => {
  it('persists AI fields, application fields, audit fields, and completes the job', async () => {
    const supabase = buildMockSupabase(baseScript({}, 'A'))
    const fromSpy = vi.spyOn(supabase, 'from')
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)

    mockCompletion({
      observed_grade: 'A',
      assessment_status: 'assessable',
      confidence: 0.88,
      assessment: 'No visible defects across all three views.',
      defects_found: [],
      uncertainty_reason: null,
    })

    const result = await processGradingJob('job-1')
    expect(result.success).toBe(true)

    const gradingJobsCallCount = fromSpy.mock.calls.filter((call: [string, ...unknown[]]) => call[0] === 'grading_jobs').length
    expect(gradingJobsCallCount).toBeGreaterThanOrEqual(3)
  })
})

describe('processGradingJob — probing suspected gaps', () => {
  it('does not throw when the OpenAI response has no choices field at all', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'A')) as any)
    mockCreate.mockResolvedValueOnce({})

    await expect(processGradingJob('job-1')).resolves.toMatchObject({ success: false })
  })

  it('fails the job (does not silently proceed) when the listing has no valid declared_grade', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(
      buildMockSupabase(
        baseScript({
          listings: { select: [{ data: { id: 'listing-1', declared_grade: null }, error: null }] },
        })
      ) as any
    )
    mockCompletion({
      observed_grade: 'A',
      assessment_status: 'assessable',
      confidence: 0.9,
      assessment: 'Fine.',
      defects_found: [],
      uncertainty_reason: null,
    })

    const result = await processGradingJob('job-1')

    // Current expectation being probed: should this fail cleanly, or
    // does it silently derive a verification_result against a null
    // claimed grade?
    expect(result.success).toBe(false)
  })
})

// ---------------------------------------------------------------------
// A/B/C grading contract (prompt v2): graded on overall condition and
// wearability. The model is mocked, so these fixtures do NOT evaluate the
// model's judgement — each one is the response the v2 prompt calls for in
// that scenario, and the test checks the pipeline validates, persists and
// verifies it correctly.
// ---------------------------------------------------------------------

type Defect = { type: string; location: string; description: string; severity: 'minor' | 'significant' }

function assessable(grade: 'A' | 'B' | 'C', defects: Defect[], assessment: string) {
  return {
    observed_grade: grade,
    assessment_status: 'assessable',
    confidence: 0.9,
    assessment,
    defects_found: defects,
    uncertainty_reason: null,
  }
}

const minor = (type: string, description: string, location = 'front'): Defect => ({
  type,
  location,
  description,
  severity: 'minor',
})
const significant = (type: string, description: string, location = 'front'): Defect => ({
  type,
  location,
  description,
  severity: 'significant',
})

const ABC_SCENARIOS: Array<[string, ReturnType<typeof assessable>]> = [
  // Grade A — good condition
  ['clean, intact, ready to wear', assessable('A', [], 'No qualifying defects are clearly visible in the assessable areas.')],
  ['normal wrinkles and fabric texture only', assessable('A', [], 'Only normal storage wrinkles and fabric texture; no qualifying defects visible.')],
  // Grade B — imperfect but wearable
  ['minor/limited stain', assessable('B', [minor('stain', 'Small mark.')], 'Small stain on front; garment remains wearable.')],
  ['minor localized fading', assessable('B', [minor('fading', 'Slight localized fading.', 'shoulder')], 'Minor fading on shoulder; remains wearable.')],
  ['minor scratch / scuff', assessable('B', [minor('scuff', 'Light scuff.', 'elbow')], 'Light scuff on elbow; remains wearable.')],
  ['limited fraying', assessable('B', [minor('fraying', 'Light fraying.', 'cuff')], 'Limited fraying at cuff; remains wearable.')],
  ['small hole not affecting wearability', assessable('B', [minor('hole', 'Pin-sized hole.', 'hem')], 'Small hole at hem; remains wearable.')],
  ['missing button', assessable('B', [minor('other', 'One button missing.', 'placket')], 'One missing button; remains wearable.')],
  ['multiple minor defects, still wearable', assessable('B', [minor('stain', 'Small mark.'), minor('scratch', 'Light scratch.', 'sleeve')], 'Small stain and light scratch; combined effect still wearable.')],
  ['significant-labelled defect, still wearable (severity never decides grade)', assessable('B', [significant('fading', 'Noticeable faded patch.', 'back')], 'Noticeable fading on back; garment remains wearable.')],
  // Grade C — poor condition / substantial damage
  ['substantial hole compromising wearability', assessable('C', [significant('hole', 'Large hole.', 'back')], 'Large hole in back panel; unsuitable for wear without repair.')],
  ['substantial tear', assessable('C', [significant('tear', 'Long tear along seam.', 'side seam')], 'Long tear along side seam; unsuitable for wear without repair.')],
  ['severe structural damage', assessable('C', [significant('structural_damage', 'Collar detached.', 'collar')], 'Collar detached; unsuitable for wear without repair.')],
  ['extensive fraying', assessable('C', [significant('fraying', 'Extensive fraying.', 'hem and cuffs')], 'Extensive fraying compromises the garment.')],
  ['substantial fading materially compromising appearance', assessable('C', [significant('fading', 'Widespread fading.', 'whole garment')], 'Widespread fading materially compromises overall appearance.')],
  ['substantial staining', assessable('C', [significant('stain', 'Large heavy stains.', 'front and back')], 'Heavy staining materially compromises condition.')],
  ['combined defects making it unwearable', assessable('C', [minor('stain', 'Small mark.'), significant('hole', 'Large hole.', 'back')], 'Large hole makes the garment unsuitable for wear without repair.')],
]

describe('processGradingJob — A/B/C contract scenarios (prompt v2)', () => {
  it.each(ABC_SCENARIOS)('%s → persists the observed grade and Match against the same declared grade', async (_name, response) => {
    const supabase = buildMockSupabase(baseScript({}, response.observed_grade))
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)
    mockCompletion(response)

    const result = await processGradingJob('job-1')

    expect(result).toMatchObject({ success: true, verificationResult: 'Match' })
    const completed = supabase.updates.find((u) => u.payload.status === 'Completed')!.payload
    expect(completed.observed_grade).toBe(response.observed_grade)
    expect(completed.defects_found).toEqual(response.defects_found)
    expect(completed.prompt_version).toBe('v2')
  })

  it.each([
    ['A', assessable('C', [significant('hole', 'Large hole.')], 'Fixture.')],
    ['B', assessable('C', [significant('tear', 'Long tear.')], 'Fixture.')],
    ['C', assessable('A', [], 'Fixture.')],
    ['C', assessable('B', [minor('stain', 'Small mark.')], 'Fixture.')],
  ])('declared %s with a different observed grade → Mismatch', async (declared, response) => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, declared)) as any)
    mockCompletion(response)

    const result = await processGradingJob('job-1')

    expect(result).toMatchObject({ success: true, verificationResult: 'Mismatch' })
  })

  it('sends the v2 prompt as the system message', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'A')) as any)
    mockCompletion(assessable('A', [], 'Fine.'))

    await processGradingJob('job-1')

    const system = mockCreate.mock.calls[0][0].messages.find((m: { role: string }) => m.role === 'system')
    expect(system.content).toContain('### Grade B — Imperfect but wearable')
    expect(system.content).toContain('"observed_grade": "A" | "B" | "C" | null')
  })
})

describe('processGradingJob — uncertainty contract preserved (prompt v2)', () => {
  it.each([
    ['important area obscured or outside the frame', 'The lower back is outside the frame.', []],
    ['relevant areas too dark or substantially blurred', 'The front close-up is too dark and blurred to inspect.', []],
    ['suspected defect indistinguishable from a shadow', 'A dark patch on the front cannot be distinguished from a shadow.', []],
    ['C threshold not established, confirmed defect still reported', 'A tear is visible but the back is out of frame, so overall condition cannot be established.', [significant('tear', 'Tear near hem.', 'hem')]],
  ])('%s → Uncertain, observed_grade null', async (_name, reason, defects) => {
    for (const declared of ['A', 'B', 'C']) {
      const supabase = buildMockSupabase(baseScript({}, declared))
      vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)
      mockCompletion({
        observed_grade: null,
        assessment_status: 'uncertain',
        confidence: 0.3,
        assessment: null,
        defects_found: defects,
        uncertainty_reason: reason,
      })

      const result = await processGradingJob('job-1')

      expect(result).toMatchObject({ success: true, verificationResult: 'Uncertain' })
      const completed = supabase.updates.find((u) => u.payload.status === 'Completed')!.payload
      expect(completed.observed_grade).toBeNull()
      expect(completed.uncertainty_reason).toBe(reason)
      expect(completed.defects_found).toEqual(defects)
    }
  })

  it('fails the job when the model returns an invalid grade value', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'A')) as any)
    mockCompletion({ ...assessable('A', [], 'Fixture.'), observed_grade: 'D' })

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.reason).toMatch(/contract validation/i)
    }
  })
})

describe('processGradingJob — grade/defect consistency (prompt v2)', () => {
  it.each([
    ['A with a defect', assessable('A', [minor('stain', 'Small mark.')], 'Fixture.')],
    ['B with no defects', assessable('B', [], 'Fixture.')],
    ['C with no defects', assessable('C', [], 'Fixture.')],
  ])('%s → job fails contract validation; the grade is never corrected or persisted', async (_name, response) => {
    const supabase = buildMockSupabase(baseScript({}, 'B'))
    vi.mocked(createServiceRoleClient).mockReturnValue(supabase as any)
    mockCompletion(response)

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.reason).toMatch(/contract validation: observed_grade, .*inconsistent with defects_found/)
    }
    expect(supabase.updates.some((u) => u.payload.status === 'Completed')).toBe(false)
    expect(supabase.updates.some((u) => 'observed_grade' in u.payload)).toBe(false)
  })

  it('fails the job when a defect has no severity', async () => {
    vi.mocked(createServiceRoleClient).mockReturnValue(buildMockSupabase(baseScript({}, 'B')) as any)
    mockCompletion(assessable('B', [{ type: 'stain', location: 'front', description: 'Mark.' } as Defect], 'Fixture.'))

    const result = await processGradingJob('job-1')

    expect(result.success).toBe(false)
  })
})
