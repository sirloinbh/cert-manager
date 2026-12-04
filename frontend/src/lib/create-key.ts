import { useState } from 'react';

import { createRetryKeys } from './retry-keys';

/**
 * The `Idempotency-Key` header for create requests (#282, project-standards docs/idempotency.md), on top of the
 * shared `createRetryKeys`. One key belongs to one request: a retry of the same path and body (a double tap, a lost
 * answer) sends the same key, so the server answers with the first result instead of adding a second record. A
 * changed body gets a new key, because the server refuses one key with two different bodies. Call `done` after the
 * create succeeded, so the next record is a new action.
 */
export function useCreateKey() {
  const [keys] = useState(() => createRetryKeys());
  return {
    headersFor: (path: string, body: unknown): Record<string, string> => ({
      'Idempotency-Key': keys.keyFor(JSON.stringify([path, body])),
    }),
    done: () => keys.answered(),
  };
}
