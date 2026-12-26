/**
 * What the website half of a widget package may not do.
 *
 * The same part runs on the live site and offline in a teacher's Studio, where
 * there is no Next.js and no database. It gets everything it shows as props.
 */
const RULES: { breaks: RegExp; because: string }[] = [
  { breaks: /(?:from|import|require)\s*\(?\s*['"]next(?:\/[^'"]*)?['"]/, because: 'imports Next.js' },
  { breaks: /(?:from|import|require)\s*\(?\s*['"][^'"]*supabase[^'"]*['"]/i, because: 'imports database code' },
  { breaks: /(?:from|import|require)\s*\(?\s*['"](?:@|\.\.?)\/(?:[^'"]*\/)?(?:lib\/(?:net|server|actions)|app)\/[^'"]*['"]/, because: 'imports server or data code' },
  { breaks: /(?<![\w.])(?:(?:window|globalThis)\.)?fetch\s*\(|\bnew (?:XMLHttpRequest|WebSocket|EventSource)\b|\bsendBeacon\s*\(/, because: 'asks the network itself' },
]

const withoutComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

/** Why this code may not sit in widgets/<id>/web; empty when it may. */
export function brokenWidgetRules(code: string): string[] {
  const read = withoutComments(code)
  return RULES.filter(rule => rule.breaks.test(read)).map(rule => rule.because)
}
