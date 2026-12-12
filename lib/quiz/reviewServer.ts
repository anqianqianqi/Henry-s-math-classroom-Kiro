// lib/quiz/reviewServer.ts
// Topics and difficulty level per bank problem, for the quiz builder's Review
// panel (plan Phase 13). Kept in challenge_review (migration 20261223).
//
// Where a row comes from, first match wins: the teacher's own level
// (source 'henry', never overwritten), a past contest problem (its record in
// henryproblem.problem.contest: level from test and number), or one quick
// model estimate from the wording. Problem Studio sends the levels it already
// has with each quiz upload (saveStudioReviews), so most rows arrive ready.

import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import blueprintJson from './blueprints.json'
import type { Blueprint, TrendPaper } from './review'

type Db = SupabaseClient<any>
export const blueprint = blueprintJson as unknown as Blueprint

export type ReviewSource = 'henry' | 'contest' | 'estimate' | 'students'
export interface ReviewRecord {
  bankId: string
  title: string
  topics: string[]
  families: string[]
  level: number | null
  source: ReviewSource | 'none'
}

const TOPICS = Object.keys(blueprint.topicFamily)
const MODEL = () => process.env.OPENAI_REVIEW_MODEL || 'gpt-4.1-mini'
const WORKERS = 6

export function testId(test: unknown): string {
  const key = String(test ?? '').toUpperCase().replace(/\s+/g, '')
  return key === 'AHSME' ? 'AMC12' : key
}

/** The blueprint level of problem `number` on a real contest `test`, or null. */
export function levelFor(test: unknown, number: unknown): number | null {
  const spec = blueprint.tests[testId(test)]
  const n = Number(number)
  if (!spec || !Number.isInteger(n)) return null
  for (const [first, last, level] of spec.levels) if (n >= first && n <= last) return level
  return null
}

export function normalizeTopics(values: unknown): string[] {
  const out: string[] = []
  for (const v of Array.isArray(values) ? values : []) {
    const hit = TOPICS.find(t => t.toLowerCase() === String(v).trim().toLowerCase())
    if (hit && !out.includes(hit)) out.push(hit)
  }
  return out.slice(0, 3)
}

export function familiesOf(topics: string[]): string[] {
  const out: string[] = []
  for (const t of topics) {
    const f = blueprint.topicFamily[t]
    if (f && !out.includes(f)) out.push(f)
  }
  return out
}

export function cleanLevel(value: unknown): number | null {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n >= 1 && n <= 6 ? n : null
}

/** The problem's wording from its .henryproblem snapshot, for the estimate. */
export function problemText(henryproblem: any, title = ''): string {
  const p = henryproblem?.problem || {}
  let text = p.english || p.chinese || ''
  if (typeof text !== 'string') text = JSON.stringify(text)
  text = text.replace(/\s+/g, ' ').trim()
  return (text || title).slice(0, 4000)
}

export function reviewPrompt(text: string): string {
  return [
    'You are sorting practice problems for an AMC/AIME contest class.',
    '1. Pick the one to three topics that best describe what this problem tests, most important first, only from the allowed list.',
    '2. Rate its difficulty on this 1-6 scale, judged by where it would sit on a real contest:',
    '1 = AMC 8 problems 1-8 or AMC 10 problems 1-5 (one quick step)',
    '2 = AMC 8 problems 9-16 or AMC 10 problems 6-10',
    '3 = AMC 8 problems 17-23, AMC 10 problems 11-17, AMC 12 problems 6-12',
    '4 = AMC 8 problems 24-25, AMC 10 problems 18-22, AMC 12 problems 13-19, AIME problems 1-4',
    '5 = AMC 10 problems 23-25, AMC 12 problems 20-25, AIME problems 5-10',
    '6 = AIME problems 11-15',
    '',
    'Problem:',
    text,
  ].join('\n')
}

type Estimator = (text: string) => Promise<{ topics: string[]; level: number | null }>

export const openAiEstimate: Estimator = async (text) => {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) throw new Error('OPENAI_API_KEY is missing')
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL(), store: false,
      input: reviewPrompt(text),
      text: { format: { type: 'json_schema', name: 'problem_review', strict: true, schema: {
        type: 'object', additionalProperties: false, required: ['topics', 'level'],
        properties: {
          topics: { type: 'array', items: { type: 'string', enum: TOPICS } },
          level: { type: 'integer', enum: [1, 2, 3, 4, 5, 6] },
        },
      } } },
    }),
  })
  const body = await res.json()
  if (!res.ok) throw new Error(body?.error?.message || `OpenAI returned ${res.status}`)
  const out = body.output_text || body.output?.flatMap((i: any) => i.content || []).find((c: any) => c.type === 'output_text')?.text
  const data = JSON.parse(out || '{}')
  return { topics: normalizeTopics(data.topics), level: cleanLevel(data.level) }
}

const missingTable = (error: any) => error?.code === '42P01' || /challenge_review/.test(error?.message || '') && /does not exist|schema cache/.test(error?.message || '')

async function pool<T, R>(items: T[], n: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await run(items[i])
    }
  }))
  return out
}

/**
 * Records for these bank problems, working out the missing or stale ones, plus
 * every other rated problem (for Add and Swap ideas).
 */
export async function reviewRecords(db: Db, bankIds: string[], estimate: Estimator = openAiEstimate):
  Promise<{ records: ReviewRecord[]; library: ReviewRecord[]; saved: boolean }> {
  const ids = [...new Set(bankIds)].slice(0, 100)
  const [{ data: bank }, stored] = await Promise.all([
    ids.length
      ? db.from('challenge_bank').select('id, title, updated_at, henryproblem').in('id', ids)
      : Promise.resolve({ data: [] as any[] }),
    db.from('challenge_review').select('bank_id, topics, level, source, revision, challenge_bank(title)').limit(5000),
  ])
  const saved = !stored.error
  if (stored.error && !missingTable(stored.error)) throw stored.error
  const have = new Map<string, any>(((stored.data || []) as any[]).map(r => [r.bank_id, r]))

  const todo = ((bank || []) as any[]).filter(b => {
    const row = have.get(b.id)
    return !row || (row.source !== 'henry' && row.revision !== String(b.updated_at)) || (row.level == null && row.source !== 'henry')
  })
  const fresh = await pool(todo, WORKERS, async (b) => {
    const contest = b.henryproblem?.problem?.contest
    const fromContest = contest ? cleanLevel(contest.level) ?? levelFor(contest.test, contest.number) : null
    let topics = contest ? normalizeTopics(contest.topics) : []
    let level = fromContest
    let source: ReviewSource = fromContest ? 'contest' : 'estimate'
    if (!topics.length || level == null) {
      try {
        const guess = await estimate(problemText(b.henryproblem, b.title))
        if (!topics.length) topics = guess.topics
        if (level == null) level = guess.level
      } catch (err) {
        console.error('[quiz/review] estimate', err)
      }
    }
    return { bank_id: b.id, topics, level, source, revision: String(b.updated_at), updated_at: new Date().toISOString() }
  })
  if (saved && fresh.length) {
    const { error } = await db.from('challenge_review').upsert(fresh, { onConflict: 'bank_id' })
    if (error) console.error('[quiz/review] save', error)
  }
  const titles = new Map<string, string>(((bank || []) as any[]).map(b => [b.id, b.title]))
  for (const r of fresh) have.set(r.bank_id, { ...r, challenge_bank: { title: titles.get(r.bank_id) } })

  const toRecord = (r: any): ReviewRecord => ({
    bankId: r.bank_id,
    title: r.challenge_bank?.title || titles.get(r.bank_id) || '',
    topics: r.topics || [],
    families: familiesOf(r.topics || []),
    level: r.level ?? null,
    source: r.source || 'none',
  })
  const records = ids.map(id => (have.has(id) ? toRecord(have.get(id)) : { bankId: id, title: titles.get(id) || '', topics: [], families: [], level: null, source: 'none' as const }))
  const library = [...have.values()].filter(r => !ids.includes(r.bank_id) && r.level != null).map(toRecord)
  return { records, library, saved }
}

/** The teacher's own level; null clears it so the problem is rated again. */
export async function setReviewLevel(db: Db, bankId: string, level: number | null): Promise<void> {
  if (level == null) {
    const { error } = await db.from('challenge_review').delete().eq('bank_id', bankId).eq('source', 'henry')
    if (error) throw error
    return
  }
  const { data } = await db.from('challenge_review').select('topics').eq('bank_id', bankId).maybeSingle()
  const { error } = await db.from('challenge_review').upsert({
    bank_id: bankId, level, source: 'henry', topics: (data as any)?.topics || [], updated_at: new Date().toISOString(),
  }, { onConflict: 'bank_id' })
  if (error) throw error
}

/** Levels Problem Studio already worked out, sent with a quiz upload. Best effort. */
export async function saveStudioReviews(db: Db, items: { bankId: string; topics?: unknown; level?: unknown; source?: unknown }[]): Promise<void> {
  const rows = items
    .map(i => ({ bank_id: i.bankId, topics: normalizeTopics(i.topics), level: cleanLevel(i.level),
      source: (['henry', 'contest', 'estimate'].includes(String(i.source)) ? String(i.source) : 'estimate') as ReviewSource }))
    .filter(r => r.level != null)
  if (!rows.length) return
  const { data, error } = await db.from('challenge_review').select('bank_id, source').in('bank_id', rows.map(r => r.bank_id))
  if (error) { if (!missingTable(error)) console.error('[quiz/review] studio', error); return }
  const henry = new Set(((data || []) as any[]).filter(r => r.source === 'henry').map(r => r.bank_id))
  const { data: bank } = await db.from('challenge_bank').select('id, updated_at').in('id', rows.map(r => r.bank_id))
  const revision = new Map(((bank || []) as any[]).map(b => [b.id, String(b.updated_at)]))
  const keep = rows.filter(r => r.source === 'henry' || !henry.has(r.bank_id))
    .map(r => ({ ...r, revision: revision.get(r.bank_id) ?? null, updated_at: new Date().toISOString() }))
  if (!keep.length) return
  const { error: upsertError } = await db.from('challenge_review').upsert(keep, { onConflict: 'bank_id' })
  if (upsertError) console.error('[quiz/review] studio save', upsertError)
}

/** Trend papers the site knows: the published splits in the blueprint. The Studio adds its contest store. */
export function sitePapers(): TrendPaper[] {
  return blueprint.published.map(p => ({ ...p, source: 'published' }))
}
