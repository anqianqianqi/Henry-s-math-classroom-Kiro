-- Mock quizzes: timed, AMC-style quizzes built from bank problems.
--
-- Safe to run before or after the matching deploy, and safe to run twice.
-- Everything here is new: six tables, their policies, and three starter
-- templates. Nothing existing is changed.
--
-- WHO READS WHAT
--   Students never read these tables directly. Every student action (see the
--   quiz, start, save an answer, hand in, view the score) goes through
--   /api/quiz/*, which checks the student's session and class, then uses the
--   service role. That is what keeps the answer key (quiz_problems.answer)
--   and the problems themselves out of reach before a student starts.
--   Teachers and administrators may read and write everything, so the teacher
--   pages and the Studio can use a teacher's own token too.
--
-- THE CLOCK
--   quiz_attempts.deadline_at is set by the server when a student presses
--   Start: start + minutes (+ any extra a teacher gave), never later than the
--   class's closes_at. Saves after it are refused by the route, and an attempt
--   past its deadline is closed the next time anyone loads it.

-- ── Templates ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS quiz_templates (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name           text NOT NULL,
  -- The label on the quiz header, e.g. "AMC 8".
  badge          text NOT NULL DEFAULT '',
  -- One of the site's accent names: blue, red, green, purple, orange, teal.
  accent         text NOT NULL DEFAULT 'blue',
  problem_count  integer NOT NULL DEFAULT 25 CHECK (problem_count BETWEEN 1 AND 100),
  minutes        integer NOT NULL DEFAULT 40 CHECK (minutes BETWEEN 1 AND 600),
  points_right   numeric NOT NULL DEFAULT 1,
  points_blank   numeric NOT NULL DEFAULT 0,
  points_wrong   numeric NOT NULL DEFAULT 0,
  answer_kind    text NOT NULL DEFAULT 'choice' CHECK (answer_kind IN ('choice', 'number')),
  number_type    text CHECK (number_type IN ('integer', 'aime', 'decimal', 'fraction')),
  is_builtin     boolean NOT NULL DEFAULT false,
  created_by     uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- ── Quizzes ──────────────────────────────────────────────────────────────
-- A quiz keeps its own copy of the template's settings, so changing a
-- template later never changes a quiz students already took.
CREATE TABLE IF NOT EXISTS quizzes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title          text NOT NULL,
  template_id    uuid REFERENCES quiz_templates(id) ON DELETE SET NULL,
  badge          text NOT NULL DEFAULT '',
  accent         text NOT NULL DEFAULT 'blue',
  minutes        integer NOT NULL CHECK (minutes BETWEEN 1 AND 600),
  points_right   numeric NOT NULL DEFAULT 1,
  points_blank   numeric NOT NULL DEFAULT 0,
  points_wrong   numeric NOT NULL DEFAULT 0,
  -- The Studio's own id for this quiz, so sending it again updates it.
  studio_key     text UNIQUE,
  created_by     uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quiz_problems (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id      uuid NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  position     integer NOT NULL CHECK (position >= 1),
  bank_id      uuid REFERENCES challenge_bank(id) ON DELETE SET NULL,
  answer_kind  text NOT NULL DEFAULT 'choice' CHECK (answer_kind IN ('choice', 'number')),
  -- 'A'..'E' for a choice; the value as typed for a number (compared by value).
  answer       text NOT NULL,
  number_type  text CHECK (number_type IN ('integer', 'aime', 'decimal', 'fraction')),
  UNIQUE (quiz_id, position)
);

CREATE TABLE IF NOT EXISTS quiz_classes (
  quiz_id    uuid NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  class_id   uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  opens_at   timestamptz NOT NULL,
  closes_at  timestamptz NOT NULL,
  PRIMARY KEY (quiz_id, class_id),
  CHECK (closes_at > opens_at)
);
CREATE INDEX IF NOT EXISTS idx_quiz_classes_class ON quiz_classes (class_id, closes_at);

-- ── Attempts and answers ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS quiz_attempts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id        uuid NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  class_id       uuid REFERENCES classes(id) ON DELETE SET NULL,
  started_at     timestamptz NOT NULL DEFAULT now(),
  deadline_at    timestamptz NOT NULL,
  extra_minutes  integer NOT NULL DEFAULT 0,
  handed_in_at   timestamptz,
  auto_closed    boolean NOT NULL DEFAULT false,
  score          numeric,
  right_count    integer,
  wrong_count    integer,
  blank_count    integer,
  UNIQUE (quiz_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_open ON quiz_attempts (deadline_at) WHERE handed_in_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user ON quiz_attempts (user_id);

CREATE TABLE IF NOT EXISTS quiz_answers (
  attempt_id     uuid NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
  position       integer NOT NULL,
  answer         text,
  flagged        boolean NOT NULL DEFAULT false,
  seconds_spent  integer NOT NULL DEFAULT 0,
  saved_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (attempt_id, position)
);

-- ── Row-level security: teachers only; students use /api/quiz/* ──────────
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['quiz_templates', 'quizzes', 'quiz_problems', 'quiz_classes', 'quiz_attempts', 'quiz_answers'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "Teachers manage %s" ON %I', t, t);
    EXECUTE format($p$
      CREATE POLICY "Teachers manage %s" ON %I FOR ALL
      USING (EXISTS (
        SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id = r.id
         WHERE ur.user_id = auth.uid() AND ur.class_id IS NULL
           AND r.name IN ('teacher', 'administrator')))
      WITH CHECK (EXISTS (
        SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id = r.id
         WHERE ur.user_id = auth.uid() AND ur.class_id IS NULL
           AND r.name IN ('teacher', 'administrator')))
    $p$, t, t);
  END LOOP;
END $$;

-- ── Starter templates (only once) ────────────────────────────────────────
INSERT INTO quiz_templates (name, badge, accent, problem_count, minutes, points_right, points_blank, points_wrong, answer_kind, number_type, is_builtin)
SELECT v.*, true FROM (VALUES
  ('AMC 8',         'AMC 8',     'blue',   25, 40,  1::numeric, 0::numeric,   0::numeric, 'choice', NULL::text),
  ('AMC 10/12',     'AMC 10/12', 'red',    25, 75,  6::numeric, 1.5::numeric, 0::numeric, 'choice', NULL::text),
  ('AIME-style',    'AIME',      'purple', 15, 180, 1::numeric, 0::numeric,   0::numeric, 'number', 'aime')
) AS v(name, badge, accent, problem_count, minutes, points_right, points_blank, points_wrong, answer_kind, number_type)
WHERE NOT EXISTS (SELECT 1 FROM quiz_templates WHERE is_builtin);

-- Check (read-only): should say 6 tables and at least 3 templates.
SELECT
  (SELECT COUNT(*) FROM information_schema.tables
    WHERE table_name IN ('quiz_templates', 'quizzes', 'quiz_problems', 'quiz_classes', 'quiz_attempts', 'quiz_answers')) AS tables,
  (SELECT COUNT(*) FROM quiz_templates) AS templates;
