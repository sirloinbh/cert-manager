# A stable id for each earned certification (#258)

dev-career-portfolio imports the earned certifications (sirloinbh/dev-career-portfolio#297) and must find a row again on a re-import. The `list_earned_certifications` answer had no record id, so a caller could only key on name and issuer, and a rename here would have imported as a new row.

| File                                         | Change                                                                                                                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `backend/src/earned-certifications.ts`       | Every item of `certifications` has `id`: the certification goal's id (a number). The attempt id is only the tie-break of the order now. All other fields and their types stay. |
| `backend/test/earned-certifications.test.ts` | The item shape includes `id`, and the query uses the goal's id and the same order.                                                                                             |

Backward compatible: a caller that ignores `id` is unaffected. The id belongs to the goal, so it does not change when the name or an attempt changes; a deleted goal's id is not reused (identity column).

Answer shape: `{ today, certifications: [{ id, name, issuer, category, passedOn, score, grade, expiresOn, daysUntilExpiry }], courseCertificates: [{ title, provider, completedOn, credentialUrl }] }`. No OpenAPI entry: the tool is outside `/api`.

Verification: the DB is not available where this was written, so the query is covered by the fake-pool test (SQL text and shape) and by CI.
