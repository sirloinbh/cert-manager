import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';

import { createQueryClient } from './lib/query';
import { useData, useEditableData, useWrite } from './use-data';

const wrapper = () => {
  const client = createQueryClient();
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
};

test('two readers of one key share a single request', async () => {
  const load = vi.fn(() => Promise.resolve('goals'));
  const { result } = renderHook(() => [useData(['a'], load), useData(['a'], load)], {
    wrapper: wrapper(),
  });
  await waitFor(() => expect(result.current[1]).toEqual({ state: 'ok', data: 'goals' }));
  expect(load).toHaveBeenCalledTimes(1);
});

test('a write patches the list when the server answers, and refreshes it afterwards', async () => {
  let rows = [1, 2];
  const load = vi.fn(() => Promise.resolve([...rows]));
  const { result } = renderHook(
    () => ({
      list: useEditableData<number[]>(['list'], load),
      add: useWrite<number, number, number[]>(
        (row) => {
          rows = [...rows, row];
          return Promise.resolve(row);
        },
        { list: ['list'], applied: (list, row) => [...list, row] },
      ),
    }),
    { wrapper: wrapper() },
  );
  await waitFor(() => expect(result.current.list.data).toEqual([1, 2]));
  await act(() => result.current.add.mutateAsync(3));
  await waitFor(() => expect(result.current.list.data).toEqual([1, 2, 3]));
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
});

test('an optimistic write shows at once and rolls back when it fails', async () => {
  let release: (error: Error) => void = () => {};
  const load = vi.fn(() => Promise.resolve([1, 2]));
  const { result } = renderHook(
    () => ({
      list: useEditableData<number[]>(['list'], load),
      remove: useWrite<void, number, number[]>(
        () => new Promise((_resolve, reject) => (release = reject)),
        { list: ['list'], optimistic: (list, row) => list.filter((item) => item !== row) },
      ),
    }),
    { wrapper: wrapper() },
  );
  await waitFor(() => expect(result.current.list.data).toEqual([1, 2]));
  let outcome: Promise<unknown> = Promise.resolve();
  act(() => {
    outcome = result.current.remove.mutateAsync(1).catch((error: unknown) => error);
  });
  await waitFor(() => expect(result.current.list.data).toEqual([2]));
  load.mockImplementation(() => Promise.reject(new Error('down')));
  await act(async () => {
    release(new Error('refused'));
    await outcome;
  });
  await waitFor(() => expect(result.current.list.data).toEqual([1, 2]));
});

test('an edited list keeps its rows when a refresh fails, and reports the error', async () => {
  let fail = false;
  const load = vi.fn(() => (fail ? Promise.reject(new Error('down')) : Promise.resolve([1, 2])));
  const { result } = renderHook(() => useEditableData<number[]>(['list'], load), {
    wrapper: wrapper(),
  });
  await waitFor(() => expect(result.current.data).toEqual([1, 2]));
  fail = true;
  act(() => result.current.reload());
  await waitFor(() => expect(result.current.loaded.state).toBe('error'));
  expect(result.current.data).toEqual([1, 2]);
});
