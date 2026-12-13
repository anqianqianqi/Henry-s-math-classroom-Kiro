-- Mock quizzes: "Open to everyone".
-- When on, every student can see the quiz and start it any time, in a class
-- or not; each student's clock runs from their own Start. Class windows stay
-- as they are and still work for quizzes that are not open to everyone.
ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS open_to_all boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_quizzes_open_to_all ON quizzes (open_to_all) WHERE open_to_all;
