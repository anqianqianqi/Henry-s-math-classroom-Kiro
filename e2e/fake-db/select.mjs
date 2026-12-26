/**
 * The part of PostgREST's query language this site uses: filters, order, and
 * rows nested inside rows. It is a stand-in for page tests, NOT the real
 * database: it knows nothing about column names, types or who may read what.
 */

const PERSON_COLUMNS = ['user_id', 'student_id', 'created_by', 'uploaded_by', 'teacher_id']
const singular = t => t.replace(/ies$/, 'y').replace(/(ss|x)es$/, '$1').replace(/s$/, '')

/** Split on commas that are not inside brackets or quotes. */
export function splitTop(text) {
  const parts = []
  let depth = 0, quoted = false, from = 0
  for (let i = 0; i <= text.length; i++) {
    const c = text[i]
    if (c === '"') quoted = !quoted
    else if (!quoted && c === '(') depth++
    else if (!quoted && c === ')') depth--
    if (i === text.length || (c === ',' && depth === 0 && !quoted)) { parts.push(text.slice(from, i)); from = i + 1 }
  }
  return parts.map(p => p.trim()).filter(Boolean)
}

const unquote = v => (/^".*"$/.test(v) ? v.slice(1, -1) : v)

function compare(a, b) {
  if (typeof a === 'number') return a - Number(b)
  // Two timestamps may be written differently (Z, +00:00); two dates are not.
  if (/^\d{4}-\d\d-\d\dT/.test(a) && /^\d{4}-\d\d-\d\d/.test(b)) return Date.parse(a) - Date.parse(b)
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0
}

/** One test, such as `eq.5` or `not.is.null`, against one value. */
export function matches(value, test) {
  const dot = test.indexOf('.')
  const op = test.slice(0, dot)
  const want = test.slice(dot + 1)
  if (op === 'not') return !matches(value, want)
  if (op === 'is') return want === 'null' ? value == null : String(value) === want
  if (value == null) return false
  if (op === 'in') return splitTop(want.replace(/^\(|\)$/g, '')).map(unquote).includes(String(value))
  if (op === 'like' || op === 'ilike') {
    const pattern = want.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[%*]/g, '.*')
    return new RegExp(`^${pattern}$`, op === 'ilike' ? 'is' : 's').test(String(value))
  }
  if (op === 'cs' || op === 'ov') {
    const wanted = want.replace(/^[{[]|[}\]]$/g, '').split(',').filter(Boolean).map(unquote)
    const has = v => Array.isArray(value) && value.map(String).includes(v)
    return op === 'cs' ? wanted.every(has) : wanted.some(has)
  }
  const order = compare(value, unquote(want))
  const answers = { eq: order === 0, neq: order !== 0, gt: order > 0, gte: order >= 0, lt: order < 0, lte: order <= 0 }
  if (!(op in answers)) throw new Error(`The made-up database does not know the filter "${op}"`)
  return answers[op]
}

function either(row, list) {
  return splitTop(list.replace(/^\(|\)$/g, '')).some(part => {
    if (part.startsWith('and(')) return splitTop(part.slice(4, -1)).every(p => either(row, p))
    const dot = part.indexOf('.')
    return matches(row[part.slice(0, dot)], part.slice(dot + 1))
  })
}

const NOT_FILTERS = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])

export function filterRows(rows, params) {
  const tests = [...params].filter(([k]) => !NOT_FILTERS.has(k))
  return rows.filter(row => tests.every(([key, test]) => {
    if (key === 'or') return either(row, test)
    // A filter on a nested row, such as roles.name, is applied while nesting.
    if (key.includes('.')) return true
    return matches(row[key], test)
  }))
}

export function sortRows(rows, order) {
  if (!order) return rows
  const keys = order.split(',').map(k => k.split('.'))
  return [...rows].sort((a, b) => {
    for (const [col, dir] of keys) {
      if (a[col] == null || b[col] == null) { if (a[col] === b[col]) continue; return a[col] == null ? 1 : -1 }
      const c = compare(a[col], b[col])
      if (c !== 0) return dir === 'desc' ? -c : c
    }
    return 0
  })
}

/** Find the rows `name` (as written in the query) stands for, seen from `row`. */
function related(db, table, row, target, alias, hint) {
  const isColumn = !(target in db) && target in row
  const other = target in db ? target : alias in db ? alias : /^(.*)_id$/.test(target) ? `${target.slice(0, -3)}s` : target
  const own = isColumn ? [target] : hint in row ? [hint] : other === 'profiles' ? PERSON_COLUMNS : [`${singular(other)}_id`, 'challenge_id', 'bank_id', 'item_id', 'badge_id']
  const pool = db[other] ?? []
  for (const col of own) if (row[col] != null) {
    const found = pool.find(r => r.id === row[col])
    if (found) return { other, value: found }
  }
  const back = `${singular(table)}_id`
  const children = pool.filter(r => back in r || (back === 'challenge_tag_id' && 'tag_id' in r))
  if (children.length > 0) return { other, value: children.filter(r => (r[back] ?? r.tag_id) === row.id) }
  // Nothing to go by: a link up to one row reads null, a list of children reads [].
  const looksLikeList = !own.some(col => col in row)
  return { other, value: looksLikeList ? [] : null }
}

/** Shape one row the way `select=` asks. Returns null when an !inner row is missing. */
export function shape(db, table, row, select, nested = []) {
  const out = {}
  for (const part of splitTop(select || '*')) {
    const m = /^(?:(\w+):)?(\w+)((?:!\w+)*)\((.*)\)$/s.exec(part)
    if (!m) {
      if (part === '*') { Object.assign(out, row); continue }
      const [name, col = name] = part.split('::')[0].split(':')
      out[name] = row[col] ?? null
      continue
    }
    const [, alias, target, marks, inside] = m
    const inner = marks.includes('!inner')
    const hint = marks.split('!').find(x => x && x !== 'inner' && x !== 'left')
    const found = related(db, table, row, target, alias, hint)
    const name = alias ?? target
    const mine = nested.filter(([k]) => k.startsWith(`${name}.`) || k.startsWith(`${target}.`))
      .map(([k, v]) => [k.slice(k.indexOf('.') + 1), v])
    const keep = r => mine.every(([k, v]) => k.includes('.') || matches(r[k], v))
    const deeper = r => shape(db, found.other, r, inside, mine.filter(([k]) => k.includes('.')))
    const value = Array.isArray(found.value)
      ? found.value.filter(keep).map(deeper).filter(Boolean)
      : found.value && keep(found.value) ? deeper(found.value) : null
    if (inner && (value === null || (Array.isArray(value) && value.length === 0))) return null
    out[name] = value
  }
  return out
}
