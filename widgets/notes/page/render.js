/* Draws one class note. The editor, the PDFs and the website all call ClassNoteKit.render, so what the
   teacher sees is what students get. o.mode: 'edit', 'student' or 'teacher'. o.style: from fromRecord(). */
(root => {
  const CN = root.ClassNoteKit;
  const HINT = {en: 'Type here', zh: '在这里输入'};
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const full = t => t && (t.en.trim() || t.zh.trim());
  // Text with $math$ in it, drawn. A formula KaTeX cannot read is shown as typed, in red.
  const richMath = s => String(s ?? '').split(/(\$[^$]+\$)/).map(p => p.length > 2 && p[0] === '$' && p.endsWith('$') && root.katex
    ? root.katex.renderToString(p.slice(1, -1), {throwOnError: false, output: CN.mathOutput || 'html'}) : esc(p)).join('');
  const onlyMath = s => !/[A-Za-z\u3400-\u9fff]/.test(s.replace(/\$[^$]*\$/g, ''));

  function meta(cls, lang) {
    const [y, m, d] = (cls.date || '').split('-').map(Number);
    const day = !y ? '' : lang === 'zh' ? `${y}年${m}月${d}日`
      : new Date(y, m - 1, d).toLocaleDateString('en-US', {year: 'numeric', month: 'long', day: 'numeric'});
    return [cls.name, cls.number && (lang === 'zh' ? `第 ${cls.number} 课` : `Class ${cls.number}`), day].filter(Boolean).join(' · ');
  }

  function render(body, o) {
    const STYLE = o.style, CARDS = STYLE.cards, L = CN.layoutOf(body), LABELS = L.labels, rich = L.math ? richMath : esc;
    const art = k => o.art?.(k) || CN.icon(STYLE, k);
    const edit = o.mode === 'edit', both = o.lang === 'both', main = both ? 'en' : o.lang;
    const fx = (en, zh) => (main === 'zh' ? zh : en);
    const tag = l => (l === 'en' ? 'en' : 'zh-Hans');
    const say = {en: 'English', zh: '中文'};
    const chip = t => (t.old ? `${say[t.old]} needs updating <button data-a="translate">Translate</button><button data-a="keep">Keep as is</button>`
      : t.chk ? `Please check the ${say[t.chk]} <button data-a="keep">Looks right</button>` : '');
    const tx = (t, cls = '', hint = HINT, show = '') => {
      const both = o.lang === 'both' || show === 'both' || show === 'marks', marked = l => show === 'marks' && l === 'en';
      if (!edit) {
        const text = l => `<span lang="${tag(l)}">${rich(t[l].trim() ? t[l] : t[l === 'en' ? 'zh' : 'en'])}</span>`;
        return `<div class="tx ${cls}">${text(main)}</div>`;
      }
      const field = l => `<span contenteditable="plaintext-only" role="textbox" aria-label="${l === 'en' ? 'English' : 'Chinese'} text" lang="${tag(l)}" data-e="${l}" data-hint="${esc(hint[l])}"${marked(l) ? ' data-marks="1"' : ''}>${marked(l) ? CN.marks.draw(t[l], STYLE, esc) : rich(t[l])}</span>`;
      const same = L.math && both && t.en && t.en === t.zh && onlyMath(t.en);
      const c = chip(t);
      return `<div class="tx ${cls}" data-t="${t.i}">${both && !same ? field('en') + field('zh') : field(main)}<div class="chip"${c ? '' : ' hidden'}>${c}</div></div>`;
    };
    const pair = ([en, zh]) => ({en, zh});
    const small = (value, field, hint, row = '') => `<span contenteditable="plaintext-only" role="textbox" aria-label="${hint}" class="small" data-f="${field}" data-row="${row}" data-hint="${hint}">${esc(value)}</span>`;
    const jump = time => (edit && o.video && /^\d+:\d\d/.test(time || '') ? `<button class="jump" data-a="jump" data-time="${esc(time)}" title="Play this moment" aria-label="Play ${esc(time)}">▶</button>` : '');

    const card = b => {
      const shown = edit ? b.t : b.t.filter(full);
      const [en, zh] = L.fixed[b.k] || [];
      const name = zh ? fx(en || CARDS[b.k], zh.replace('{teacher}', o.style.teacher)) : CARDS[b.k];
      let inside;
      if (b.k === 'cat') {
        const q = {en: 'What did the student ask?', zh: '学生问了什么？'}, a = {en: 'Your answer', zh: '老师的回答'};
        inside = shown.map((t, i) => (i === 1 ? `<div class="ans"><b>${esc(STYLE.teacher)}:</b>${tx(t, '', a)}</div>` : tx(t, 'ln', q))).join('');
        if (edit) inside += `<p class="src">Only on your copy: ${small(b.time, 'time', '12:30')} ${jump(b.time)} ${small(b.who, 'who', 'student')}</p>`;
        else if (o.mode === 'teacher' && (b.time || b.who)) inside += `<p class="src">${esc([b.time, b.who].filter(Boolean).join(', '))}</p>`;
      } else if (b.k === 'take') inside = `<ol class="lines">${shown.map(t => `<li>${tx(t)}</li>`).join('')}</ol>`;
      else inside = shown.slice(0, 1).map(t => tx(t, 'ln')).join('') + (shown.length > 1 ? `<ol class="lines">${shown.slice(1).map(t => `<li>${tx(t)}</li>`).join('')}</ol>` : '');
      return `<div class="c ${b.k}"><img src="${art(b.k)}" alt=""><div>${edit ? `<button class="kind" data-a="kind" aria-label="${name}, change this card">${name}</button>` : `<h3>${name}</h3>`}${inside}</div></div>`;
    };
    const steps = b => {
      const hint = {en: 'A step. Put math between $ signs, like $a_n = 2n - 1$', zh: '写一步。算式放在 $ 中间，如 $a_n = 2n - 1$'};
      return `<div class="work"><h3>${fx('Step by step', '一步一步来')}</h3><ol>${(edit ? b.t : b.t.filter(full)).map((t, i) => `<li class="${t.key ? 'keystep' : ''}">${tx(t, '', hint)}${edit ? `<button class="star" data-a="star" data-n="${i}" aria-pressed="${!!t.key}" title="Key step" aria-label="Key step">★</button>` : ''}</li>`).join('')}</ol></div>`;
    };
    const drawing = b => {
      const shown = edit ? b.p : b.p.filter(p => p.blank || p.src);
      return `<div class="draw${shown.length === 1 ? ' one' : ''}">${shown.map((p, i) => {
        const picture = p.src && `<img alt="" src="${esc(o.pic(p.src, p.ink))}">`;
        const box = p.blank ? '<div class="blank"></div>'
          : edit ? `<button class="shot" data-a="pic" data-n="${i}" aria-label="${p.src ? 'Replace this picture' : 'Choose a picture'}">${picture || 'Choose a picture'}<i>${p.src ? 'Replace' : 'Choose'}</i></button>`
            : `<div class="shot">${picture}</div>`;
        return `<figure>${box}<figcaption>${tx(p.cap)}</figcaption></figure>`;
      }).join('')}</div>`;
    };
    const log = b => `<div class="log"><h3>${fx('What students answered', '学生的回答')}${edit ? ' <small>only on your copy</small>' : ''}</h3><ul>${b.r.map((r, i) => {
      const pick = LABELS[main][r.l];
      return edit
        ? `<li><span class="when">${small(r.time, 'time', '12:30', i)}${jump(r.time)}</span><div><span class="who">${small(r.who, 'who', 'student', i)}</span>${tx(r.t)}<span class="row"><select data-row="${i}" aria-label="How it went">${LABELS[main].map((x, j) => `<option value="${j}"${j === r.l ? ' selected' : ''}>${x}</option>`).join('')}</select><button class="quiet" data-a="rowdel" data-n="${i}" aria-label="Remove this answer">✕</button></span></div></li>`
        : `<li><span class="when">${esc(r.time)}</span><div>${r.who ? `<span class="who">${esc(r.who)}</span>` : ''}${tx(r.t)}<span class="tag${r.l ? ' m' : ''}">${pick}</span></div></li>`;
    }).join('')}</ul>${edit ? '<button class="quiet" data-a="rowadd">+ Student answer</button>' : ''}</div>`;

    const has = b => edit || (b.k === 'log' ? o.mode === 'teacher' && b.r.length : b.k === 'pics' ? b.p.some(p => p.blank || p.src) : CN.blocks[b.k] ? CN.blocks[b.k].has(b, full) : b.t.some(full));
    const tools = '<div class="tools"><button class="grip" data-a="grip" aria-label="Drag to move" title="Drag to move">⠿</button><button data-a="up" aria-label="Move up" title="Move up">↑</button><button data-a="down" aria-label="Move down" title="Move down">↓</button><button data-a="del" aria-label="Delete" title="Delete">✕</button></div>';
    const block = b => `<div class="bk${edit && o.sel === b.id ? ' sel' : ''}"${edit ? ` data-b="${b.id}"` : ''}>${b.k === 'pics' ? drawing(b) : b.k === 'log' ? log(b) : b.k === 'steps' ? steps(b) : CN.blocks[b.k] ? CN.blocks[b.k].draw(b, {tx, small, fx, edit, main, L, esc, full, style: STYLE}) : card(b)}${edit ? tools : ''}</div>`;
    const add = (z, n) => {
      if (!edit) return '';
      const on = o.open && o.open[0] === z && o.open[1] === n;
      const pick = (k, label, icon) => `<button data-a="new" data-k="${k}">${icon ? `<img src="${art(icon)}" alt="">` : ''}${label}</button>`;
      const noLog = z < body.z.length - 1 && !body.z[z].b.some(b => b.k === 'log');
      return `<div class="add${on ? ' on' : ''}" data-z="${z}" data-n="${n}">${on
        ? `<div class="pick">${STYLE.voices.map(([k, name]) => pick(k, name, k)).join('')}${L.blocks.filter(([k]) => k !== 'log' || noLog).map(([k, label]) => pick(k, label)).join('')}</div>`
        : '<button data-a="add" aria-label="Add a block here" title="Add a block">+</button>'}</div>`;
    };
    const part = (z, i) => {
      const last = i === body.z.length - 1, shown = z.b.filter(has);
      const head = `<h2 class="qh">${last ? '' : `<b>${fx(...L.part.map(x => x.replace('{n}', i + 1)))}</b>`}${tx(z.h, '', pair(last ? L.lastHint : L.partHint))}${edit && !last ? `<span class="parts"><button data-a="partup" data-n="${i}" aria-label="Move this ${L.thing} up" title="Move ${L.thing} up"${i ? '' : ' disabled'}>↑</button><button data-a="partdown" data-n="${i}" aria-label="Move this ${L.thing} down" title="Move ${L.thing} down"${i < body.z.length - 2 ? '' : ' disabled'}>↓</button><button data-a="partdel" data-n="${i}" aria-label="Delete this ${L.thing}" title="Delete ${L.thing}"${body.z.length > 2 ? '' : ' disabled'}>✕</button></span>` : ''}</h2>`;
      if (!edit && !shown.length) return '';
      // In print the title, the question and its drawing stay on one page.
      const lead = edit ? 0 : Math.min(shown.length, shown[1] && ['pics', 'steps', 'text'].includes(shown[1].k) ? 2 : 1);
      return `<section class="${last ? 'sum' : ''}">${edit ? head + add(i, 0) + z.b.map((b, n) => block(b) + add(i, n + 1)).join('')
        : `<div class="lead">${head}${shown.slice(0, lead).map(block).join('')}</div>${shown.slice(lead).map(block).join('')}`}</section>${edit && i === body.z.length - 2 ? `<button class="more" data-a="partadd">${L.more}</button>` : ''}`;
    };
    const line = esc(meta(body.cls, main));
    const keys = edit ? body.keys : body.keys.filter(k => full(k.h) || full(k.p));
    return `<div class="top-line"><div><h1>${tx(body.title, '', {en: 'What was this class about?', zh: '这节课讲了什么？'})}</h1>${edit ? `<button class="meta" data-a="class" title="Change class details">${line || 'Add class details'}</button>` : `<p class="meta">${line}</p>`}</div><img src="${art('logo')}" alt="${esc(STYLE.brand)}"></div>
<div class="today"${edit || full(body.today) ? '' : ' hidden'}><b>${fx(...L.today)}</b>${tx(body.today, '', {en: 'One or two sentences', zh: '一两句话'})}</div>
<div class="key"${keys.length ? '' : ' hidden'}><h2>${fx(...L.keys)}</h2><ol>${keys.map((k, i) => `<li><span class="n">${i + 1}</span>${tx(k.h, 'h', {en: 'The idea, in one short sentence', zh: '用一句话说出重点'})}${edit && body.keys.length > 1 ? `<button class="quiet" data-a="keydel" data-n="${i}" aria-label="Delete this key concept">✕</button>` : '<span></span>'}${edit || full(k.p) ? tx(k.p, 'p', {en: 'Why it matters', zh: '为什么重要'}) : ''}</li>`).join('')}</ol>${edit && body.keys.length < 3 ? '<button class="quiet" data-a="keyadd">+ Key concept</button>' : ''}</div>
${body.z.map(part).join('')}<p class="foot">${esc(STYLE.brand)}</p>`;
  }
  // A student's copy: what the class said, and who said it, stay with the teacher.
  function studentCopy(note) {
    const copy = JSON.parse(JSON.stringify(note));
    copy.body.z.forEach(z => {
      z.b = z.b.filter(b => b.k !== 'log');
      z.b.forEach(b => {delete b.time; delete b.who;});
    });
    for (const k of ['recording', 'shared']) delete copy[k];
    return copy;
  }
  const css = body => CN.layoutOf(body).css.map(name => CN.css[name]).join('\n');
  Object.assign(CN, {render, richMath, onlyMath, esc, studentCopy, cssFor: css});
})(globalThis);
