import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

// #248: the top bar search over this app's records (project-standards docs/directory-rules.md,
// "Content search"). `GET /api/search?q=` answers { results } with at most 20 records, newest first:
// certification goals, course certificates, study stages and study tasks. A record matches when every word of the query
// appears, ignoring case, in its text. Row-level security keeps each branch to the signed-in user's rows.

const MAX_RESULTS = 20;
const MAX_QUERY_LENGTH = 100;
const MAX_TITLE_LENGTH = 80;

const queryMessage = 'Search term must be 1 to 100 characters';
export const searchQuery = z.strictObject(
  {
    q: z
      .string({ error: queryMessage })
      .trim()
      .refine((value) => value.length >= 1 && value.length <= MAX_QUERY_LENGTH, queryMessage)
      .refine(
        (value) => !value.includes('\0'),
        'Search term contains a character that is not allowed',
      ),
  },
  {
    error: (issue) =>
      issue.code === 'unrecognized_keys'
        ? 'The search request contains an unknown filter'
        : queryMessage,
  },
);

/** One ILIKE pattern per word; a backslash, % and _ in a word match literally. */
export const wordPatterns = (query: string) =>
  query
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => `%${word.replace(/[\\%_]/g, '\\$&')}%`);

const flat = (column: string) => `regexp_replace(${column}, '\\s+', ' ', 'g')`;

// Each branch: a sort time, a title, the screen path, a snippet that starts with the record type, and the text the words
// are looked up in. Course certificates have no page of their own, so they open the gallery; stages and tasks open their goal.
const BRANCHES = `
  SELECT c.updated_at AS recorded, 'c' || c.id AS key, c.name AS title,
         '/certifications/' || c.id AS path,
         concat_ws(' · ', 'Certification', c.category, c.issuer, nullif(left(${flat('c.goal_text')}, 80), '')) AS snippet,
         concat_ws(' ', c.name, c.issuer, c.goal_text, c.memo) AS haystack
    FROM certifications c
  UNION ALL
  SELECT r.updated_at, 'r' || r.id, r.title, '/course-certificates',
         concat_ws(' · ', 'Course certificate', nullif(r.provider, ''), nullif(left(${flat('r.memo')}, 80), '')),
         concat_ws(' ', r.title, r.provider, r.memo)
    FROM course_certificates r
  UNION ALL
  SELECT s.updated_at, 's' || s.id, s.title, '/certifications/' || c.id,
         concat_ws(' · ', 'Study stage', c.name), s.title
    FROM study_stages s JOIN certifications c ON c.id = s.certification_id
  UNION ALL
  SELECT t.updated_at, 't' || t.id, t.title, '/certifications/' || c.id,
         concat_ws(' · ', 'Study task', c.name, s.title), t.title
    FROM study_tasks t JOIN study_stages s ON s.id = t.stage_id
    JOIN certifications c ON c.id = s.certification_id`;

type Row = { title: string; path: string; snippet: string | null };

export function registerSearchRoutes(app: Express, pool: Pool) {
  app.get('/api/search', async (req, res) => {
    const { q } = searchQuery.parse(req.query);
    const { rows } = await pool.query<Row>(
      `SELECT title, path, snippet FROM (${BRANCHES}) AS records
        WHERE haystack ILIKE ALL ($1::text[])
        ORDER BY recorded DESC, key DESC LIMIT ${MAX_RESULTS}`,
      [wordPatterns(q)],
    );
    res.json({
      results: rows.map((row) => ({
        title:
          row.title.length > MAX_TITLE_LENGTH
            ? `${row.title.slice(0, MAX_TITLE_LENGTH - 1)}…`
            : row.title,
        href: row.path,
        kind: 'content',
        ...(row.snippet ? { snippet: row.snippet } : {}),
      })),
    });
  });
}
