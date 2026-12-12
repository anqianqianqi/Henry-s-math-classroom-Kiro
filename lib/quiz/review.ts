// lib/quiz/review.ts
// Quiz review rules (plan Phase 13): compare a quiz with its contest blueprint.
// Same rules as Problem Studio's resources/problem_organizer/quiz_review.js, so
// both give the same advice; keep the two in step. Blueprint: ./blueprints.json
// (also identical to the Studio's quiz_blueprints.json).

export type Family = 'arith' | 'alg' | 'geo' | 'nt' | 'cp'
export interface ReviewItem { key: string; name?: string; level: number | null; families: string[] }
export interface TrendPaper { test: string; year: number; paper: string; counts: Record<string, number>; source?: string; total?: number }
export interface Blueprint {
  levelNames: Record<string, string>
  families: { id: string; name: string }[]
  topicFamily: Record<string, string>
  tests: Record<string, { name: string; count: number; ranges: Record<string, [number, number]>; levels: [number, number, number][] }>
  published: TrendPaper[]
}
type Spec = Blueprint['tests'][string]

export const TESTS = ['AMC8', 'AMC10', 'AMC12', 'AIME'] as const
export type TestId = typeof TESTS[number]

// Which blueprint a website template means, from its name/badge and size.
export function testForTemplate(template: { name?: string; badge?: string; problemCount?: number } | null | undefined): TestId | null {
  const text = `${template?.name || ''} ${template?.badge || ''}`.toUpperCase().replace(/\s+/g, '');
  if (text.includes('AIME') || template?.problemCount === 15) return 'AIME';
  if (/AMC8(?!\d)/.test(text)) return 'AMC8';
  if (text.includes('AMC12') && !text.includes('10')) return 'AMC12';
  if (text.includes('10')) return 'AMC10';
  if (text.includes('12')) return 'AMC12';
  return null;
}

// Blueprint position for quiz position p (1-based) when the quiz has n problems.
export function blueprintPosition(p: number, n: number, count: number): number {
  if (n === count) return p;
  return Math.min(count, Math.max(1, Math.round(((p - 0.5) * count) / n + 0.5)));
}

export function levelAt(spec: Spec, position: number): number {
  for (const [first, last, level] of spec.levels) if (position >= first && position <= last) return level;
  return spec.levels[spec.levels.length - 1][2];
}

export function targetLevels(spec: Spec, n: number): number[] {
  return Array.from({length: n}, (_, i) => levelAt(spec, blueprintPosition(i + 1, n, spec.count)));
}

// Topic ranges scaled to the quiz's length.
export function scaledRanges(spec: Spec, n: number): Record<string, [number, number]> {
  const r = n / spec.count;
  const out: Record<string, [number, number]> = {}
  for (const [fam, [min, max]] of Object.entries(spec.ranges)) out[fam] = [Math.floor(min * r), Math.ceil(max * r)];
  return out;
}

const mainFamily = (item: { families?: string[] }) => item.families?.[0] || null

// Sort by level (unknown levels sit at their position's target), then spread topics so
// no three problems in a row share a main family when a different order of equal levels avoids it.
export function suggestOrder(items: ReviewItem[], targets: number[]): string[] {
  const keyed = items.map((item, i) => ({item, i, level: item.level ?? targets[i]}));
  keyed.sort((a, b) => a.level - b.level || a.i - b.i);
  const out: { item: ReviewItem; i: number; level: number }[] = []
  let start = 0
  while (start < keyed.length) {
    let end = start;
    while (end < keyed.length && keyed[end].level === keyed[start].level) end++;
    const pool = keyed.slice(start, end);
    while (pool.length) {
      const [a, b] = [out[out.length - 1], out[out.length - 2]];
      const run = a && b && mainFamily(a.item) && mainFamily(a.item) === mainFamily(b.item) ? mainFamily(a.item) : null;
      let pick = run ? pool.findIndex(k => mainFamily(k.item) !== run) : 0;
      if (pick < 0) pick = 0;
      out.push(pool.splice(pick, 1)[0]);
    }
    start = end;
  }
  return out.map(k => k.item.key);
}

// Problems placed before one that is two or more levels easier.
export function orderFlags(items: ReviewItem[]) {
  const flags: { at: number; level: number; easierAt: number; easierLevel: number }[] = []
  for (let i = 0; i < items.length; i++) {
    if (items[i].level == null) continue;
    let worst: { at: number; level: number } | null = null
    for (let j = i + 1; j < items.length; j++) {
      if (items[j].level == null) continue;
      if (items[i].level! - items[j].level! >= 2 && (!worst || items[j].level! < worst.level)) worst = {at: j, level: items[j].level!}
    }
    if (worst) flags.push({at: i, level: items[i].level!, easierAt: worst.at, easierLevel: worst.level})
  }
  return flags;
}

function candidates(library: ReviewItem[], inQuiz: Set<string>, fam: string | null, level: number, count = 3): ReviewItem[] {
  return library
    .filter(c => !inQuiz.has(c.key) && c.level != null && mainFamily(c) === fam)
    .sort((a, b) => Math.abs(a.level! - level) - Math.abs(b.level! - level) || String(a.name).localeCompare(String(b.name)))
    .filter(c => Math.abs(c.level! - level) <= 1)
    .slice(0, count);
}

// Position bands of the blueprint, mapped onto this quiz.
export function bands(spec: Spec, n: number) {
  const targets = targetLevels(spec, n)
  const out: { first: number; last: number; target: number }[] = []
  targets.forEach((level, i) => {
    const last = out[out.length - 1];
    if (last && last.target === level) last.last = i + 1;
    else out.push({first: i + 1, last: i + 1, target: level});
  });
  return out;
}

/**
 * The whole review. `library` is every problem with a known record (for Add / Swap ideas).
 * Returns {test, targets, strip, order, topics, ease, unknown, issues}.
 */
export function reviewQuiz({blueprint, test, items, library = []}: { blueprint: Blueprint; test: string; items: ReviewItem[]; library?: ReviewItem[] }): any {
  const spec = blueprint.tests[test];
  const n = items.length;
  if (!spec || !n) return {test, targets: [], strip: [], order: {flags: [], suggested: [], changed: false}, topics: [], ease: [], unknown: 0, issues: 0};
  const targets = targetLevels(spec, n);
  const inQuiz = new Set(items.map(i => i.key));

  const strip = items.map((item, i) => ({key: item.key, position: i + 1, level: item.level, target: targets[i],
    over: item.level != null && item.level - targets[i] >= 2, under: item.level != null && targets[i] - item.level >= 2}));

  const flags = orderFlags(items);
  const suggested = suggestOrder(items, targets);
  const changed = suggested.some((key, i) => key !== items[i].key);
  const order = {flags, suggested, changed: changed && flags.length > 0};

  const ranges = scaledRanges(spec, n);
  const counts: Record<string, number> = {}
  for (const item of items) {const f = mainFamily(item); if (f) counts[f] = (counts[f] || 0) + 1;}
  const middle = targets[Math.floor(n / 2)];
  const topics = blueprint.families.map(({id, name}) => {
    const [min, max] = ranges[id] || [0, n];
    const have = counts[id] || 0;
    const status = have < min ? 'missing' : have > max ? 'over' : 'ok';
    return {family: id, name, have, min, max, status,
      ideas: status === 'missing' ? candidates(library, inQuiz, id, middle) : []};
  });

  const ease: any[] = []
  for (const band of bands(spec, n)) {
    const inBand = items.slice(band.first - 1, band.last).map((item, k) => ({item, position: band.first + k})).filter(x => x.item.level != null);
    if (!inBand.length) continue;
    const avg = inBand.reduce((s, x) => s + x.item.level!, 0) / inBand.length
    if (avg - band.target < 1 && !inBand.some(x => x.item.level! - band.target >= 2)) continue
    const hardest = inBand.reduce((a, b) => (b.item.level! > a.item.level! ? b : a))
    ease.push({first: band.first, last: band.last, target: band.target, average: Math.round(avg * 10) / 10,
      hardest: {key: hardest.item.key, name: hardest.item.name, level: hardest.item.level, position: hardest.position},
      swaps: candidates(library, inQuiz, mainFamily(hardest.item), band.target).filter(c => c.level! <= band.target)})
  }

  const unknown = items.filter(i => i.level == null).length;
  const issues = (order.changed ? 1 : 0) + topics.filter(t => t.status !== 'ok').length + ease.length;
  return {test, targets, strip, order, topics, ease, unknown, issues};
}

/**
 * Short- and long-term topic trends for one test from trend papers
 * ({test, year, paper, counts, total, source}). Averages are per paper, scaled to
 * the test's length, so a paper with a few untagged problems still compares fairly.
 */
export function trendSummary({blueprint, test, papers, quizItems = [], shortYears = 3, longYears = 10}: { blueprint: Blueprint; test: string; papers: TrendPaper[]; quizItems?: ReviewItem[]; shortYears?: number; longYears?: number }): any {
  const spec = blueprint.tests[test];
  const rows = (papers || []).filter(p => p.test === test).sort((a, b) => b.year - a.year || String(a.paper).localeCompare(String(b.paper)));
  if (!spec || !rows.length) return {years: [], short: null, long: null, families: [], papers: rows};
  const newest = rows[0].year;
  const avg = (subset: TrendPaper[]) => {
    if (!subset.length) return null
    const out: Record<string, number> = {}
    for (const {id} of blueprint.families) {
      out[id] = subset.reduce((s, p) => {
        const tagged = Object.values(p.counts || {}).reduce((a, b) => a + b, 0) || 1;
        return s + ((p.counts?.[id] || 0) * spec.count) / tagged;
      }, 0) / subset.length;
    }
    return out;
  };
  const shortSet = rows.filter(p => p.year > newest - shortYears);
  const longSet = rows.filter(p => p.year > newest - longYears);
  const short = avg(shortSet);
  const long = avg(longSet);
  const quiz: Record<string, number> = {}
  for (const item of quizItems) {const f = mainFamily(item); if (f) quiz[f] = (quiz[f] || 0) + 1;}
  const scale = quizItems.length ? spec.count / quizItems.length : 1;
  const families = blueprint.families.map(({id, name}) => {
    const s = short?.[id] ?? 0;
    const l = long?.[id] ?? 0;
    const shift = shortSet.length && longSet.length > shortSet.length ? s - l : 0;
    return {family: id, name, short: Math.round(s * 10) / 10, long: Math.round(l * 10) / 10,
      trend: shift >= 1 ? 'up' : shift <= -1 ? 'down' : 'flat',
      quiz: Math.round((quiz[id] || 0) * scale * 10) / 10};
  });
  return {years: [...new Set(rows.map(r => r.year))], shortPapers: shortSet.length, longPapers: longSet.length,
    shortFrom: newest - shortYears + 1, longFrom: Math.min(...longSet.map(p => p.year)), newest, families, papers: rows};
}
