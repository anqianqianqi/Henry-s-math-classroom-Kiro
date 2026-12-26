/* The layouts a class note can have. A layout says which cards and blocks it offers, what its fixed
   words are in both languages, and what an empty note starts with. A teacher sees one widget with a
   layout to pick, never two widgets. */
(root => {
  const CN = root.ClassNoteKit = root.ClassNoteKit || {layouts: {}, blocks: {}, css: {}};
  const space = () => ({blank: true, cap: {en: 'Draw it yourself', zh: '自己画一画'}});
  CN.layouts.math = {
    id: 'math', name: ['Math lesson', '数学课'], math: true, css: ['base'],
    cards: ['ask', 'say', 'cat', 'spark', 'try', 'check', 'end', 'take'],
    names: {ask: '{teacher} asks', say: '{teacher} says', cat: 'A student asks', spark: 'Spark Idea', try: 'Try It', check: 'Logic Check', end: 'Conclusion', take: 'Key Takeaway'},
    fixed: {end: ['Conclusion', '结论']},
    voices: [['say', 'teacher'], ['cat', 'student', 'A student'], ['check', 'checker', 'Checker']],
    blocks: [['pic', 'Picture'], ['steps', 'Steps'], ['blank', 'Drawing space'], ['log', 'Student answers']],
    part: ['Question {n}.', '问题 {n}：'], partHint: ['Name this question', '给这道题起个名字'], more: '+ Question', thing: 'question',
    today: ['Today we discovered', '今天我们一起发现'], keys: ['Key concepts', '重点'], lastHint: ['What to remember', '重点整理'],
    labels: {
      en: ['Right, no hint', 'Right after help', 'Good idea, does not work', 'Needed help', 'Please check'],
      zh: ['答对，没有提示', '提示后答对', '想法好，但行不通', '需要帮助', '请核对'],
    },
    newPart: () => [{k: 'ask', t: [{}]}, {k: 'pics', p: [{src: null, cap: {en: 'The question', zh: '原题'}}, space()]}, {k: 'spark', t: [{}]}, {k: 'end', t: [{}]}],
  };
  CN.layouts.reading = {
    id: 'reading', name: ['Reading lesson', '阅读课'], math: false, css: ['base', 'reading'],
    cards: ['ask', 'say', 'cat', 'spark', 'try', 'end', 'take'],
    names: {ask: '{teacher} asks', say: '{teacher} says', cat: 'A student asks', spark: 'Clue', try: 'Your turn', end: 'Main idea', take: 'Remember'},
    // No English here: the teacher's own name for the card is used.
    fixed: {ask: ['', '{teacher} 提问'], say: ['', '{teacher} 说'], cat: ['', '有同学问'], spark: ['Clue', '线索'], try: ['Your turn', '轮到你'], end: ['Main idea', '主要意思'], take: ['Remember', '记住']},
    voices: [['say', 'teacher'], ['cat', 'student', 'A student'], ['spark', 'none', 'Clue']],
    blocks: [['text', 'Passage'], ['words', 'New words'], ['four', 'Who, what, how, why'], ['compare', 'Side by side'], ['pic', 'Picture'], ['blank', 'Drawing space'], ['log', 'Student answers']],
    part: ['Part {n}.', '第 {n} 部分：'], partHint: ['Name this part of the lesson', '给这一部分起个名字'], more: '+ Part', thing: 'part',
    today: ['Today we read', '今天我们读了'], keys: ['Big ideas', '大意'], lastHint: ['Before the next class', '下节课之前'],
    labels: {
      en: ['Answered alone', 'Answered with help', 'Answered in Chinese', 'No answer yet', 'Please check'],
      zh: ['自己答出', '提示后答出', '用中文回答', '还没答出', '请核对'],
    },
    marks: {word: ['new word', '生词'], key: ['key word', '关键词'], phrase: ['useful phrase', '好词组'], idea: ['main idea', '主要意思']},
    words: {title: ['New words', '生词'], line: ['On the page', '原文'], four: [['Who', '谁'], ['What', '做什么'], ['How', '怎么做'], ['Why', '为什么']]},
    newPart: () => [{k: 'text', t: [{}]}, {k: 'ask', t: [{}]}, {k: 'words', r: [{}]}, {k: 'end', t: [{}]}],
  };
  CN.layoutOf = body => CN.layouts[body?.layout] || CN.layouts.math;
})(globalThis);
