-- Publishing a bank problem in one step.
--
-- Until now the page did it in up to a dozen separate requests: insert the
-- daily_challenges row, insert each class assignment, insert each student
-- assignment, then find, unassign and hide older copies of the same problem.
-- A failure halfway left a published problem that no class could see, and
-- every request was a round trip to the US, which students and teachers in
-- China feel most.
--
-- publish_bank_problem does all of it in one transaction: it either fully
-- succeeds or changes nothing. It runs as the caller (SECURITY INVOKER), so
-- row-level security decides exactly what it decided before: a teacher can do
-- this, a student cannot.
--
-- bank_used_for_class answers the "already used" question for the pick screen
-- in one request instead of three.
--
-- lib/challenges/publish.ts calls both, and falls back to the old step-by-step
-- path on a database where this file has not been run yet.

CREATE OR REPLACE FUNCTION public.publish_bank_problem(
  p_bank_id uuid,
  p_date date,
  p_class_ids uuid[] DEFAULT '{}',
  p_student_ids uuid[] DEFAULT '{}',
  p_replace_previous boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_bank record;
  v_new uuid;
  v_class uuid;
  v_old uuid[];
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not_signed_in';
  END IF;

  SELECT id, title, description, tag_ids, max_points, image_url, henryproblem
    INTO v_bank
    FROM challenge_bank
   WHERE id = p_bank_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'bank_item_not_found';
  END IF;

  INSERT INTO daily_challenges (
    title, description, challenge_date, tag_ids, max_points,
    image_url, henryproblem, created_by, source_bank_id
  ) VALUES (
    v_bank.title, v_bank.description, p_date, COALESCE(v_bank.tag_ids, '{}'),
    COALESCE(v_bank.max_points, 100), v_bank.image_url, v_bank.henryproblem,
    v_user, v_bank.id
  )
  RETURNING id INTO v_new;

  INSERT INTO challenge_assignments (challenge_id, class_id, assigned_by)
  SELECT v_new, c, v_user FROM unnest(COALESCE(p_class_ids, '{}')) AS c;

  INSERT INTO challenge_student_assignments (challenge_id, student_id, assigned_by)
  SELECT v_new, s, v_user FROM unnest(COALESCE(p_student_ids, '{}')) AS s
  ON CONFLICT (challenge_id, student_id) DO NOTHING;

  IF p_replace_previous THEN
    FOREACH v_class IN ARRAY COALESCE(p_class_ids, '{}') LOOP
      -- Older copies of this bank problem given to this class.
      SELECT array_agg(dc.id) INTO v_old
        FROM daily_challenges dc
        JOIN challenge_assignments ca ON ca.challenge_id = dc.id
       WHERE ca.class_id = v_class
         AND dc.source_bank_id = v_bank.id
         AND dc.id <> v_new;

      IF v_old IS NOT NULL THEN
        DELETE FROM challenge_assignments
         WHERE class_id = v_class AND challenge_id = ANY (v_old);

        -- Hand-ins to the old copies stay attached to the bank problem.
        UPDATE challenge_submissions
           SET bank_item_id = v_bank.id
         WHERE challenge_id = ANY (v_old) AND bank_item_id IS NULL;

        -- An old copy no class holds any more is hidden, not deleted, so
        -- students keep their date history.
        UPDATE daily_challenges dc
           SET is_hidden = true
         WHERE dc.id = ANY (v_old)
           AND NOT EXISTS (SELECT 1 FROM challenge_assignments ca WHERE ca.challenge_id = dc.id);
      END IF;
    END LOOP;
  END IF;

  RETURN v_new;
END;
$$;

GRANT EXECUTE ON FUNCTION public.publish_bank_problem(uuid, date, uuid[], uuid[], boolean) TO authenticated;


-- Bank problems this class has already worked on: a published copy assigned to
-- the class with at least p_min_submissions hand-ins.
CREATE OR REPLACE FUNCTION public.bank_used_for_class(p_class_id uuid, p_min_submissions int DEFAULT 2)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT dc.source_bank_id
    FROM daily_challenges dc
    JOIN challenge_assignments ca ON ca.challenge_id = dc.id AND ca.class_id = p_class_id
    JOIN challenge_submissions cs ON cs.challenge_id = dc.id
   WHERE dc.source_bank_id IS NOT NULL
   GROUP BY dc.id, dc.source_bank_id
  HAVING count(cs.id) >= p_min_submissions
$$;

GRANT EXECUTE ON FUNCTION public.bank_used_for_class(uuid, int) TO authenticated;
