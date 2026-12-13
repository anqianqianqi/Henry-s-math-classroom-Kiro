-- Quiz AI check (mock quizzes): "Check with AI" in the quiz builder, and
-- A–E choices written for a problem that does not print its own.
--
-- Safe to run before or after the matching deploy, and safe to run twice.
-- Until it runs, Check with AI still works but solves again each time, and
-- choices made in the builder are not kept.

-- 1. A quiz problem may carry its own A–E choice text: {"A": "12", "B": "15", ...}.
--    Shown under the problem to students; null means the problem prints its own (or has none).
ALTER TABLE quiz_problems ADD COLUMN IF NOT EXISTS choices jsonb;

-- 2. The model's solves of each bank problem, kept until the problem is edited.
--    revision is challenge_bank.updated_at when it was solved.
CREATE TABLE IF NOT EXISTS quiz_ai_checks (
  bank_id     uuid PRIMARY KEY REFERENCES challenge_bank(id) ON DELETE CASCADE,
  revision    text,
  solves      jsonb NOT NULL DEFAULT '[]',
  model       text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE quiz_ai_checks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Teachers manage quiz_ai_checks" ON quiz_ai_checks;
CREATE POLICY "Teachers manage quiz_ai_checks" ON quiz_ai_checks FOR ALL
  USING (EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id = r.id
     WHERE ur.user_id = auth.uid() AND ur.class_id IS NULL
       AND r.name IN ('teacher', 'administrator')))
  WITH CHECK (EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id = r.id
     WHERE ur.user_id = auth.uid() AND ur.class_id IS NULL
       AND r.name IN ('teacher', 'administrator')));

-- Check (read-only): should say true, true.
SELECT
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'quiz_problems' AND column_name = 'choices') AS choices_column,
  EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'quiz_ai_checks') AS checks_table;
