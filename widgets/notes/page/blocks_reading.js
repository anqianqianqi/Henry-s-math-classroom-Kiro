/* The blocks a reading lesson adds: a marked passage, new words, who/what/how/why, side by side.
   Each has draw(block, tools) and has(block, full). The words being learned always stay in English;
   the Chinese page adds the Chinese under them. */
(root => {
  const CN = root.ClassNoteKit, B = CN.blocks, M = CN.marks;
  const pair = ([en, zh]) => ({en, zh});
  const under = (t, cls, x) => (x.main === 'zh' && t.zh.trim() ? `<span class="${cls}" lang="zh-Hans">${x.esc(t.zh)}</span>` : '');
  const plus = (label, more = '') => `<button class="quiet" data-a="rowadd"${more}>${label}</button>`;
  const minus = (i, label) => `<button class="quiet" data-a="rowdel" data-n="${i}" aria-label="${label}">✕</button>`;

  B.text = {
    has: (b, full) => b.t.some(full),
    draw(b, x) {
      if (x.edit) {
        const tools = M.JOBS.map(job => `<button data-a="mark" data-job="${job}">${x.L.marks[job][0]}</button>`).join('');
        return `<div class="read"><div class="pens"><span>Select words, then mark them:</span>${tools}<button data-a="unmark">no mark</button></div>${b.t.map(t => x.tx(t, 'line', {en: 'A sentence or two from the page', zh: '中文意思'}, 'marks')).join('')}</div>`;
      }
      const shown = b.t.filter(x.full), used = M.JOBS.filter(job => shown.some(t => M.used(t.en).includes(job)));
      return `<div class="read">${shown.map(t => `<p class="line"><span lang="en">${M.draw(t.en, x.style, x.esc)}</span>${under(t, 'zh', x)}</p>`).join('')}${used.length ? `<p class="legend">${used.map(job => `<span><mark class="mk ${x.style.marks[job].kind}" style="--mk:var(--mark-${job})">${x.fx(...x.L.marks[job])}</mark></span>`).join('')}</p>` : ''}</div>`;
    },
  };

  B.words = {
    has: b => b.r.some(r => r.w.trim()),
    draw(b, x) {
      const W = x.L.words, rows = x.edit ? b.r : b.r.filter(r => r.w.trim());
      const one = (r, i) => (x.edit
        ? `<li><p class="w">${x.small(r.w, 'w', 'word', i)}${minus(i, 'Remove this word')}</p><p class="how">${x.small(r.pos, 'pos', 'noun, verb…', i)} ${x.small(r.say, 'say', 'how to SAY it', i)}</p>${x.tx(r.m, 'm', {en: 'What it means', zh: '中文意思'}, 'both')}${x.tx(r.s, 's', {en: 'Its sentence on the page', zh: '这句话的中文'}, 'marks')}</li>`
        : `<li><p class="w" lang="en">${x.esc(r.w)}</p>${r.pos || r.say ? `<p class="how" lang="en">${r.pos ? `<i>${x.esc(r.pos)}</i>` : ''}${r.say ? `<span>${x.esc(r.say)}</span>` : ''}</p>` : ''}${r.m.en || r.m.zh ? `<p class="m"><span lang="en">${x.esc(r.m.en)}</span>${under(r.m, 'zh', x)}</p>` : ''}${r.s.en.trim() ? `<p class="s"><span lang="en">${M.draw(r.s.en, x.style, x.esc)}</span>${under(r.s, 'zh', x)}</p>` : ''}</li>`);
      return `<div class="words"><h3>${x.fx(...W.title)}</h3><ul>${rows.map(one).join('')}</ul>${x.edit ? plus('+ Word') : ''}</div>`;
    },
  };

  B.four = {
    has: (b, full) => b.t.some(full),
    draw: (b, x) => `<dl class="four">${b.t.map((t, i) => (x.edit || x.full(t) ? `<div><dt>${x.fx(...x.L.words.four[i])}</dt><dd>${x.tx(t, '', pair(['Answer from the page', '从原文找答案']))}</dd></div>` : '')).join('')}</dl>`,
  };

  B.compare = {
    has: (b, full) => b.r.some(r => r.c.some(full)),
    draw(b, x) {
      const rows = x.edit ? b.r : b.r.filter(r => r.c.some(x.full));
      const tools = x.edit ? `<p>${plus('+ Row')}${b.h.length < 3 ? '<button class="quiet" data-a="coladd">+ Column</button>' : ''}${b.h.length > 2 ? '<button class="quiet" data-a="coldel">− Column</button>' : ''}</p>` : '';
      return `<div class="compare"><table><thead><tr>${b.h.map(t => `<th scope="col">${x.tx(t, '', pair(['Name', '名称']))}</th>`).join('')}${x.edit ? '<td></td>' : ''}</tr></thead><tbody>${rows.map((r, i) => `<tr>${r.c.map(t => `<td>${x.tx(t, '', pair(['…', '…']))}</td>`).join('')}${x.edit ? `<td class="x">${minus(i, 'Remove this row')}</td>` : ''}</tr>`).join('')}</tbody></table>${tools}</div>`;
    },
  };
})(globalThis);
