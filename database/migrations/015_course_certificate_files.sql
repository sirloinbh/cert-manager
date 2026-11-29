-- An uploaded image or PDF of a course certificate (issue #238). Safe to re-run.
-- The file itself lives in object storage; the row keeps its key and type. Both NULL: no file.
ALTER TABLE course_certificates ADD COLUMN IF NOT EXISTS file_key text;
ALTER TABLE course_certificates ADD COLUMN IF NOT EXISTS file_type text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_certificates_file_check') THEN
    ALTER TABLE course_certificates ADD CONSTRAINT course_certificates_file_check CHECK (
      (file_key IS NULL AND file_type IS NULL)
      OR (file_key IS NOT NULL AND file_type IN ('image/png', 'image/jpeg', 'application/pdf'))
    );
  END IF;
END $$;
