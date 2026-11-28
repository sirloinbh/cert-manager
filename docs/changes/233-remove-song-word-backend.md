# 233 Remove the song and word API, import scripts and tables (cert-manager)

Part of epic #231. The screens went in #232; this removes what only they used.

- Backend: deleted `routes/songs.ts`, `routes/words.ts`, `routes/daily-words.ts`, `routes/word-reviews.ts`, `lyrics-store.ts` and everything in `backend/src/scripts/` (lyrics, song list, words, etymology, translations, polite fetch). Their registration in `app.ts` and entries in `openapi.ts` are gone; `docs/openapi.json` is regenerated. The unused `dayQuery` in `validation.ts` is removed.
- `GET /api/search` now searches certifications only; its tests, the OpenAPI summary and the leftover song/word links from #232 are fixed.
- `package.json` (backend): removed the `songs:import`, `lyrics:import`, `translations:*` and `words:*` scripts. README: removed the lyrics and word section.
- Tests: deleted the song, word, lyrics, translation and script tests; `database-rules.integration.test.ts` keeps the exam-attempt and grade-CHECK checks and drops the songs/rank ones; `search.integration.test.ts` and `data-transfer.test.ts` no longer mention songs or words.
- Migration `014_drop_songs_words.sql` (013 is `course_certificates`, merged by #236) drops `word_reviews`, `daily_words`, `word_morphemes`, `morphemes`, `words`, `lyric_lines`, `album_tracks`, `songs`, `albums`, `artists` and `import_sources` with `DROP TABLE IF EXISTS`. Dropping the tables also removes the 011 rules (`songs_lyrics_group`, `words_frequency_rank_key`). Migrations 007 to 012 are untouched. Safe on an empty database and on one with the old tables.
- Data choice: song and word data are rebuilt only by the removed scripts and are not in the JSON export, so dropping loses nothing the app needs. Take a backup first (`deploy/backup.sh`) before applying 014 on the server.
- Docs: `docs/design/scope-and-data-model.md` (menu, screens, section 6, relationships, rules that named songs/words), `docs/research/english-content-sources.md` marked as no longer used, `docs/next-steps/README.md` (lyrics and word follow-ups removed).
- Check: `npm run check` results are in the PR. DB integration tests (including applying 014) run in CI; there is no local PostgreSQL.
