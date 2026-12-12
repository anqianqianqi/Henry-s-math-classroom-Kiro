-- Quiz review (plan Phase 13): each bank problem's topics and difficulty level,
-- so the quiz builder can compare a quiz with the real contest's blueprint.
--
-- Safe to run before or after the matching deploy, and safe to run twice.
-- One new table; nothing existing is changed. Until it exists, the Review
-- button still works but rates problems again each time and keeps no changes.
--
-- WHERE A ROW COMES FROM (source)
--   henry     the teacher set the level in the Review panel (site or Studio); never overwritten
--   contest   a past contest problem: level from its test and number
--   estimate  a quick model estimate from the problem's wording
--   students  reserved: from quiz results, once enough students have tried it
-- revision is the bank row's updated_at when the row was worked out, so an
-- edited problem is rated again.

CREATE TABLE IF NOT EXISTS challenge_review (
  bank_id     uuid PRIMARY KEY REFERENCES challenge_bank(id) ON DELETE CASCADE,
  topics      text[] NOT NULL DEFAULT '{}',
  level       smallint CHECK (level BETWEEN 1 AND 6),
  source      text NOT NULL DEFAULT 'estimate' CHECK (source IN ('henry', 'contest', 'estimate', 'students')),
  revision    text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE challenge_review ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Teachers manage challenge_review" ON challenge_review;
CREATE POLICY "Teachers manage challenge_review" ON challenge_review FOR ALL
  USING (EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id = r.id
     WHERE ur.user_id = auth.uid() AND ur.class_id IS NULL
       AND r.name IN ('teacher', 'administrator')))
  WITH CHECK (EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id = r.id
     WHERE ur.user_id = auth.uid() AND ur.class_id IS NULL
       AND r.name IN ('teacher', 'administrator')));
