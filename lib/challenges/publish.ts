/**
 * Publishing a bank problem for a date, to classes and/or students.
 *
 * One call to the database function publish_bank_problem (see
 * supabase/migrations/20261212_publish_bank_problem.sql): it creates the
 * daily_challenges copy, assigns it, and optionally retires older copies of the
 * same problem for those classes, all in one transaction. Either everything
 * lands or nothing does.
 *
 * On a database where that migration has not been run yet, the function is
 * missing and this falls back to the step-by-step path both pages used before,
 * so merging the code ahead of the migration changes nothing for anyone.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

export interface PublishBankProblem {
  bankId: string
  /** YYYY-MM-DD */
  date: string
  classIds?: string[]
  studentIds?: string[]
  /** Retire older copies of this bank problem already given to these classes. */
  replacePrevious?: boolean
  /**
   * The teacher to act as. Only for a service-role client (Problem Studio's
   * import key), which has no signed-in user; the database ignores it for
   * anyone else.
   */
  asUser?: string
}

export class PublishError extends Error {}

/** PostgREST / Postgres codes for "this function does not exist". */
function isMissingFunction(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  return error.code === 'PGRST202' || error.code === '42883' ||
    /could not find the function|function .* does not exist/i.test(error.message || '')
}

function readable(error: { message?: string } | null): string {
  const message = error?.message || 'unknown error'
  if (message.includes('bank_item_not_found')) return 'That problem is no longer in the bank.'
  if (message.includes('not_signed_in')) return 'Your sign-in expired. Sign in again and retry.'
  return message
}

/** Returns the new daily_challenges id. */
export async function publishBankProblem(
  supabase: SupabaseClient<any, any, any>,
  input: PublishBankProblem
): Promise<string> {
  const { data, error } = await supabase.rpc('publish_bank_problem', {
    p_bank_id: input.bankId,
    p_date: input.date,
    p_class_ids: input.classIds ?? [],
    p_student_ids: input.studentIds ?? [],
    p_replace_previous: input.replacePrevious ?? false,
    ...(input.asUser ? { p_as_user: input.asUser } : {}),
  })
  if (!error && typeof data === 'string') return data
  if (!isMissingFunction(error)) throw new PublishError(readable(error))
  return publishStepByStep(supabase, input)
}

/** Bank ids this class has already worked on (a published copy with ≥ 2 hand-ins). */
export async function bankUsedForClass(
  supabase: SupabaseClient<any, any, any>,
  classId: string
): Promise<Set<string>> {
  const { data, error } = await supabase.rpc('bank_used_for_class', { p_class_id: classId })
  if (!error) return new Set(((data as unknown[]) || []).filter((v): v is string => typeof v === 'string'))
  if (!isMissingFunction(error)) return new Set()
  return bankUsedStepByStep(supabase, classId)
}

// ── Before the migration ────────────────────────────────────────────────────

async function publishStepByStep(
  supabase: SupabaseClient<any, any, any>,
  input: PublishBankProblem
): Promise<string> {
  let userId = input.asUser
  if (!userId) {
    const { data: { user } } = await supabase.auth.getUser()
    userId = user?.id
  }
  if (!userId) throw new PublishError('Your sign-in expired. Sign in again and retry.')
  const user = { id: userId }

  const { data: bank, error: bankError } = await supabase
    .from('challenge_bank')
    .select('id, title, description, tag_ids, max_points, image_url, henryproblem')
    .eq('id', input.bankId)
    .single()
  if (bankError || !bank) throw new PublishError('That problem is no longer in the bank.')

  const classIds = input.classIds ?? []
  const studentIds = input.studentIds ?? []

  let oldIdsByClass: Record<string, string[]> = {}
  if (input.replacePrevious && classIds.length > 0) {
    const { data: rows } = await supabase
      .from('challenge_assignments')
      .select('class_id, daily_challenges!inner(id, source_bank_id)')
      .in('class_id', classIds)
      .eq('daily_challenges.source_bank_id', input.bankId)
    oldIdsByClass = {}
    for (const row of (rows as any[]) || []) {
      const id = row.daily_challenges?.id
      if (id) (oldIdsByClass[row.class_id] ||= []).push(id)
    }
  }

  const { data: created, error: insertError } = await supabase
    .from('daily_challenges')
    .insert({
      title: bank.title,
      description: bank.description,
      challenge_date: input.date,
      tag_ids: bank.tag_ids || [],
      max_points: bank.max_points ?? 100,
      image_url: bank.image_url || null,
      henryproblem: bank.henryproblem ?? null,
      created_by: user.id,
      source_bank_id: bank.id,
    })
    .select('id')
    .single()
  if (insertError || !created) throw new PublishError(readable(insertError))

  if (classIds.length > 0) {
    const { error } = await supabase.from('challenge_assignments').insert(
      classIds.map(classId => ({ challenge_id: created.id, class_id: classId, assigned_by: user.id }))
    )
    if (error) throw new PublishError(readable(error))
  }
  if (studentIds.length > 0) {
    const { error } = await supabase.from('challenge_student_assignments').insert(
      studentIds.map(studentId => ({ challenge_id: created.id, student_id: studentId, assigned_by: user.id }))
    )
    if (error) throw new PublishError(readable(error))
  }

  for (const [classId, oldIds] of Object.entries(oldIdsByClass)) {
    await supabase.from('challenge_assignments').delete().eq('class_id', classId).in('challenge_id', oldIds)
    await supabase.from('challenge_submissions').update({ bank_item_id: input.bankId })
      .in('challenge_id', oldIds).is('bank_item_id', null)
    for (const oldId of oldIds) {
      const { count } = await supabase
        .from('challenge_assignments')
        .select('challenge_id', { count: 'exact', head: true })
        .eq('challenge_id', oldId)
      if ((count ?? 0) === 0) await supabase.from('daily_challenges').update({ is_hidden: true }).eq('id', oldId)
    }
  }

  return created.id
}

async function bankUsedStepByStep(
  supabase: SupabaseClient<any, any, any>,
  classId: string
): Promise<Set<string>> {
  const used = new Set<string>()
  const { data: assigned } = await supabase
    .from('challenge_assignments')
    .select('challenge_id, daily_challenges!inner(id, source_bank_id)')
    .eq('class_id', classId)
    .not('daily_challenges.source_bank_id', 'is', null)
  const rows = ((assigned as any[]) || []).map(r => r.daily_challenges).filter(Boolean)
  if (rows.length === 0) return used

  const { data: subs } = await supabase
    .from('challenge_submissions')
    .select('challenge_id')
    .in('challenge_id', rows.map(r => r.id))
  const counts: Record<string, number> = {}
  for (const s of (subs as any[]) || []) counts[s.challenge_id] = (counts[s.challenge_id] || 0) + 1
  for (const r of rows) if ((counts[r.id] || 0) >= 2 && r.source_bank_id) used.add(r.source_bank_id)
  return used
}

/** The full snapshot of one bank problem, for its preview. Lists leave it out. */
export async function loadBankSnapshot(
  supabase: SupabaseClient<any, any, any>,
  bankId: string
): Promise<unknown | null> {
  const { data } = await supabase.from('challenge_bank').select('henryproblem').eq('id', bankId).maybeSingle()
  return (data as any)?.henryproblem ?? null
}
