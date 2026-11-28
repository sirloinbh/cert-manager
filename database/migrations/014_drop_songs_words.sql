-- Remove the song lyrics and vocabulary data (issue #233, epic #231). The app no longer has these features.
-- Applied migration files are frozen, so 007, 008, 009, 011 and 012 stay as they are and this file drops what they created.
-- Dropping a table also drops its indexes and constraints, including the songs_lyrics_group and
-- words_frequency_rank_key rules from 011. Safe to re-run. Take a backup first (deploy/backup.sh): the dropped
-- rows are rebuilt only by the removed import scripts, which are gone from the repository.

DROP TABLE IF EXISTS word_reviews;
DROP TABLE IF EXISTS daily_words;
DROP TABLE IF EXISTS word_morphemes;
DROP TABLE IF EXISTS morphemes;
DROP TABLE IF EXISTS words;
DROP TABLE IF EXISTS lyric_lines;
DROP TABLE IF EXISTS album_tracks;
DROP TABLE IF EXISTS songs;
DROP TABLE IF EXISTS albums;
DROP TABLE IF EXISTS artists;
DROP TABLE IF EXISTS import_sources;
