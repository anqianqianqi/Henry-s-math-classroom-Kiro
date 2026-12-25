/** Dashboard tiles and stat labels. Edit the `zh` values to change wording. */

export const dashboard = {
  'dash.mathClass': { en: 'Math Class', zh: '数学课堂' },
  'dash.classroomTitle': { en: "Henry's Math Classroom", zh: 'Henry 数学课堂' },
  'dash.totalScore': { en: 'Total Score', zh: '总积分' },
  'dash.shopBalance': { en: 'Shop Balance', zh: '商店余额' },
  'dash.explore': { en: 'Explore', zh: '浏览' },
  'dash.manage': { en: 'Manage', zh: '管理' },
  'dash.userRoles': { en: 'User Roles', zh: '用户角色' },

  'dash.userHistory': { en: 'User History', zh: '用户记录' },
  'dash.tags': { en: 'Tags', zh: '标签' },
  'dash.scheduler': { en: 'Scheduler', zh: '排课' },
  'dash.challengeBank': { en: 'Challenge Bank', zh: '题库' },
  'dash.students': { en: 'Students', zh: '学生' },
  'dash.history': { en: 'History', zh: '记录' },
  'dash.grade': { en: 'Grade', zh: '批改' },
  'dash.homework': { en: 'Homework', zh: '作业' },
  'dash.qanda': { en: 'Q&A', zh: '问答' },
  'dash.joinRequests': {
    en: 'Students are waiting to join your classes',
    zh: '有学生正在等待加入您的班级',
  },

  // ── The welcome card ─────────────────────────────────────
  // The greeting is one key with the name inside it, not "Welcome back, " + name:
  // Chinese puts the name first and needs no comma, which a join in JSX cannot do.
  'dash.welcomeBack': { en: 'Welcome back, {name}!', zh: '{name}，欢迎回来！' },
  'dash.welcomeStudent': { en: "Let's have fun with math today! 🎉", zh: '今天也一起快乐学数学吧！🎉' },
  'dash.welcomeTeacher': { en: "Let's inspire some students today! 👨‍🏫", zh: '今天也来启发学生吧！👨‍🏫' },
  'dash.today': { en: 'Today', zh: '今天' },
  // Heads the left column. Deliberately not "Today": the list is topped up with
  // recent problems whenever today has few, and each entry carries its own date.
  'dash.yourProblems': { en: 'Your problems', zh: '你的题目' },
  'dash.done': { en: 'Done', zh: '已完成' },
  'dash.newComment': { en: 'New comment', zh: '新评论' },
  'dash.noChallengeToday': { en: 'No challenge today', zh: '今天没有挑战题' },
  'dash.createOne': { en: 'Create one →', zh: '创建一个 →' },
  'dash.showLess': { en: 'Show less', zh: '收起' },
  'dash.showMore': { en: '+{count} more', zh: '还有 {count} 个' },

  // ── The month calendar ───────────────────────────────────
  'dash.calendar': { en: 'Calendar', zh: '日历' },
  'dash.prevMonth': { en: 'Previous month', zh: '上个月' },
  'dash.nextMonth': { en: 'Next month', zh: '下个月' },
  // The heading reads "August 2026" / "2026年8月" — different order, so the
  // whole thing is one key rather than a month and a year joined in JSX.
  'dash.monthYear': { en: '{month} {year}', zh: '{year}年{month}' },
  'dash.keyProblem': { en: 'problem', zh: '题目' },
  'dash.keySubmitted': { en: 'submitted', zh: '已提交' },

  // ── Where a student stands on a problem ──────────────────
  // Parenthesised in both languages because it sits under the title as an
  // aside, not as a heading of its own.
  'dash.statusTodo': { en: '(not started)', zh: '（未开始）' },
  'dash.statusUngraded': { en: '(submitted / not graded)', zh: '（已提交 / 待批改）' },
  'dash.statusDone': { en: '(done!)', zh: '（完成！）' },
  'dash.statusPartial': { en: '(check comment)', zh: '（请看评语）' },
  // A problem set for a date that has not arrived. The title is withheld, not
  // the fact — see the note in MonthCalendar.
  'dash.statusLocked': { en: 'Not open yet', zh: '尚未开放' },

  // ── The key under the calendar ───────────────────────────
  // A cell is 124px, which is not enough for a title AND its standing, so the
  // cell carries an icon and the words live here. That makes this key the only
  // place the meaning is written down — hence its own heading, and bold.
  'dash.keyHeading': { en: 'What the marks mean', zh: '符号说明' },
  // First in the key because it is first in the order of doing: the one state
  // that asks something of the student.
  'dash.keyTodo': { en: 'not started — have a go', zh: '还没开始 — 来做做看' },
  'dash.keyUngraded': { en: 'handed in, not marked yet', zh: '已交，待批改' },
  'dash.keyDone': { en: 'full marks — done!', zh: '满分 — 完成！' },
  'dash.keyPartial': { en: 'read the comment', zh: '请看评语' },
  'dash.keyLocked': { en: 'not open yet', zh: '尚未开放' },
  'dash.keyNextClass': { en: 'next class', zh: '下节课' },
  'dash.calendarStudentHint': {
    en: 'Only what is assigned to you.',
    zh: '仅显示分配给你的内容。',
  },
  'dash.calendarTeacherHint': {
    en: 'Every class running that day.',
    zh: '当天上课的所有班级。',
  },
  'dash.cancelledClass': { en: 'cancelled', zh: '已取消' },
  // Both halves in one key: English reads "Times shown in EDT (New York)" and
  // Chinese puts the place first. A join in JSX would fix one order for both.
  'dash.timesShownIn': {
    en: 'Times shown in {zone} · {place}',
    zh: '时间以 {place}（{zone}）显示',
  },

  // ── The palette picker ───────────────────────────────────
  'dash.paletteLabel': { en: 'Card colour', zh: '卡片配色' },
  'dash.paletteMeadow': { en: 'Meadow', zh: '草原' },
  'dash.paletteSky': { en: 'Sky', zh: '晴空' },
  'dash.paletteDusk': { en: 'Dusk', zh: '黄昏' },
  'dash.paletteSea': { en: 'Sea', zh: '浅海' },
  'dash.paletteRose': { en: 'Ash rose', zh: '灰玫瑰' },

  // ── Do next (student home) ───────────────────────────────
  'dash.doNext': { en: 'Do next', zh: '接下来做' },
  'dash.doNextHint': {
    en: 'Work from the top: fix marked work first, then today, then anything you missed.',
    zh: '从上往下做：先改被扣分的题，再做今天的题，最后补做漏掉的题。',
  },
  'dash.todoFix': { en: 'Fix', zh: '订正' },
  'dash.todoFixMark': { en: 'Got {points}/{max} · read the comment', zh: '得分 {points}/{max} · 看评语' },
  'dash.todoToday': { en: 'Today', zh: '今天' },
  'dash.todoLate': { en: 'Missed', zh: '漏做' },
  'dash.todoLateDate': { en: 'Set {date}', zh: '{date} 布置' },
  'dash.todoStart': { en: 'Start', zh: '开始' },
  'dash.todoOpen': { en: 'Open', zh: '打开' },
  'dash.todoBubbles': { en: '{count} of your questions waiting for answers', zh: '你有 {count} 个问题在等回答' },
  'dash.todoAllDone': { en: 'All caught up!', zh: '全部完成了！' },
  'dash.todoAllDoneHint': { en: 'Nothing due. Try an extra problem or help someone in the Bubble Room.', zh: '没有要交的题。可以多做一道题，或者去泡泡问答室帮帮同学。' },
  'dash.todoAllDoneHintNoAsk': { en: 'Nothing due. Try an extra problem.', zh: '没有要交的题。可以多做一道题。' },
  'dash.todoRead': { en: 'Read', zh: '查看' },
  'dash.nextUp': { en: 'Next up', zh: '下一个' },
  'dash.weekProgress': { en: 'This week: {done} of {set} handed in', zh: '本周：已交 {done}/{set}' },
  'dash.weekNone': { en: 'Nothing set yet this week', zh: '本周还没有布置题目' },
  'dash.streak': { en: '🔥 {days}-day streak', zh: '🔥 连续 {days} 天' },
  'dash.showMonth': { en: 'Month', zh: '月视图' },
  'dash.showWeek': { en: 'This week', zh: '本周' },
  'dash.teacherSays': { en: 'Teacher: “{note}”', zh: '老师：“{note}”' },
  'dash.caughtUp': { en: '🎉 All caught up for today. Great work!', zh: '🎉 今天的题都交完了，真棒！' },
  'dash.petCheer': { en: 'Yay, all done! ♪', zh: '耶，都做完啦！♪' },
  'dash.todoPractice': { en: 'More problems', zh: '更多题目' },

  // ── Card sections and what each card is for ──────────────
  'dash.sectionLearn': { en: 'Learn', zh: '学习' },
  'dash.sectionProgress': { en: 'My progress', zh: '我的进度' },
  'dash.studyCurveHint': { en: 'How you are doing in each topic. Tap a topic to see its problems.', zh: '你在每个主题上的表现，点一个主题查看它的题目。' },
  'dash.sectionRewards': { en: 'Rewards & pet', zh: '奖励和宠物' },
  'dash.purposeChallenges': { en: 'Every problem your teacher has set you, and mock tests', zh: '老师布置给你的所有题目和模拟测试' },
  'dash.purposeChallengesNoQuizzes': { en: 'Every problem your teacher has set you', zh: '老师布置给你的所有题目' },
  'dash.purposeClasses': { en: 'Your classes, materials and homework', zh: '你的班级、资料和作业' },
  'dash.purposeExplore': { en: 'Find and join more classes', zh: '查找并加入更多班级' },
  'dash.purposeBubble': { en: 'Ask a question, or answer one to earn TA points', zh: '提问，或回答别人的问题赚助教积分' },
  'dash.purposeScore': { en: 'Points from problems and from helping others', zh: '做题和帮助同学获得的积分' },
  'dash.purposeShop': { en: 'Spend your points on prizes', zh: '用积分兑换奖品' },
  'dash.purposeDecorations': { en: 'Dress up your book and your pet room', zh: '装扮你的书和宠物房间' },
  'dash.purposePet': { en: 'Your pet lives here. Decorate its room in Decorations.', zh: '你的宠物住在这里，可以在“装饰”里布置房间。' },

  // ── The page guide ───────────────────────────────────────
  'dash.guideButton': { en: 'How this page works', zh: '页面使用说明' },
  'dash.guideTitle': { en: 'How your home page works', zh: '主页怎么用' },
  'dash.guideDoNext': { en: 'Your to-do list. Start at the top and work down.', zh: '你的待办清单，从上往下做。' },
  'dash.guideCalendar': { en: 'Your classes and problems by day. Coloured marks show what is done.', zh: '按日期显示你的课和题目，颜色标记表示完成情况。' },
  'dash.guideProgress': { en: 'How you are doing in each topic, and where to practise more.', zh: '你在每个主题上的表现，以及需要多练习的地方。' },
  'dash.guideClose': { en: 'Got it', zh: '知道了' },
} as const
