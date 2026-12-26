/* A teacher's pen marks inside a passage, typed as pairs around the words:
   ((new word))  [[key word]]  ==useful phrase==  {{main idea}}.  One mark may sit inside another. */
(root => {
  const CN = root.ClassNoteKit;
  const PAIRS = {word: ['((', '))'], key: ['[[', ']]'], phrase: ['==', '=='], idea: ['{{', '}}']};
  const FIND = /\(\((.+?)\)\)|\[\[(.+?)\]\]|==(.+?)==|\{\{(.+?)\}\}/;
  const JOBS = ['word', 'key', 'phrase', 'idea'];
  const draw = (text, style, esc) => {
    const m = FIND.exec(text);
    if (!m) return esc(text);
    const n = m.slice(1).findIndex(x => x !== undefined), job = JOBS[n];
    return `${esc(text.slice(0, m.index))}<mark data-job="${job}" class="mk ${style.marks[job].kind}" style="--mk:var(--mark-${job})">${draw(m[n + 1], style, esc)}</mark>${draw(text.slice(m.index + m[0].length), style, esc)}`;
  };
  const used = text => JOBS.filter(job => {const [a, b] = PAIRS[job], at = text.indexOf(a); return at >= 0 && text.indexOf(b, at + 2) > at;});
  const plain = text => {let now = String(text || ''), last; do {last = now; now = now.replace(FIND, (_, ...g) => g.slice(0, 4).find(x => x !== undefined));} while (now !== last); return now;};
  // The other way round, for the editor: what is on screen, back to typed marks.
  const typed = node => [...node.childNodes].map(n => (n.nodeType === 3 ? n.data : !n.dataset?.job ? typed(n) : typed(n) && PAIRS[n.dataset.job][0] + typed(n) + PAIRS[n.dataset.job][1])).join('');
  CN.marks = {typed, PAIRS, JOBS, draw, used, plain};
})(globalThis);
