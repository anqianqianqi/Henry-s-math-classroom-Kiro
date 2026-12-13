// lib/quiz/openaiModels.ts
// One place that calls the OpenAI Responses API for the quiz tools, so a
// retired model never stops them: the model set in the environment is tried
// first, then the fallbacks below in order. A model OpenAI has shut down
// answers 404 (or "does not exist / deprecated"), and the next one is tried.
// A model that refuses the reasoning setting is asked again without it.
//
// Settings (Vercel environment variables, all optional):
//   OPENAI_SOLVE_MODEL    Check with AI           default gpt-6.1-terra
//   OPENAI_REVIEW_MODEL   Review panel estimates  default gpt-6-luna
// Replacements come from https://developers.openai.com/api/docs/deprecations

import 'server-only'

export const SOLVE_MODELS = ['gpt-6.1-terra', 'gpt-6.2-sol', 'gpt-6-luna']
export const REVIEW_MODELS = ['gpt-6-luna', 'gpt-6.1-terra']

export function modelList(envValue: string | undefined, defaults: string[]): string[] {
  const set = (envValue || '').split(',').map(s => s.trim()).filter(Boolean)
  return [...new Set([...set, ...defaults])]
}

/** True when OpenAI says this model is gone or unknown, so another one should be tried. */
export function modelMissing(status: number, message: string): boolean {
  return status === 404 || /model_not_found|does not exist|deprecated|has been retired|not supported/i.test(message)
}

type Fetcher = typeof fetch

/** POST /v1/responses with the first model that works; returns the parsed body and the model used. */
export async function responsesWithFallback(
  body: Record<string, unknown>,
  models: string[],
  opts: { apiKey: string; fetcher?: Fetcher },
): Promise<{ body: any; model: string }> {
  const fetcher = opts.fetcher || fetch
  let lastError = 'No OpenAI model answered.'
  for (const model of models) {
    let payload: Record<string, unknown> = { ...body, model }
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetcher('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) return { body: data, model }
      const message = String(data?.error?.message || `OpenAI returned ${res.status}`)
      lastError = message
      // A model that does not take the reasoning setting: same model, without it.
      if (attempt === 0 && 'reasoning' in payload && res.status === 400 && /reasoning/i.test(message)) {
        const { reasoning: _drop, ...rest } = payload
        payload = rest
        continue
      }
      if (modelMissing(res.status, message)) break // try the next model
      throw new Error(message)
    }
  }
  throw new Error(lastError)
}

export function outputText(body: any): string {
  return body?.output_text || body?.output?.flatMap((i: any) => i.content || []).find((c: any) => c.type === 'output_text')?.text || ''
}
