/**
 * A tiny in-memory stand-in for supabase-js tables, for tests that need rows
 * to actually change: insert, then read back what was written. Supports the
 * query surface lib/quiz/server.ts uses: select (columns ignored, `a->>b`
 * aliases read from jsonb), eq / neq / in / is / not is / lt / lte / gt / gte,
 * order, limit, single / maybeSingle, insert, update, upsert, delete.
 * Unique keys are declared per table so a duplicate insert fails with 23505.
 */

type Row = Record<string, any>
type Filter = (r: Row) => boolean

let idSeq = 0
const newId = () => `00000000-0000-4000-8000-${String(++idSeq).padStart(12, '0')}`

export function memoryDb(seed: Record<string, Row[]> = {}, unique: Record<string, string[][]> = {}) {
  const tables: Record<string, Row[]> = {}
  for (const [k, rows] of Object.entries(seed)) tables[k] = rows.map(r => ({ ...r }))
  const table = (name: string) => (tables[name] ||= [])

  function builder(name: string) {
    const filters: Filter[] = []
    let op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select'
    let payload: any = null
    let onConflict: string[] = []
    let single: 'one' | 'maybe' | null = null
    let order: [string, boolean][] = []
    let limit: number | null = null
    let selectCols: string | null = null
    let returning = false

    const read = (r: Row, col: string) => {
      const m = col.match(/^(\w+)->>(\w+)$/)
      return m ? r[m[1]]?.[m[2]] ?? null : r[col]
    }

    const api: any = {
      select(cols?: string) { if (op === 'select') selectCols = cols || '*'; else returning = true; return api },
      insert(p: any) { op = 'insert'; payload = p; return api },
      update(p: any) { op = 'update'; payload = p; return api },
      upsert(p: any, o?: { onConflict?: string }) { op = 'upsert'; payload = p; onConflict = (o?.onConflict || 'id').split(','); return api },
      delete() { op = 'delete'; return api },
      eq(c: string, v: any) { filters.push(r => read(r, c) === v); return api },
      neq(c: string, v: any) { filters.push(r => read(r, c) !== v); return api },
      in(c: string, vs: any[]) { filters.push(r => vs.includes(read(r, c))); return api },
      is(c: string, v: any) { filters.push(r => (read(r, c) ?? null) === v); return api },
      not(c: string, o: string, v: any) { if (o === 'is') filters.push(r => (read(r, c) ?? null) !== v); return api },
      lt(c: string, v: any) { filters.push(r => read(r, c) < v); return api },
      lte(c: string, v: any) { filters.push(r => read(r, c) <= v); return api },
      gt(c: string, v: any) { filters.push(r => read(r, c) > v); return api },
      gte(c: string, v: any) { filters.push(r => read(r, c) >= v); return api },
      order(c: string, o?: { ascending?: boolean }) { order.push([c, o?.ascending !== false]); return api },
      limit(n: number) { limit = n; return api },
      single() { single = 'one'; return api },
      maybeSingle() { single = 'maybe'; return api },
      then(resolve: any, reject: any) { return Promise.resolve(run()).then(resolve, reject) },
    }

    function violates(row: Row, except?: Row): boolean {
      for (const keys of unique[name] || []) {
        if (table(name).some(r => r !== except && keys.every(k => r[k] === row[k] && row[k] != null))) return true
      }
      return false
    }

    function finish(rows: Row[]) {
      let out = rows.map(r => {
        if (!selectCols || selectCols === '*') return { ...r }
        const o: Row = {}
        for (const raw of selectCols.split(',').map(s => s.trim())) {
          const m = raw.match(/^(\w+)->>(\w+)$/)
          if (m) o[m[2]] = r[m[1]]?.[m[2]] ?? null
          else o[raw] = r[raw]
        }
        return o
      })
      if (single === 'one') return out.length === 1 ? { data: out[0], error: null } : { data: null, error: { message: 'not single' } }
      if (single === 'maybe') return { data: out[0] ?? null, error: null }
      return { data: out, error: null }
    }

    function run() {
      const match = (r: Row) => filters.every(f => f(r))
      if (op === 'select') {
        let rows = table(name).filter(match)
        for (const [c, asc] of [...order].reverse()) {
          rows = [...rows].sort((a, b) => (a[c] < b[c] ? -1 : a[c] > b[c] ? 1 : 0) * (asc ? 1 : -1))
        }
        if (limit != null) rows = rows.slice(0, limit)
        return finish(rows)
      }
      if (op === 'insert') {
        const list = (Array.isArray(payload) ? payload : [payload]).map((p: Row) => ({ id: newId(), ...p }))
        for (const row of list) {
          if (violates(row)) return { data: null, error: { code: '23505', message: 'duplicate' } }
          table(name).push(row)
        }
        return returning ? finish(list) : { data: null, error: null }
      }
      if (op === 'upsert') {
        const list = Array.isArray(payload) ? payload : [payload]
        for (const p of list) {
          const hit = table(name).find(r => onConflict.every(k => r[k] === p[k]))
          if (hit) Object.assign(hit, p)
          else table(name).push({ ...p })
        }
        return { data: null, error: null }
      }
      if (op === 'update') {
        const hits = table(name).filter(match)
        for (const r of hits) Object.assign(r, payload)
        return returning ? finish(hits) : { data: null, error: null }
      }
      // delete, with the cascades the quiz tables declare
      const gone = table(name).filter(match)
      tables[name] = table(name).filter(r => !match(r))
      for (const g of gone) {
        if (name === 'quizzes') {
          for (const child of ['quiz_problems', 'quiz_classes', 'quiz_attempts']) tables[child] = table(child).filter(r => r.quiz_id !== g.id)
        }
        if (name === 'quiz_attempts' || name === 'quizzes') {
          const live = new Set(table('quiz_attempts').map(a => a.id))
          tables.quiz_answers = table('quiz_answers').filter(a => live.has(a.attempt_id))
        }
      }
      return { data: null, error: null }
    }

    return api
  }

  return { from: builder, tables }
}
