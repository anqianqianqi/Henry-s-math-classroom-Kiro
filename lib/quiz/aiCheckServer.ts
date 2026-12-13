// lib/quiz/aiCheckServer.ts
// The quiz builder's "Check with AI": solve one bank problem with a reasoning
// model (picture included), compare with the teacher's answer, and suggest
// trap choices. Solves are kept in quiz_ai_checks by the problem's revision,
// so checking again is free until the problem is edited.

import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { SOLVE_SCHEMA, cleanSolve, judge, needsSecondSolve, solvePrompt, type CheckResult, type Solve, type TeacherKey } from './aiCheck'
import { problemText } from './reviewServer'
import { QuizError } from './server'

type Db = SupabaseClient<any>

const MODEL = () => process.env.OPENAI_SOLVE_MODEL || 'gpt-5-mini'
const MAX_IMAGE_BYTES = 6 * 1024 * 1024

export type Solver = (input: { text: string; image: string | null }) => Promise<Solve>

/** The picture as a data URL, fetched here so the model never needs to reach our storage. */
async function imageData(url: string | null): Promise<string | null> {
  if (!url) return null
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const type = res.headers.get('content-type') || 'image/png'
    if (!type.startsWith('image/')) return null
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length > MAX_IMAGE_BYTES) return null
    return `data:${type};base64,${buf.toString('base64')}`
  } catch {
    return null
  }
}

export const openAiSolve: Solver = async ({ text, image }) => {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) throw new QuizError('aiOff', 503)
  const content: any[] = [{ type: 'input_text', text: solvePrompt(text, !!image) }]
  if (image) content.push({ type: 'input_image', image_url: image })
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL(), store: false,
      reasoning: { effort: process.env.OPENAI_SOLVE_EFFORT || 'medium' },
      input: [{ role: 'user', content }],
      text: { format: { type: 'json_schema', name: 'quiz_solve', strict: true, schema: SOLVE_SCHEMA } },
    }),
  })
  const body = await res.json()
  if (!res.ok) throw new Error(body?.error?.message || `OpenAI returned ${res.status}`)
  const out = body.output_text || body.output?.flatMap((i: any) => i.content || []).find((c: any) => c.type === 'output_text')?.text
  return cleanSolve(JSON.parse(out || '{}'))
}

const missingTable = (error: any) =>
  error?.code === '42P01' || (/quiz_ai_checks/.test(error?.message || '') && /does not exist|schema cache/.test(error?.message || ''))

/**
 * Check one problem against the teacher's key. `fresh` ignores saved solves.
 * A first solve that disagrees (or calls the problem unsolvable) gets a second one.
 */
export async function checkProblem(db: Db, bankId: string, key: TeacherKey, opts: { fresh?: boolean; solve?: Solver } = {}):
  Promise<CheckResult & { saved: boolean; solves: Solve[] }> {
  const solve = opts.solve || openAiSolve
  const { data: bank, error } = await db.from('challenge_bank')
    .select('id, title, description, image_url, henryproblem, updated_at').eq('id', bankId).maybeSingle()
  if (error) throw error
  if (!bank) throw new QuizError('notFound', 404)
  const revision = String(bank.updated_at)

  let saved = true
  let solves: Solve[] = []
  if (!opts.fresh) {
    const { data, error: readErr } = await db.from('quiz_ai_checks').select('revision, solves').eq('bank_id', bankId).maybeSingle()
    if (readErr) {
      if (!missingTable(readErr)) throw readErr
      saved = false
    } else if (data && data.revision === revision && Array.isArray(data.solves)) {
      solves = data.solves.map(cleanSolve).slice(0, 2)
    }
  }

  const before = solves.length
  if (solves.length < 2 && (solves.length === 0 || needsSecondSolve(solves[0], key))) {
    let text = problemText(bank.henryproblem, bank.title)
    if (bank.description && !text.includes(bank.description)) text = `${text}\n${bank.description}`.trim()
    const image = await imageData(bank.image_url)
    if (!text && !image) throw new QuizError('noProblemText', 422)
    if (solves.length === 0) solves.push(await solve({ text, image }))
    if (needsSecondSolve(solves[0], key) && solves.length < 2) solves.push(await solve({ text, image }))
  }

  if (saved && solves.length !== before) {
    const { error: saveErr } = await db.from('quiz_ai_checks').upsert({
      bank_id: bankId, revision, solves, model: MODEL(), updated_at: new Date().toISOString(),
    }, { onConflict: 'bank_id' })
    if (saveErr) {
      if (!missingTable(saveErr)) console.error('[quiz/check] save', saveErr)
      saved = false
    }
  }
  return { ...judge(solves, key), saved, solves }
}
