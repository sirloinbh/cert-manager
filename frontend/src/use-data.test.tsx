import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';

import { createQueryClient } from './lib/query';
import { useData, useEditableData, useInvalidate } from './use-data';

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

test('invalidating a key refetches it and the keys under it', async () => {
  let version = 1;
  const load = vi.fn(() => Promise.resolve(version));
  const { result } = renderHook(
    () => ({ data: useData(['a', 'b'], load), invalidate: useInvalidate() }),
    {
      wrapper: wrapper(),
    },
  );
  await waitFor(() => expect(result.current.data).toEqual({ state: 'ok', data: 1 }));
  version = 2;
  await act(() => result.current.invalidate(['a']));
  await waitFor(() => expect(result.current.data).toEqual({ state: 'ok', data: 2 }));
});

test('an edited list keeps its change when the refresh fails, and reports the error', async () => {
  let fail = false;
  const load = vi.fn(() => (fail ? Promise.reject(new Error('down')) : Promise.resolve([1, 2])));
  const { result } = renderHook(() => useEditableData<number[]>(['list'], load), {
    wrapper: wrapper(),
  });
  await waitFor(() => expect(result.current.data).toEqual([1, 2]));
  fail = true;
  act(() => result.current.reload((list) => list.filter((item) => item !== 1)));
  await waitFor(() => expect(result.current.loaded.state).toBe('error'));
  expect(result.current.data).toEqual([2]);
});
