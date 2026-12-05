import { type QueryKey, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

/**
 * useData for a list that changes on the page. A failed refresh reports its error (`loaded`) and the rows stay on
 * screen (`data`), so a deleted row is not brought back by a failed refresh.
 */
export function useEditableData<T>(key: QueryKey, load: () => Promise<T>) {
  const query = useQuery<T>({ queryKey: key, queryFn: () => load() });
  const loaded: Loaded<T> = query.isError
    ? { state: 'error', error: query.error, retry: () => void query.refetch() }
    : query.data !== undefined
      ? { state: 'ok', data: query.data }
      : { state: 'loading' };
  const refetch = query.refetch;
  const reload = useCallback(() => void refetch(), [refetch]);
  return { loaded, data: query.data, reload };
}

type WriteOptions<TData, TVars, TList> = {
  /** The cached list this write changes; needed by `optimistic` and `applied`. */
  list?: QueryKey;
  /** Shown at once, before the server answers. If the write fails the list goes back to what it was. */
  optimistic?: (current: TList, variables: TVars) => TList;
  /** Applied when the server answered with the saved row, so it shows even if refreshing the list then fails. */
  applied?: (current: TList, data: TData, variables: TVars) => TList;
  /** Keys refreshed afterwards (the list is always refreshed), together with every key under them. */
  invalidate?: QueryKey[];
};

/**
 * One write as a mutation (#327). Use `mutateAsync(variables)`: it resolves with the server's answer and throws the
 * error, so a dialog can stay open with the reason. Refreshing runs in the background and is not awaited, so a slow
 * refresh never keeps a dialog open.
 */
export function useWrite<TData, TVars = void, TList = unknown>(
  write: (variables: TVars) => Promise<TData>,
  options: WriteOptions<TData, TVars, TList> = {},
) {
  const client = useQueryClient();
  const { list, optimistic, applied, invalidate = [] } = options;
  return useMutation<TData, unknown, TVars, { before: TList | undefined } | undefined>({
    mutationFn: write,
    onMutate: async (variables) => {
      if (!list || !optimistic) return undefined;
      // A read already on its way would answer with data from before this write.
      await client.cancelQueries({ queryKey: list });
      const before = client.getQueryData<TList>(list);
      client.setQueryData<TList>(list, (current) =>
        current === undefined ? current : optimistic(current, variables),
      );
      return { before };
    },
    onError: (_error, _variables, context) => {
      if (list && context) client.setQueryData<TList>(list, context.before);
    },
    onSuccess: (data, variables) => {
      if (list && applied) {
        client.setQueryData<TList>(list, (current) =>
          current === undefined ? current : applied(current, data, variables),
        );
      }
    },
    onSettled: () => {
      for (const queryKey of list ? [list, ...invalidate] : invalidate) {
        void client.invalidateQueries({ queryKey });
      }
    },
  });
}
