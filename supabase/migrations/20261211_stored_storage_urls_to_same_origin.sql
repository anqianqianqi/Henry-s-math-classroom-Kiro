-- Point stored storage URLs at the site's own origin.
--
-- 20260928 moved stored URLs from thgaokonzsabpvhfbfdy.supabase.co to the
-- proxy subdomain thgaokonzsabpvhfbfdy.henrymathclassroom.com. China Mobile
-- cannot reach the address Vercel's DNS gives that subdomain, so for those
-- students every picture stayed broken, and so did sign-in. Browser traffic now
-- goes through https://henrymathclassroom.com/sb/..., which next.config.js
-- forwards to Supabase; this moves the stored URLs there too. Both older hosts
-- are rewritten, in case any direct URL slipped in after 20260928.
--
-- Only the origin changes; the path after it is untouched. Text and varchar
-- columns only, as before: jsonb is left for a person to judge.
--
-- DRY RUN: run the SELECT at the bottom first; it counts rows per column
-- without writing anything. Reversible: swap old and new in the DO block (the
-- direct host never needs restoring).

DO $$
DECLARE
  new_base constant text := 'https://henrymathclassroom.com/sb';
  old_hosts constant text[] := ARRAY[
    'https://thgaokonzsabpvhfbfdy.henrymathclassroom.com',
    'https://thgaokonzsabpvhfbfdy.supabase.co'
  ];
  old_host text;
  col record;
  touched bigint;
  total bigint := 0;
BEGIN
  FOREACH old_host IN ARRAY old_hosts LOOP
    FOR col IN
      SELECT c.table_name, c.column_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema
       AND t.table_name = c.table_name
      WHERE c.table_schema = 'public'
        AND t.table_type = 'BASE TABLE'
        AND c.data_type IN ('text', 'character varying')
        AND c.is_generated = 'NEVER'
      ORDER BY c.table_name, c.column_name
    LOOP
      EXECUTE format(
        'UPDATE public.%I SET %I = replace(%I, %L, %L) WHERE %I LIKE %L',
        col.table_name, col.column_name, col.column_name,
        old_host || '/', new_base || '/',
        col.column_name, '%' || old_host || '/%'
      );

      GET DIAGNOSTICS touched = ROW_COUNT;
      IF touched > 0 THEN
        total := total + touched;
        RAISE NOTICE 'rewrote % row(s) in %.% from %', touched, col.table_name, col.column_name, old_host;
      END IF;
    END LOOP;
  END LOOP;

  RAISE NOTICE 'done — % row(s) rewritten in total', total;
END $$;

-- Dry run (read-only). Paste on its own to see what the block above would touch:
--
-- DO $$
-- DECLARE col record; n bigint;
-- BEGIN
--   FOR col IN
--     SELECT c.table_name, c.column_name FROM information_schema.columns c
--     JOIN information_schema.tables t USING (table_schema, table_name)
--     WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
--       AND c.data_type IN ('text', 'character varying', 'jsonb')
--   LOOP
--     EXECUTE format('SELECT count(*) FROM public.%I WHERE %I::text LIKE %L',
--       col.table_name, col.column_name, '%thgaokonzsabpvhfbfdy.%') INTO n;
--     IF n > 0 THEN RAISE NOTICE '%.%: % row(s)', col.table_name, col.column_name, n; END IF;
--   END LOOP;
-- END $$;
