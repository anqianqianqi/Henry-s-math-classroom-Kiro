-- Let Problem Studio publish as its teacher.
--
-- Studio routes that use the import key run with the service role, where
-- auth.uid() is null, so publish_bank_problem refused them as not signed in.
-- This adds p_as_user, honoured only when the caller is the service role. A
-- signed-in teacher's call is unchanged: they always act as themselves.

DROP FUNCTION IF EXISTS public.publish_bank_problem(uuid, date, uuid[], uuid[], boolean);

CREATE OR REPLACE FUNCTION public.publish_bank_problem(
  p_bank_id uuid,
  p_date date,
  p_class_ids uuid[] DEFAULT '{}',
  p_student_ids uuid[] DEFAULT '{}',
  p_replace_previous boolean DEFAULT false,
  p_as_user uuid DEFAULT NULL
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
  -- Problem Studio's import key calls with the service role, which has no
  -- auth.uid(); only that role may name the teacher it acts for. Any signed-in
  -- caller is always themselves, whatever p_as_user says.
  IF v_user IS NULL AND current_user = 'service_role' THEN
    v_user := p_as_user;
  END IF;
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

GRANT EXECUTE ON FUNCTION public.publish_bank_problem(uuid, date, uuid[], uuid[], boolean, uuid) TO authenticated, service_role;
