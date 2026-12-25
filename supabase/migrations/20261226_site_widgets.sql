-- Which features the classroom has on (lib/widgets, /admin/widgets).
-- A widget with no row is on, so this starts empty and changes nothing.
CREATE TABLE IF NOT EXISTS site_widgets (
  widget_id  text        PRIMARY KEY,
  enabled    boolean     NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE site_widgets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Signed-in users read widgets" ON site_widgets;
CREATE POLICY "Signed-in users read widgets" ON site_widgets
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Teachers change widgets" ON site_widgets;
CREATE POLICY "Teachers change widgets" ON site_widgets
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id = r.id
    WHERE ur.user_id = auth.uid() AND ur.class_id IS NULL AND r.name IN ('teacher', 'administrator')))
  WITH CHECK (EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id = r.id
    WHERE ur.user_id = auth.uid() AND ur.class_id IS NULL AND r.name IN ('teacher', 'administrator')));

GRANT SELECT, INSERT, UPDATE, DELETE ON site_widgets TO authenticated;

-- Tell the API about the new table now rather than at its next refresh.
NOTIFY pgrst, 'reload schema';
