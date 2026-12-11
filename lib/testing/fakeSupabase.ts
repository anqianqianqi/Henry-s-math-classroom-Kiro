/**
 * A tiny stand-in for a Supabase client, for testing server loaders.
 *
 * Every query records its table and filters; `answer` decides what comes back.
 * Rows are returned as given, so tests describe data rather than SQL.
 */

export interface FakeQuery {
  table: string
  filters: [string, string, unknown][]
  single: boolean
  head: boolean
  update?: unknown
}

type Answer = (q: FakeQuery) => { data?: any; count?: number; error?: any }

export function fakeSupabase(answer: Answer) {
  const log: FakeQuery[] = []
  const from = (table: string) => {
    const q: FakeQuery = { table, filters: [], single: false, head: false }
    log.push(q)
    const builder: any = {
      select: (_cols?: string, opts?: { head?: boolean }) => { if (opts?.head) q.head = true; return builder },
      update: (v: unknown) => { q.update = v; return builder },
      order: () => builder,
      limit: () => builder,
      single: () => { q.single = true; return builder },
      maybeSingle: () => { q.single = true; return builder },
      then: (resolve: any, reject: any) => {
        try {
          const r = answer(q)
          let data = r.data ?? null
          if (q.single && Array.isArray(data)) data = data[0] ?? null
          return Promise.resolve({ data, count: r.count ?? null, error: r.error ?? null }).then(resolve, reject)
        } catch (e) {
          return Promise.reject(e).then(resolve, reject)
        }
      },
    }
    for (const op of ['eq', 'neq', 'in', 'is', 'gt', 'gte', 'lt', 'lte', 'not']) {
      builder[op] = (col: string, ...rest: unknown[]) => { q.filters.push([op, col, rest.length > 1 ? rest : rest[0]]); return builder }
    }
    return builder
  }
  return { client: { from } as any, log }
}

/** The value of the first filter `op` on `col`, if any. */
export function filter(q: FakeQuery, op: string, col: string): unknown {
  return q.filters.find(f => f[0] === op && f[1] === col)?.[2]
}
