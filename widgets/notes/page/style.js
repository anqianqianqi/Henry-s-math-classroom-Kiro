/* Turns a teacher's style record (teacher-style/README.md) into what a class note needs.
   A missing part uses the plain default, so a note can always be drawn. No teacher is named here. */
(root => {
  const CN = root.ClassNoteKit = root.ClassNoteKit || {layouts: {}, blocks: {}, css: {}};
  const PLAIN = {paper: '#F4F5F7', card: '#FFFFFF', main: '#2F4B6E', accent: '#F2B544', second: '#5B6B80', ink: '#1F2630', line: '#D5DAE1', night: '#1E2A3A'};
  const MARKS = {word: ['circle', '#C2417C'], key: ['box', '#2E9E5B'], phrase: ['highlight', '#CFE0FF'], idea: ['bracket', '#F2B544']};
  // Which name in the record belongs to which card of a note.
  const NAMED = {ask: ['ask', 'question_big'], say: ['say'], cat: ['question'], spark: ['idea'], try: ['try'], check: ['check'], end: ['conclusion'], take: ['takeaway']};
  const hex = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(value || '') ? value : fallback);
  const light = color => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  const mix = (a, b, part) => `#${[1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - part) + parseInt(b.slice(i, i + 2), 16) * part).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
  /* A color as text: darkened (or lightened) only as far as it must be to be read on its ground. */
  const readable = (color, ground, least = 4.5) => {
    const to = light(ground) > 0.18 ? '#000000' : '#FFFFFF';
    for (let part = 0; part <= 1; part += 0.05) {const c = mix(color, to, part); if (ratio(c, ground) >= least) return c;}
    return to;
  };

  function fromRecord(record, layoutId, classLook) {
    const r = record || {}, layout = CN.layouts[layoutId] || CN.layouts.math;
    // A class's own four colors cover the teacher's (README, "Two memories"); the main color never changes.
    const own = classLook?.colors || {};
    const c = Object.fromEntries(Object.entries(PLAIN).map(([k, v]) => [k, hex(['paper', 'second', 'night', 'line'].includes(k) && own[k], hex(r.colors?.[k], v))]));
    const teacher = r.teacher?.name || 'Teacher', names = r.names || {};
    const cards = {};
    for (const k of layout.cards) {
      const given = (NAMED[k] || []).map(n => names[n]).find(Boolean);
      cards[k] = given || String(layout.names[k]).replace('{teacher}', teacher);
    }
    const who = job => (r.characters || []).find(x => x.job === job)?.name;
    const voices = layout.voices.map(([k, job, fallback]) => [k, who(job) || (job === 'teacher' ? teacher : fallback)]);
    const marks = Object.fromEntries(Object.entries(MARKS).map(([job, [kind, color]]) => [job, {kind: r.marks?.[job]?.kind || kind, color: hex(r.marks?.[job]?.color, color)}]));
    return {
      teacher, brand: r.teacher?.brand || teacher, cards, voices, marks, kit: r.art?.kit || 'plain',
      colors: {paper: c.paper, card: c.card, g: c.main, o: c.accent, b: c.second, ink: c.ink, line: c.line, night: c.night,
        'on-main': readable(c.card, c.main), 'on-accent': readable(c.ink, c.accent), 'on-night': readable(c.card, c.night),
        'main-text': readable(c.main, c.card), 'accent-night': readable(c.accent, c.night)},
      fonts: {title: r.fonts?.title || null, body: r.fonts?.body || null, hand: r.fonts?.hand || null},
    };
  }
  /* The style as CSS variables, for whatever element holds the page. */
  const vars = style => [
    ...Object.entries(style.colors).map(([k, v]) => `--${k}:${v}`),
    ...Object.entries(style.marks).map(([k, m]) => `--mark-${k}:${m.color}`),
    ...Object.entries(style.fonts).filter(([, v]) => v && /^[\w ]+$/.test(v)).map(([k, v]) => `--font-${k}:"${v}"`),
  ].join(';');
  Object.assign(CN, {fromRecord, vars, ratio, readable});
})(globalThis);
