# Online course certificate records (#236)

Certificates earned on the web (Udemy, Coursera and similar) are not exams, so they get their own table and API instead of `certifications` and `exam_attempts`.

| File                                                                               | Change                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `database/migrations/013_course_certificates.sql`                                  | New table `course_certificates` (title, provider, course and certificate links, completion date, hours, memo) with CHECKs that match the API rules.                                                                                                           |
| `backend/src/routes/course-certificates.ts`                                        | `GET/POST /api/course-certificates` and `GET/PUT/DELETE /api/course-certificates/:id`. The list is newest completion first. Links accept only http and https; hours is a whole number from 1 to 10000 or null.                                                |
| `backend/src/app.ts`, `backend/src/openapi.ts`, `docs/openapi.json`                | Register the routes and describe them in the API document.                                                                                                                                                                                                    |
| `backend/src/data-transfer.ts`, `data-transfer-file.ts`, `data-transfer-import.ts` | The JSON export and the CSV export include `courseCertificates`. A restore skips a row whose title, provider and completion date exist. A file exported before this change has no such list and still imports (read as empty), so the export version stays 1. |
| `docs/design/scope-and-data-model.md`                                              | Documents the table in section 5 and the relationship overview.                                                                                                                                                                                               |
| `backend/test/course-certificates*.test.ts`, `data-transfer*.test.ts`              | Unit tests with a fake pool, a DB integration test (skipped without `TEST_DATABASE_URL`), and export/import cases.                                                                                                                                            |

Decisions: `hours` is whole hours (a course page rarely needs fractions, and an integer avoids the string that pg returns for numeric). No future-date rule on the completion date.

Verification: see the PR.
