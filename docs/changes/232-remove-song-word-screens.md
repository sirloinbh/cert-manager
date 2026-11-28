# 232 Remove the song lyrics and vocabulary screens, menu items and cards (cert-manager)

Part of epic #231 (focus the app on certifications). The backend stays until #233, so the API keeps answering.

- `frontend/src/app.tsx`: removed the `songs`, `song`, `words`, `word` pages and routes, the Song lyrics and Vocabulary menu items, `DailyWords` on Today and `DueWordsCard` on the Dashboard summary. `/songs`, `/songs/:id`, `/words` and `/words/:id` now fall through to the catch-all and redirect to Today. Today shows the task card alone.
- Deleted `songs.tsx`, `song-data.ts`, `words.tsx`, `word-data.ts`, `daily-words.tsx`, `word-review.tsx` and their tests. `plural.ts` does not exist (the `plural` helper in `lib/format.ts` is still used elsewhere).
- Tests: `emptyDailyWords` removed from `test/fake-routes.ts` and from the four tests that used it; `app.test.tsx` checks the new menu and that the four removed addresses open Today. `e2e/smoke.spec.ts` had no song or word references.
- Docs: menu and screen list in `docs/design/scope-and-data-model.md` (sections 2 and 3). The data model sections for songs and words are removed in #233.
- Known until #233: `GET /api/search` still returns song and word records, whose links (`/songs/:id`, `/words/:id`) now open Today. #233 removes them from the search.
- Check: `npm run check` results are in the PR.
