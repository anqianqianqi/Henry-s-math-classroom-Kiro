/**
 * The made-up classroom the page tests look at. Nobody here is real.
 *
 * A table that is not listed is empty. When a new page needs something to show,
 * add a row here in the shape the real table has.
 */

export const IDS = {
  teacher: '00000000-0000-4000-8000-000000000001',
  student: '00000000-0000-4000-8000-000000000002',
  classmate: '00000000-0000-4000-8000-000000000003',
  class: '00000000-0000-4000-8000-000000000010',
  session: '00000000-0000-4000-8000-000000000020',
  problem: '00000000-0000-4000-8000-000000000030',
  oldProblem: '00000000-0000-4000-8000-000000000031',
  bankProblem: '00000000-0000-4000-8000-000000000040',
  quiz: '00000000-0000-4000-8000-000000000050',
}

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const DAY = 86_400_000

/** The school's date, New York, `days` from today. */
function day(days = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(Date.now() + days * DAY))
}
const at = (days = 0) => new Date(Date.now() + days * DAY).toISOString()

function person(userId, first, email) {
  return {
    id: userId, email, full_name: `${first} Example`, first_name: first, last_name: 'Example', nickname: first,
    timezone: 'America/New_York', language: 'en', region_onboarded_at: at(-80), created_at: at(-90), updated_at: at(-1),
  }
}

function problem(problemId, title, days) {
  return {
    id: problemId, title, description: 'What is 12 + 30?', challenge_date: day(days), max_points: 10,
    created_by: IDS.teacher, source_bank_id: IDS.bankProblem, tag_ids: [id(60)], image_url: null, hints: null,
    henryproblem: null, is_hidden: false, created_at: at(days - 1), updated_at: at(days - 1),
  }
}

function quizProblem(position, answer) {
  return {
    quiz_id: IDS.quiz, position, bank_id: IDS.bankProblem, answer_kind: 'choice', answer, number_type: null,
    choices: { A: '40', B: '41', C: '42', D: '43', E: '44' },
  }
}

export function madeUpRows() {
  return {
    profiles: [
      person(IDS.teacher, 'Tess', 'teacher@example.com'),
      person(IDS.student, 'Sam', 'student@example.com'),
      person(IDS.classmate, 'Casey', 'classmate@example.com'),
    ],
    roles: [{ id: id(70), name: 'teacher' }, { id: id(71), name: 'student' }, { id: id(72), name: 'administrator' }],
    user_roles: [
      { id: id(75), user_id: IDS.teacher, role_id: id(70), class_id: null },
      { id: id(76), user_id: IDS.teacher, role_id: id(72), class_id: null },
      { id: id(77), user_id: IDS.student, role_id: id(71), class_id: null },
      { id: id(78), user_id: IDS.classmate, role_id: id(71), class_id: null },
    ],
    classes: [{
      id: IDS.class, name: 'Sample Algebra', description: 'A made-up class', created_by: IDS.teacher,
      timezone: 'America/New_York', schedule: null, is_active: true, is_public: true, max_students: 20,
      current_students: 2, age_range: null, skill_level: null, price: null, location: null, target_audience: null,
      cover_image_url: null, start_date: day(-30), end_date: null, created_at: at(-60), updated_at: at(-1),
    }],
    class_members: [
      { id: id(80), class_id: IDS.class, user_id: IDS.student, role_id: id(71), joined_at: at(-50) },
      { id: id(81), class_id: IDS.class, user_id: IDS.classmate, role_id: id(71), joined_at: at(-50) },
    ],
    class_occurrences: [{
      id: IDS.session, class_id: IDS.class, series_id: null, occurrence_date: day(0), session_number: 1,
      start_time: '16:00:00', end_time: '17:00:00', timezone: 'America/New_York', status: 'upcoming',
      topic: null, notes: null, created_at: at(-20),
    }],
    daily_challenges: [problem(IDS.problem, 'Sample problem', 0), problem(IDS.oldProblem, 'Older sample problem', -2)],
    challenge_bank: [{ ...problem(IDS.bankProblem, 'Sample bank problem', -5), challenge_date: null, source_bank_id: null }],
    challenge_assignments: [
      { id: id(85), challenge_id: IDS.problem, class_id: IDS.class, created_at: at(-1) },
      { id: id(86), challenge_id: IDS.oldProblem, class_id: IDS.class, created_at: at(-3) },
    ],
    challenge_submissions: [IDS.student, IDS.classmate].map((user, i) => ({
      id: id(90 + i), challenge_id: IDS.oldProblem, bank_item_id: IDS.bankProblem, user_id: user, content: '42',
      image_url: null, points: 7 + i, is_locked: true, submitted_at: at(-1), updated_at: at(-1),
    })),
    submission_comments: [
      { id: id(95), submission_id: id(90), user_id: IDS.teacher, content: 'Good start', created_at: at(-1) },
    ],
    challenge_tags: [{ id: id(60), slug: 'addition', is_active: true }],
    challenge_tag_names: [
      { tag_id: id(60), language: 'en', name: 'Addition' },
      { tag_id: id(60), language: 'zh', name: '加法' },
    ],
    student_wallets: [{ user_id: IDS.student, total_earned: 57, spendable_balance: 40, ta_earned: 0, ta_balance: 0 }],
    quizzes: [{
      id: IDS.quiz, title: 'Sample quiz', badge: 'QUIZ', accent: 'blue', minutes: 40, points_right: 6, points_blank: 1.5,
      points_wrong: 0, open_to_all: false, created_by: IDS.teacher, created_at: at(-2), updated_at: at(-2),
    }],
    quiz_problems: [quizProblem(1, 'C'), quizProblem(2, 'C')],
    quiz_classes: [{ quiz_id: IDS.quiz, class_id: IDS.class, opens_at: at(-1), closes_at: at(5) }],
    student_pets: [IDS.teacher, IDS.student].map((user, i) => ({
      id: id(100 + i), user_id: user, species: 'fox', evolution_stage: 'baby', xp: 60, pet_name: 'Pip',
      happiness: 80, hunger: 80, current_streak: 1, equipped_accessories: [], created_at: at(-30),
    })),
    shop_items: [{
      id: id(105), title: 'Sample prize', description: 'A made-up prize', category: 'other', commodity_type: 'digital',
      point_cost: 10, price: 10, stock: null, image_url: null, is_active: true, visibility: 'public', created_at: at(-10),
    }],
    bubble_room_questions: [{
      id: id(110), class_id: IDS.class, user_id: IDS.classmate, challenge_id: null, title: 'Sample question',
      title_en: null, title_zh: null, text: 'How do I start?', text_en: null, text_zh: null, text_lang: 'en',
      image_url: null, resolved_at: null, expires_at: at(6), created_at: at(-1), updated_at: at(-1),
    }],
    session_materials: [{
      id: id(115), occurrence_id: IDS.session, title: 'Sample class note', description: '课堂笔记样例', material_type: 'note',
      file_url: `/api/class-notes/${id(115)}?langs=en,zh`, file_type: 'application/pdf', file_size: 1000, is_available: true, uploaded_by: IDS.teacher, created_at: at(-1),
    }],
    announcements: [],
    site_widgets: [],
  }
}
