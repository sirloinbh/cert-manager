-- Completion certificates of online courses (issue #236). Safe to re-run.
-- Column meanings: docs/design/scope-and-data-model.md section 5.
CREATE TABLE IF NOT EXISTS course_certificates (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  -- Empty text: the provider is not noted.
  provider text NOT NULL DEFAULT '' CHECK (length(provider) <= 200),
  -- Empty text: no page. Only http and https addresses.
  course_url text NOT NULL DEFAULT '' CHECK (course_url = '' OR course_url ~* '^https?://\S+$'),
  credential_url text NOT NULL DEFAULT '' CHECK (credential_url = '' OR credential_url ~* '^https?://\S+$'),
  completed_on date NOT NULL,
  -- Whole hours of the course. NULL: not known.
  hours integer CHECK (hours BETWEEN 1 AND 10000),
  memo text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS course_certificates_completed_on_idx
  ON course_certificates (completed_on DESC, id DESC);
