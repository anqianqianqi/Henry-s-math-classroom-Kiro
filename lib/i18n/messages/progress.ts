/** The Progress page (/progress): a student's own, and the teacher's class view. */

export const progress = {
  'progress.title': { en: 'My progress', zh: '我的进度' },
  'progress.titleFor': { en: 'Progress: {name}', zh: '{name} 的进度' },

  // ── This week / all time ─────────────────────────────────
  'progress.thisWeek': { en: 'This week', zh: '本周' },
  'progress.allTime': { en: 'All time', zh: '全部' },
  'progress.handedIn': { en: '{done} of {set} handed in', zh: '已交 {done}/{set}' },
  'progress.fullMarks': { en: '{count} with full marks', zh: '{count} 道满分' },
  'progress.weekNone': { en: 'Nothing set yet this week', zh: '本周还没有布置题目' },
  'progress.avgScore': { en: '{pct}% average', zh: '平均 {pct}%' },
  'progress.avgNone': { en: 'Nothing marked yet', zh: '还没有批改' },

  // ── Trend ────────────────────────────────────────────────
  'progress.trendTitle': { en: 'Score by week', zh: '每周得分' },
  'progress.trendHint': {
    en: 'Average mark of the work marked each week, over the last 10 weeks. The bars show how much was handed in.',
    zh: '最近 10 周，每周已批改题目的平均分。柱子表示交了多少。',
  },
  'progress.trendNoData': { en: 'No marked work in the last 10 weeks yet.', zh: '最近 10 周还没有已批改的题目。' },
  'progress.trendPoint': {
    en: 'Week of {date}: {pct}% average, {done} of {set} handed in',
    zh: '{date} 这一周：平均 {pct}%，已交 {done}/{set}',
  },
  'progress.trendPointNoMark': {
    en: 'Week of {date}: nothing marked, {done} of {set} handed in',
    zh: '{date} 这一周：没有已批改的题，已交 {done}/{set}',
  },

  // ── Topics ───────────────────────────────────────────────
  'progress.topicsTitle': { en: 'Topics', zh: '主题' },
  'progress.topicsHint': { en: 'Your level in each topic, from the problems you have handed in.', zh: '根据你交的题目，每个主题的水平。' },
  'progress.masteryNew': { en: 'Not started', zh: '未开始' },
  'progress.masteryPractising': { en: 'Practising', zh: '练习中' },
  'progress.masteryGettingThere': { en: 'Getting there', zh: '快掌握了' },
  'progress.masterySecure': { en: 'Secure', zh: '已掌握' },
  'progress.topicDetail': { en: '{done}/{assigned} done · {pct}% average', zh: '完成 {done}/{assigned} · 平均 {pct}%' },
  'progress.topicDetailNoMark': { en: '{done}/{assigned} done', zh: '完成 {done}/{assigned}' },
  'progress.legend': {
    en: '🌱 under 65% · 🌿 65–84% · 🌳 85% or more on at least 3 marked problems',
    zh: '🌱 低于 65% · 🌿 65–84% · 🌳 至少 3 道已批改题目平均 85% 以上',
  },
  'progress.noTopics': { en: 'No topics yet. They appear once your problems have topic tags.', zh: '还没有主题。题目加上主题标签后会显示在这里。' },
  'progress.tipFocus': { en: 'Try next: practise {topic}, your lowest topic right now.', zh: '下一步：多练练「{topic}」，它是你目前最弱的主题。' },
  'progress.tipAllSecure': { en: 'Every topic you have tried is secure. Great work!', zh: '你做过的主题都已掌握，太棒了！' },

  // ── To fix ───────────────────────────────────────────────
  'progress.toFixTitle': { en: 'To fix', zh: '待订正' },
  'progress.toFixHint': { en: 'Marked below full marks. Read the comment and try again.', zh: '没有拿满分的题，看评语再改一改。' },
  'progress.toFixNone': { en: 'Nothing to fix. Nice!', zh: '没有要订正的题，真棒！' },
  'progress.toFixMore': { en: '+{count} more', zh: '还有 {count} 道' },
  'progress.open': { en: 'Open', zh: '打开' },

  // ── Class view (teachers) ────────────────────────────────
  'progress.classTitle': { en: 'Class progress', zh: '班级进度' },
  'progress.classHint': { en: 'Last {weeks} weeks. Students who need a look come first.', zh: '最近 {weeks} 周，需要关注的学生排在前面。' },
  'progress.classPick': { en: 'Class', zh: '班级' },
  'progress.colStudent': { en: 'Student', zh: '学生' },
  'progress.colWeek': { en: 'This week', zh: '本周' },
  'progress.colMissing': { en: 'Not handed in', zh: '未交' },
  'progress.colAvg': { en: 'Average', zh: '平均分' },
  'progress.colWeak': { en: 'Weak topics', zh: '薄弱主题' },
  'progress.noStudents': { en: 'No students in this class yet.', zh: '这个班级还没有学生。' },
  'progress.noClasses': { en: 'You have no classes yet.', zh: '你还没有班级。' },
  'progress.seeAll': { en: 'See full progress', zh: '查看完整进度' },
  'progress.loadFailed': { en: 'Could not load this class.', zh: '无法加载这个班级。' },
} as const
