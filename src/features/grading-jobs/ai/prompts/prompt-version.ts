import { GRADING_PROMPT_V1 } from '../prompts/v1'
import { GRADING_PROMPT_V2 } from '../prompts/v2'

// grading_jobs.prompt_version stores the version string; this registry
// maps it to the exact prompt text. New version = new prompts/vN.ts plus
// an entry here.

export const GRADING_PROMPT_VERSIONS = ['v1', 'v2'] as const
export type GradingPromptVersion = (typeof GRADING_PROMPT_VERSIONS)[number]

// v2: A/B/C grading contract.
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