import { renderHook } from '@testing-library/react';
import { expect, test } from 'vitest';

import { useCreateKey } from './create-key';

test('a create keeps its key for the same body, gets a new key for a changed body, and done starts over', () => {
  const { result } = renderHook(() => useCreateKey());
  const send = (path: string, body: unknown) =>
    result.current.headersFor(path, body)['Idempotency-Key'];
  const first = send('/api/certifications', { name: 'A' });
  expect(first).toMatch(/^[0-9a-f-]{36}$/);
  expect(send('/api/certifications', { name: 'A' })).toBe(first);
  const changed = send('/api/certifications', { name: 'B' });
  expect(changed).not.toBe(first);
  expect(send('/api/course-certificates', { name: 'B' })).not.toBe(changed);
  result.current.done();
  expect(send('/api/course-certificates', { name: 'B' })).not.toBe(changed);
});
