/* Small flat pictures for a teacher who has given none, in that teacher's own colors. */
(root => {
  const CN = root.ClassNoteKit;
  const DRAWN = {
    logo: (m, a, p) => `<rect width="64" height="64" rx="14" fill="${m}"/><path d="M10 18c8-3 16-2 22 3v28c-6-5-14-6-22-3z" fill="${p}"/><path d="M54 18c-8-3-16-2-22 3v28c6-5 14-6 22-3z" fill="${a}"/>`,
    ask: (m, a, p) => `<path d="M8 10h48a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4H32L18 58V46H8a4 4 0 0 1-4-4V14a4 4 0 0 1 4-4z" fill="${m}"/><path d="M24 24c0-11 17-11 17-1 0 6-8 6-8 12" fill="none" stroke="${p}" stroke-width="5" stroke-linecap="round"/><circle cx="33" cy="41" r="3" fill="${p}"/>`,
    say: (m, a, p) => `<path d="M8 10h48a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4H32L18 58V46H8a4 4 0 0 1-4-4V14a4 4 0 0 1 4-4z" fill="${m}"/><path d="M15 22h34M15 33h22" stroke="${p}" stroke-width="5" stroke-linecap="round"/>`,
    cat: (m, a, p, s) => `<circle cx="32" cy="20" r="14" fill="${s}"/><path d="M6 60c0-16 11-24 26-24s26 8 26 24z" fill="${s}"/><path d="M47 4l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="${a}"/>`,
    spark: (m, a, p, s) => `<path d="M40 40l17 17" stroke="${s}" stroke-width="10" stroke-linecap="round"/><circle cx="26" cy="26" r="21" fill="${s}"/><circle cx="26" cy="26" r="14" fill="${a}"/>`,
    try: (m, a, p, s) => `<path d="M12 40L42 10l12 12-30 30-16 4z" fill="${a}"/><path d="M42 10l5-5c2-2 5-2 7 0l5 5c2 2 2 5 0 7l-5 5z" fill="${m}"/><path d="M8 56l4-16 12 12z" fill="${s}"/>`,
    end: (m, a, p) => `<path d="M8 6h8v44H8z" fill="${m}"/><path d="M16 8h42l-10 13 10 13H16z" fill="${a}"/><rect x="4" y="50" width="16" height="8" rx="3" fill="${m}"/>`,
    take: (m, a, p, s) => `<path d="M14 4h36a4 4 0 0 1 4 4v52L32 46 10 60V8a4 4 0 0 1 4-4z" fill="${m}"/><path d="M32 13l4 8 9 1-6 6 1 9-8-4-8 4 1-9-6-6 9-1z" fill="${a}"/>`,
  };
  DRAWN.check = DRAWN.spark;
  CN.icon = (style, k) => {
    const c = style.colors, svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${(DRAWN[k] || DRAWN.say)(c.g, c.o, c.card, c.b)}</svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  };
})(globalThis);
