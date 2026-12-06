/** The one row of an aggregate or `INSERT ... RETURNING` that always returns it; an empty result is a broken statement. */
export function onlyRow<T>(rows: readonly T[]): T {
  const [row] = rows;
  if (row === undefined) throw new Error('The query returned no row');
  return row;
}
