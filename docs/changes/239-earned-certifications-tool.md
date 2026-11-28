# Expose earned certifications to dev-career-portfolio (#239)

Decision (the issue left it to this PR): extend the shared-ai AI tools instead of adding a new endpoint. The tool route already checks the signed call token, the `cert-manager:read` scope and writes an audit row, and the API stays private.

| File                                         | Change                                                                                                                                                                                                                                    |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/earned-certifications.ts`       | `listEarned`: per goal the newest passed or scored attempt (name, issuer, category, pass date, score, grade, expiry, days until expiry), newest first, plus the course certificates (title, provider, completion date, certificate link). |
| `backend/src/ai-tools.ts`                    | New read tool `list_earned_certifications` with `limit` (default 50, at most 200, applied to each list).                                                                                                                                  |
| `backend/test/earned-certifications.test.ts` | Shape, query, scope refusal (403, nothing read) and limit validation with a fake pool.                                                                                                                                                    |
| `backend/test/ai-tools.integration.test.ts`  | The tool list now has both tools.                                                                                                                                                                                                         |

Answer shape: `{ today, certifications: [...], courseCertificates: [...] }`. No OpenAPI entry: the tool is outside `/api` and is described to shared-ai by `GET /internal/tools`.

Follow-up for the user: tell the dev-career-portfolio card the final shape (posted as a comment on #239).
