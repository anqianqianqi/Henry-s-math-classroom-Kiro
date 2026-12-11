-- Store: count sales in the database, and track physical prizes handed out.
--
-- Safe to run before or after the matching deploy, and safe to run twice.
-- Everything here is additive: one new function, two new nullable columns,
-- one new index. Nothing existing is changed or dropped.
--
-- 1. shop_item_sales_counts
--    The store used to work out "N left" by downloading every purchase ever
--    made and counting them in the browser, which got slower every week. Worse,
--    a student can only read their OWN purchases, so a student saw stock as
--    quantity minus what they personally had bought, not what everyone had.
--    This returns one row per item with the same count the redeem functions
--    use to refuse a sold-out item (every redemption row for that item), so the
--    number shown and the rule enforced agree.
--
--    SECURITY DEFINER so it can count everyone's purchases, but it only
--    returns item ids and totals, never who bought what.
--
-- 2. redemptions.handed_out_at / handed_out_by
--    Physical prizes need Henry to hand them over. The store admin page now
--    lists the ones still waiting and has a "Mark handed out" button that sets
--    these. Before this file runs, the page still works and simply treats every
--    physical prize as waiting, with the button turned off.

CREATE OR REPLACE FUNCTION public.shop_item_sales_counts(p_item_ids uuid[])
RETURNS TABLE (item_id uuid, sold bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.item_id, COUNT(*)::bigint AS sold
    FROM redemptions r
   WHERE r.item_id = ANY (p_item_ids)
   GROUP BY r.item_id
$$;

REVOKE ALL ON FUNCTION public.shop_item_sales_counts(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.shop_item_sales_counts(uuid[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.shop_item_sales_counts(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.shop_item_sales_counts(uuid[]) TO service_role;

-- idx_redemptions_item_id (add-shop-tables.sql) already makes the count above
-- an index lookup per item.

ALTER TABLE redemptions
  ADD COLUMN IF NOT EXISTS handed_out_at timestamptz DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS handed_out_by uuid        DEFAULT NULL REFERENCES profiles(id);

-- The waiting list is "not refunded and not handed out yet"; keep it cheap to
-- find as the table grows.
CREATE INDEX IF NOT EXISTS idx_redemptions_waiting_handout
  ON redemptions (redeemed_at DESC)
  WHERE handed_out_at IS NULL AND refunded_at IS NULL;

-- Check (read-only): both lines should say true.
SELECT
  EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'shop_item_sales_counts') AS sales_counts_function,
  EXISTS (SELECT 1 FROM information_schema.columns
           WHERE table_name = 'redemptions' AND column_name = 'handed_out_at') AS handed_out_column;
