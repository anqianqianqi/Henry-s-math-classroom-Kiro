/**
 * Checks a file against one of the shared shapes. Returns plain sentences,
 * empty when all is well. Covers the parts of JSON Schema the shapes use.
 */

import land from './shapes/land.schema.json'
import results from './shapes/results.schema.json'
import students from './shapes/students.schema.json'
import widget from './shapes/widget.schema.json'
import work from './shapes/work.schema.json'

const SHAPES = { land, results, students, widget, work }
export type ShapeName = keyof typeof SHAPES

type Rule = Record<string, any>

function kindOf(value: unknown): string {
  if (value === null) return 'null'
  return Array.isArray(value) ? 'array' : typeof value
}

function walk(value: any, given: Rule, defs: Rule, at: string): string[] {
  const rule: Rule = given.$ref ? defs[given.$ref.split('/').pop()] : given
  if (rule.enum && !rule.enum.includes(value)) return [`${at} must be one of ${rule.enum.join(', ')}`]
  const kind = kindOf(value)
  if (rule.type && ![rule.type].flat().includes(kind)) return [`${at} must be ${[rule.type].flat().join(' or ')}`]

  const found: string[] = []
  if (kind === 'string') {
    if (value.length < (rule.minLength ?? 0)) found.push(`${at} is empty`)
    if (rule.pattern && !new RegExp(rule.pattern).test(value)) found.push(`${at} is in the wrong form`)
  }
  if (kind === 'number' && value < (rule.minimum ?? value)) found.push(`${at} is too small`)
  if (kind === 'array' && rule.items) {
    value.forEach((item: unknown, i: number) => found.push(...walk(item, rule.items, defs, `${at}[${i}]`)))
  }
  if (kind === 'object') {
    const known: Rule = rule.properties ?? {}
    for (const key of rule.required ?? []) if (!Object.hasOwn(value, key)) found.push(`${at}.${key} is missing`)
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(known, key)) found.push(...walk(item, known[key], defs, `${at}.${key}`))
      else if (rule.additionalProperties === false) found.push(`${at}.${key} is not part of the shape`)
      else if (kindOf(rule.additionalProperties) === 'object') found.push(...walk(item, rule.additionalProperties, defs, `${at}.${key}`))
    }
  }
  return found
}

export function checkShape(name: ShapeName, value: unknown): string[] {
  const shape: Rule = SHAPES[name]
  return walk(value, shape, shape.$defs, name)
}
