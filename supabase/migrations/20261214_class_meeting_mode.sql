-- In person or remote, per class and per session.
--
-- Problem Studio's Classes tab lets the teacher mark a class as meeting in
-- person or remotely, and switch any single session. A remote class can keep
-- its Zoom or VooV link here, which the Studio's Start button opens (plan
-- Phase 8).
--
--   classes.meeting_mode            the class's usual mode, NULL = not set yet
--   classes.meeting_url             the meeting link for remote sessions
--   class_occurrences.meeting_mode  this session only; NULL = the class's mode
--
-- Additive only: no existing column changes, so the live site keeps working
-- before and after. The Studio routes read these columns when they exist and
-- report meetingModeReady:false when they do not.

ALTER TABLE classes
  ADD COLUMN IF NOT EXISTS meeting_mode TEXT,
  ADD COLUMN IF NOT EXISTS meeting_url TEXT;

ALTER TABLE class_occurrences
  ADD COLUMN IF NOT EXISTS meeting_mode TEXT;

DO $$ BEGIN
  ALTER TABLE classes ADD CONSTRAINT classes_meeting_mode_check
    CHECK (meeting_mode IS NULL OR meeting_mode IN ('in_person', 'remote'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE class_occurrences ADD CONSTRAINT class_occurrences_meeting_mode_check
    CHECK (meeting_mode IS NULL OR meeting_mode IN ('in_person', 'remote'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMENT ON COLUMN classes.meeting_mode IS
  'How the class usually meets: in_person or remote. NULL until the teacher sets it.';
COMMENT ON COLUMN classes.meeting_url IS
  'Zoom or VooV link for remote sessions; Problem Studio''s Start button opens it.';
COMMENT ON COLUMN class_occurrences.meeting_mode IS
  'This session only, when it differs from the class: in_person or remote. NULL = the class''s mode.';
