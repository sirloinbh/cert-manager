import { type QueryKey, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

export type Loaded<T> =
  | { state: 'loading' }
  | { state: 'ok'; data: T }
  | { state: 'error'; error: unknown; retry: () => void };

/**
 * Loads through the shared query cache (#278). Screens that use the same key share one request and one result.
 * Data already on screen stays when a refresh fails, so a failed background refetch never replaces rows with an error.
 */
export function useData<T>(
  key: QueryKey,
  load: () => Promise<T>,
  options: { staleTime?: number } = {},
): Loaded<T> {
  const query = useQuery<T>({ queryKey: key, queryFn: () => load(), ...options });
  if (query.data !== undefined) return { state: 'ok', data: query.data };
  if (query.isError)
    return { state: 'error', error: query.error, retry: () => void query.refetch() };
  return { state: 'loading' };
}

/** Refreshes the given keys (and every key that starts with them). Call it after a write succeeded. */
export function useInvalidate() {
  const client = useQueryClient();
  return useCallback(
    (...keys: QueryKey[]) =>
      Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey }))).then(
        () => undefined,
      ),
    [client],
  );
}

/**
 * useData for a list that changes on the page. `change` shows the saved row right away, so a failed refresh cannot bring
 * back a deleted row; then the key refreshes, plus any `also` keys that depend on the same write.
 */
export function useEditableData<T>(key: QueryKey, load: () => Promise<T>, also: QueryKey[] = []) {
  const client = useQueryClient();
  const query = useQuery<T>({ queryKey: key, queryFn: () => load() });
  // A failed refresh reports its error, and the rows stay (`data`), as the old reload did.
  const loaded: Loaded<T> = query.isError
    ? { state: 'error', error: query.error, retry: () => void query.refetch() }
    : query.data !== undefined
      ? { state: 'ok', data: query.data }
      : { state: 'loading' };
  const reload = useCallback(
    (change?: (current: T) => T) => {
      if (change) {
        client.setQueryData<T>(key, (current) =>
          current === undefined ? current : change(current),
        );
      }
      void client.invalidateQueries({ queryKey: key });
      for (const other of also) void client.invalidateQueries({ queryKey: other });
    },
    // `key` and `also` are rebuilt each render; their content is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, JSON.stringify(key), JSON.stringify(also)],
  );
  return { loaded, data: query.data, reload };
}
