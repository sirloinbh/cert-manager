import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

// #248: the top bar search over this app's records (project-standards docs/directory-rules.md,
// "Content search"). `GET /api/search?q=` answers { results } with at most 20 records, newest first:
// certifications. A record matches when every word of the query appears, ignoring case, in its text.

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

// Each branch: a sort time, a title, the screen path, a snippet and the text the words are looked up in.
const BRANCHES = `
  SELECT c.updated_at AS recorded, 'c' || c.id AS key, c.name AS title,
         '/certifications/' || c.id AS path,
         concat_ws(' · ', c.category, c.issuer, nullif(left(${flat('c.goal_text')}, 80), '')) AS snippet,
         concat_ws(' ', c.name, c.issuer, c.goal_text, c.memo) AS haystack
    FROM certifications c`;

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
