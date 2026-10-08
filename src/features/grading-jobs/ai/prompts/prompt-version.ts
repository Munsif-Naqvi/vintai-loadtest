import { GRADING_PROMPT_V1 } from '../prompts/v1'
import { GRADING_PROMPT_V2 } from '../prompts/v2'

// Minimal versioning mechanism, introduced here since none existed
// elsewhere in the project: a plain lookup from version string to prompt
// text. grading_jobs.prompt_version stores the version string (e.g.
// 'v1'), not the prompt text itself — this registry is what makes a
// version identifiable independently of the raw text, per the contract.
// Adding a v2 means adding prompts/v2.ts and one more entry here; existing
// grading_jobs rows keep pointing at whichever version actually produced
// them.

export const GRADING_PROMPT_VERSIONS = ['v1', 'v2'] as const
export type GradingPromptVersion = (typeof GRADING_PROMPT_VERSIONS)[number]

// v2 (2026-10-08): A/B/C grading contract.
export const CURRENT_GRADING_PROMPT_VERSION: GradingPromptVersion = 'v2'

const GRADING_PROMPTS_BY_VERSION: Record<GradingPromptVersion, string> = {
  v1: GRADING_PROMPT_V1,
  v2: GRADING_PROMPT_V2,
}

export function getGradingPrompt(
  version: GradingPromptVersion = CURRENT_GRADING_PROMPT_VERSION
): string {
  return GRADING_PROMPTS_BY_VERSION[version]
}