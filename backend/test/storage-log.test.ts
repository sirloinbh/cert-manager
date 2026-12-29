import assert from 'node:assert/strict';
import { test } from 'node:test';

import { logStorageError } from '../src/storage-log.js';
import { storageErrors } from './helpers.js';

test('a storage failure is one JSON line the daily report counts', (t) => {
  const lines = storageErrors(t);
  class AccessDenied extends Error {
    override name = 'AccessDenied';
  }
  logStorageError(
    'storage_read_failed',
    'course-certificates/3/a',
    new AccessDenied('line 1\nline 2'),
  );
  logStorageError('storage_delete_failed', 'course-certificates/3/b', 'timeout');
  assert.deepEqual(lines(), [
    {
      level: 'error',
      event: 'storage_read_failed',
      key: 'course-certificates/3/a',
      name: 'AccessDenied',
      message: 'line 1\nline 2',
    },
    {
      level: 'error',
      event: 'storage_delete_failed',
      key: 'course-certificates/3/b',
      name: 'string',
      message: 'timeout',
    },
  ]);
});
